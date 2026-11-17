'use strict';

const Router = require('../router');
const { rateLimit } = require('../middleware/rateLimit');
const config = require('../config');

/** Wires URLs -> middleware -> controllers. One place to see the whole API. */
function buildApiRouter({ adminAuth, bookingService, adminService, store, auth, ticketAccess = null }) {
  const busCtl = require('../controllers/bus.controller')(bookingService);
  const carCtl = require('../controllers/car.controller')(bookingService);
  const bookingCtl = require('../controllers/booking.controller')(bookingService);
  const adminCtl = require('../controllers/admin.controller')(adminService, bookingService, adminAuth, ticketAccess, store);
  const adminAuthCtl = require('../controllers/admin-auth.controller')(adminAuth);
  const contactCtl = require('../controllers/contact.controller')(store);
  const portalCtl = require('../controllers/portal.controller')(store, bookingService, ticketAccess);
  const ticketCtl = ticketAccess ? require('../controllers/ticket.controller')(ticketAccess, portalCtl) : null;
  const { createAiAssistantService } = require('../services/ai-assistant.service');
  const aiCtl = require('../controllers/ai.controller')(createAiAssistantService({ store }));

  const { requireAdmin, requirePermission, requireAnyPermission, requireSuperAdmin } = auth;
  const strict = rateLimit({ windowMs: 60_000, max: 25 });            // lookups, cancel, contact form
  const loginLimit = rateLimit({ windowMs: 60_000, max: 15 });        // login & auth brute-force guard
  const accountSecurityLimit = rateLimit({ windowMs: 60_000, max: 25 }); // authenticated email/password/account mutations
  const otpReqLimit = rateLimit({ windowMs: 15 * 60_000, max: 12 });  // OTP SMS request guard per IP
  const otpVerifyLimit = rateLimit({ windowMs: 15 * 60_000, max: 20 }); // OTP code verification guard per IP
  const aiLimit = rateLimit({ windowMs: 60_000, max: 20 });           // AI assistant rate guard
  const general = rateLimit(config.rateLimit);

  const api = new Router();

  // Open /api/health in the browser to see if the database is connected.
  api.get('/health', async (ctx) => {
    const database = await store.ping();
    const ok = Boolean(database && database.connected);
    return {
      status: ok ? 200 : 503,
      body: {
        status: ok ? 'ok' : 'database-error',
        uptime: Math.round(process.uptime()),
        ...(ctx && ctx.reqId ? { requestId: ctx.reqId } : {}),
        database,
      },
    };
  });
  api.get('/meta', busCtl.meta);

  // Public multi-company catalog & real-time client configuration (safe anon keys only)
  api.get('/realtime/config', portalCtl.realtimeConfig);
  api.get('/companies', portalCtl.companies);
  api.get('/bus-types', portalCtl.busTypes);

  // Portal SPA routes
  api.get('/routes/popular', portalCtl.popularRoutes);
  api.get('/trips/search', portalCtl.searchTrips);
  api.get('/trips/upcoming', portalCtl.upcomingTrips);
  api.get('/cars', portalCtl.cars);
  api.get('/cars/booked-seats', portalCtl.carBookedSeats);
  api.get('/trips/:scheduleId/seats', portalCtl.tripSeats);
  api.post('/trips/:scheduleId/seats/:seatId/lock', portalCtl.lockSeat);
  api.delete('/trips/:scheduleId/seats/:seatId/lock', portalCtl.unlockSeat);
  api.post('/bookings/bus', portalCtl.bookBus);
  api.post('/cars/book', portalCtl.bookCar);
  api.get('/bookings/find', strict, portalCtl.findBookings);
  api.get('/bookings/mine', portalCtl.mineBookings);
  api.post('/bookings/cancel', strict, portalCtl.cancelTicket);
  api.post('/auth/register', loginLimit, portalCtl.register);
  api.post('/auth/login', loginLimit, portalCtl.login);
  api.get('/auth/me', portalCtl.me);
  api.post('/auth/logout', portalCtl.logout);

  // Customer Profile & Account Settings (authenticated)
  api.get('/account/profile', portalCtl.getAccountProfile);
  api.patch('/account/profile', strict, portalCtl.updateAccountProfile);
  api.post('/account/email/request', accountSecurityLimit, portalCtl.requestEmailChange);
  api.post('/account/email/confirm', accountSecurityLimit, portalCtl.confirmEmailChange);
  api.post('/account/password', accountSecurityLimit, portalCtl.changePassword);
  api.post('/account/avatar', strict, portalCtl.uploadAvatar);
  api.delete('/account/avatar', strict, portalCtl.removeAvatar);
  api.get('/account/bookings', portalCtl.getAccountBookings);
  api.post('/account/delete', accountSecurityLimit, portalCtl.deleteAccount);

  api.post('/ai/chat', aiLimit, aiCtl.chat);

  // Secure Ticket Access (Public non-PII ref lookup, Phone OTP, Authorized View & Download)
  if (ticketCtl) {
    api.get('/tickets/reference', strict, ticketCtl.lookupReference);
    api.post('/tickets/otp/request', otpReqLimit, ticketCtl.requestOtp);
    api.post('/tickets/otp/verify', otpVerifyLimit, ticketCtl.verifyOtp);
    api.get('/tickets/:id', strict, ticketCtl.getTicket);
    api.get('/tickets/:id/download', strict, ticketCtl.downloadTicket);
  }

  // Bus booking (legacy/direct endpoints preserved)
  api.get('/buses', busCtl.list);
  api.get('/buses/:id', busCtl.get);
  api.get('/buses/:id/seats', busCtl.seats);
  api.post('/bus-bookings', busCtl.book);

  // 2D car booking (no account needed)
  api.get('/cars/operators', carCtl.operators);
  api.get('/cars/seats', carCtl.seats);
  api.post('/car-bookings', carCtl.book);

  // Find / cancel booking with booking number + phone
  api.get('/bookings/track', strict, bookingCtl.track);
  api.patch('/bookings/:id/cancel', strict, bookingCtl.cancel);

  api.post('/contact', strict, contactCtl.send);

  // Admin panel API (authenticated & permission-enforced)
  api.post('/admin/login', loginLimit, adminAuthCtl.login);
  api.post('/admin/logout', adminAuthCtl.logout);
  api.get('/admin/me', requireAdmin, adminAuthCtl.me);
  api.get('/admin/stats', requireAdmin, adminCtl.stats);
  api.get('/admin/users', requireAnyPermission(['view_bookings', 'manage_staff']), adminCtl.listUsers);
  api.get('/admin/db-verify', requireAdmin, adminCtl.verifyDatabase);

  // Bookings & Manifest
  api.get('/admin/bookings', requirePermission('view_bookings'), adminCtl.bookings);
  api.patch('/admin/bookings/:id/cancel', requirePermission('cancel_bookings'), adminCtl.cancel);
  api.patch('/admin/bookings/:id/status', requirePermission('approve_bookings'), adminCtl.updateStatus);
  api.patch('/admin/bookings/:id/phone', requirePermission('approve_bookings'), adminCtl.updateBookingPhone);
  api.post('/admin/bookings/:id/verify-passenger', requirePermission('approve_bookings'), adminCtl.verifyPassenger);
  api.delete('/admin/bookings/:id', requirePermission('cancel_bookings'), adminCtl.deleteBooking);

  // Payments Verification Ledger
  api.get('/admin/payments', requirePermission('view_payments'), adminCtl.listPayments);
  api.patch('/admin/payments/:bookingId/verify', requirePermission('verify_payments'), adminCtl.updatePaymentStatus);

  // Reports, Audit Logs & Inbox
  api.get('/admin/reports', requirePermission('view_reports'), adminCtl.reports);
  api.get('/admin/audit-logs', requirePermission('view_audit_logs'), adminCtl.auditLogs);
  api.get('/admin/messages', requireAdmin, adminCtl.messages);

  // Sub-Admins / Staff & Permission Matrix
  api.get('/admin/subadmins', requirePermission('manage_staff'), adminCtl.listSubAdmins);
  api.post('/admin/subadmins', requirePermission('manage_staff'), adminCtl.createSubAdmin);
  api.put('/admin/subadmins/:id', requirePermission('manage_staff'), adminCtl.updateSubAdmin);
  api.delete('/admin/subadmins/:id', requirePermission('manage_staff'), adminCtl.deleteSubAdmin);
  api.put('/admin/subadmins/:id/companies', requireSuperAdmin, adminCtl.assignSubAdminCompanies);
  api.get('/admin/permissions', requirePermission('manage_staff'), adminCtl.listPermissionsCatalog);
  api.put('/admin/subadmins/:id/permissions', requireSuperAdmin, adminCtl.updateSubAdminPermissions);

  // Companies (Operators) CRUD & Reports
  api.get('/admin/companies', requireAnyPermission(['view_companies', 'manage_companies']), adminCtl.listCompanies);
  api.post('/admin/companies', requireSuperAdmin, adminCtl.createCompany);
  api.put('/admin/companies/:id', requirePermission('manage_companies'), adminCtl.updateCompany);
  api.patch('/admin/companies/:id/status', requirePermission('manage_companies'), adminCtl.setCompanyStatus);
  api.delete('/admin/companies/:id', requireSuperAdmin, adminCtl.deleteCompany);
  api.get('/admin/companies/:id/report', requireAnyPermission(['view_companies', 'view_reports']), adminCtl.companyReport);

  // Terminals CRUD
  api.get('/admin/terminals', requireAnyPermission(['view_companies', 'view_schedules']), adminCtl.listTerminals);
  api.post('/admin/terminals', requireAnyPermission(['manage_companies', 'manage_schedules']), adminCtl.createTerminal);
  api.put('/admin/terminals/:id', requireAnyPermission(['manage_companies', 'manage_schedules']), adminCtl.updateTerminal);
  api.delete('/admin/terminals/:id', requireAnyPermission(['manage_companies', 'manage_schedules']), adminCtl.deleteTerminal);

  // Bus Types
  api.get('/admin/bus-types', requireAdmin, adminCtl.listBusTypes);
  api.post('/admin/bus-types', requireSuperAdmin, adminCtl.createBusType);
  api.delete('/admin/bus-types/:id', requireSuperAdmin, adminCtl.deleteBusType);

  // Buses Fleet CRUD & History
  api.get('/admin/buses', requireAnyPermission(['view_buses', 'add_buses', 'edit_buses']), adminCtl.listBuses);
  api.post('/admin/buses', requirePermission('add_buses'), adminCtl.createBus);
  api.put('/admin/buses/:id', requirePermission('edit_buses'), adminCtl.updateBus);
  api.get('/admin/buses/:id/history', requirePermission('view_buses'), adminCtl.busHistory);
  api.delete('/admin/buses/:id', requirePermission('delete_buses'), adminCtl.deleteBus);

  // Visual Seat Layouts & Per-Seat Status
  api.get('/admin/seat-layouts', requireAnyPermission(['manage_seat_layouts', 'manage_seat_availability', 'view_buses']), adminCtl.listSeatLayouts);
  api.get('/admin/seat-layouts/:id', requireAnyPermission(['manage_seat_layouts', 'manage_seat_availability', 'view_buses']), adminCtl.getSeatLayout);
  api.post('/admin/seat-layouts', requirePermission('manage_seat_layouts'), adminCtl.createSeatLayout);
  api.put('/admin/seat-layouts/:id', requirePermission('manage_seat_layouts'), adminCtl.updateSeatLayout);
  api.patch('/admin/seat-layouts/:id/seats/:seatId/status', requirePermission('manage_seat_availability'), adminCtl.updateSeatStatus);
  api.delete('/admin/seat-layouts/:id', requirePermission('manage_seat_layouts'), adminCtl.deleteSeatLayout);

  // Routes & Ordered Stops CRUD
  api.get('/admin/routes', requireAnyPermission(['view_schedules', 'manage_schedules']), adminCtl.routes);
  api.post('/admin/routes', requirePermission('manage_schedules'), adminCtl.createRoute);
  api.put('/admin/routes/:id', requirePermission('manage_schedules'), adminCtl.updateRoute);
  api.delete('/admin/routes/:id', requirePermission('manage_schedules'), adminCtl.deleteRoute);

  // Schedules (Trips) CRUD
  api.get('/admin/schedules', requireAnyPermission(['view_schedules', 'manage_schedules']), adminCtl.listSchedules);
  api.post('/admin/schedules', requirePermission('manage_schedules'), adminCtl.createSchedule);
  api.put('/admin/schedules/:id', requirePermission('manage_schedules'), adminCtl.updateSchedule);
  api.delete('/admin/schedules/:id', requirePermission('manage_schedules'), adminCtl.deleteSchedule);

  // Cars CRUD
  api.get('/admin/cars', requireAdmin, adminCtl.listCars);
  api.post('/admin/cars', requirePermission('manage_settings'), adminCtl.createCar);
  api.put('/admin/cars/:id', requirePermission('manage_settings'), adminCtl.updateCar);
  api.delete('/admin/cars/:id', requirePermission('manage_settings'), adminCtl.deleteCar);

  // Global Platform Settings (Super Admin)
  api.get('/admin/settings', requireAdmin, adminCtl.getSettings);
  api.put('/admin/settings', requireSuperAdmin, adminCtl.saveSettings);

  const root = new Router();
  root.use('/api', api, general);
  return root;
}

module.exports = { buildApiRouter };
