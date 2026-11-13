'use strict';

const Router = require('../router');
const { rateLimit } = require('../middleware/rateLimit');
const config = require('../config');

/** Wires URLs -> middleware -> controllers. One place to see the whole API. */
function buildApiRouter({ adminAuth, bookingService, adminService, store, auth, ticketAccess = null }) {
  const busCtl = require('../controllers/bus.controller')(bookingService);
  const carCtl = require('../controllers/car.controller')(bookingService);
  const bookingCtl = require('../controllers/booking.controller')(bookingService);
  const adminCtl = require('../controllers/admin.controller')(adminService, bookingService, adminAuth, ticketAccess);
  const adminAuthCtl = require('../controllers/admin-auth.controller')(adminAuth);
  const contactCtl = require('../controllers/contact.controller')(store);
  const portalCtl = require('../controllers/portal.controller')(store, bookingService, ticketAccess);
  const ticketCtl = ticketAccess ? require('../controllers/ticket.controller')(ticketAccess, portalCtl) : null;

  const { requireAdmin } = auth;
  const strict = rateLimit({ windowMs: 60_000, max: 25 });          // lookups, cancel, contact form
  const loginLimit = rateLimit({ windowMs: 60_000, max: 10 });      // login & auth brute-force guard
  const otpReqLimit = rateLimit({ windowMs: 15 * 60_000, max: 12 }); // OTP SMS request guard per IP
  const otpVerifyLimit = rateLimit({ windowMs: 15 * 60_000, max: 20 }); // OTP code verification guard per IP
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

  // Admin panel API (admin login required)
  api.post('/admin/login', loginLimit, adminAuthCtl.login);
  api.get('/admin/me', requireAdmin, adminAuthCtl.me);
  api.get('/admin/stats', requireAdmin, adminCtl.stats);
  api.get('/admin/bookings', requireAdmin, adminCtl.bookings);
  api.get('/admin/audit-logs', requireAdmin, adminCtl.auditLogs);
  api.get('/admin/routes', requireAdmin, adminCtl.routes);
  api.get('/admin/messages', requireAdmin, adminCtl.messages);
  api.patch('/admin/bookings/:id/cancel', requireAdmin, adminCtl.cancel);
  api.patch('/admin/bookings/:id/status', requireAdmin, adminCtl.updateStatus);
  api.patch('/admin/bookings/:id/phone', requireAdmin, adminCtl.updateBookingPhone);
  api.post('/admin/bookings/:id/verify-passenger', requireAdmin, adminCtl.verifyPassenger);
  api.delete('/admin/bookings/:id', requireAdmin, adminCtl.deleteBooking);

  // Sub-Admins / Terminal Managers CRUD
  api.get('/admin/subadmins', requireAdmin, adminCtl.listSubAdmins);
  api.post('/admin/subadmins', requireAdmin, adminCtl.createSubAdmin);
  api.put('/admin/subadmins/:id', requireAdmin, adminCtl.updateSubAdmin);
  api.delete('/admin/subadmins/:id', requireAdmin, adminCtl.deleteSubAdmin);

  // Companies (Operators) CRUD
  api.get('/admin/companies', requireAdmin, adminCtl.listCompanies);
  api.post('/admin/companies', requireAdmin, adminCtl.createCompany);
  api.put('/admin/companies/:id', requireAdmin, adminCtl.updateCompany);
  api.delete('/admin/companies/:id', requireAdmin, adminCtl.deleteCompany);

  // Terminals CRUD
  api.get('/admin/terminals', requireAdmin, adminCtl.listTerminals);
  api.post('/admin/terminals', requireAdmin, adminCtl.createTerminal);
  api.put('/admin/terminals/:id', requireAdmin, adminCtl.updateTerminal);
  api.delete('/admin/terminals/:id', requireAdmin, adminCtl.deleteTerminal);

  // Buses Fleet CRUD
  api.get('/admin/buses', requireAdmin, adminCtl.listBuses);
  api.post('/admin/buses', requireAdmin, adminCtl.createBus);
  api.put('/admin/buses/:id', requireAdmin, adminCtl.updateBus);
  api.delete('/admin/buses/:id', requireAdmin, adminCtl.deleteBus);

  // Schedules (Trips) CRUD
  api.get('/admin/schedules', requireAdmin, adminCtl.listSchedules);
  api.post('/admin/schedules', requireAdmin, adminCtl.createSchedule);
  api.put('/admin/schedules/:id', requireAdmin, adminCtl.updateSchedule);
  api.delete('/admin/schedules/:id', requireAdmin, adminCtl.deleteSchedule);

  // Cars CRUD
  api.get('/admin/cars', requireAdmin, adminCtl.listCars);
  api.post('/admin/cars', requireAdmin, adminCtl.createCar);
  api.put('/admin/cars/:id', requireAdmin, adminCtl.updateCar);
  api.delete('/admin/cars/:id', requireAdmin, adminCtl.deleteCar);

  const root = new Router();
  root.use('/api', api, general);
  return root;
}

module.exports = { buildApiRouter };
