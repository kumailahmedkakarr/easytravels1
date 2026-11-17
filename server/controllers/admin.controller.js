'use strict';

const { PERMISSION_DEFINITIONS } = require('../utils/permissions');
const { assertCompanyAccess } = require('../services/admin.service');
const { notFound } = require('../utils/errors');

function clientIp(ctx) {
  const fwd = ctx && ctx.req && ctx.req.headers && ctx.req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return (ctx && ctx.req && ctx.req.socket && ctx.req.socket.remoteAddress) || 'unknown';
}

module.exports = (adminService, bookingService, adminAuth, ticketAccess = null, store = null) => {
  const audit = async (ctx, eventType, bookingId = null, details = null, extra = {}) => {
    if (!ticketAccess || typeof ticketAccess.recordAudit !== 'function') return;
    await ticketAccess.recordAudit({
      eventType,
      actorType: 'admin',
      actorId: ctx && ctx.admin ? ctx.admin.email : 'admin',
      bookingId,
      companyId: extra.companyId || null,
      entityType: extra.entityType || null,
      entityId: extra.entityId || null,
      ipAddress: clientIp(ctx),
      details,
    });
  };

  async function ensureScopedBooking(id, admin) {
    if (!store || typeof store.getBooking !== 'function') return null;
    const cleanId = String(id || '').trim().toUpperCase();
    const booking = await store.getBooking(cleanId);
    if (!booking) throw notFound('Booking not found');
    assertCompanyAccess(booking, admin, 'booking');
    return booking;
  }

  return {
    stats: async (ctx) => ({ stats: await adminService.stats(ctx ? ctx.admin : null) }),
    listUsers: async (ctx) => {
      const q = (ctx && ctx.query) || {};
      const all = await adminService.listUsers({
        limit: q.page ? 1000 : (q.limit || 500),
        q: q.q || '',
      }, ctx ? ctx.admin : null);
      if (q.page !== undefined) {
        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(q.limit) || 25));
        const total = all.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const start = (safePage - 1) * limit;
        return {
          users: all.slice(start, start + limit),
          pagination: { page: safePage, limit, total, totalPages },
        };
      }
      return {
        users: all,
        pagination: { page: 1, limit: all.length || Number(q.limit) || 500, total: all.length, totalPages: 1 },
      };
    },
    verifyDatabase: async () => ({ health: await adminService.verifyDatabase() }),

    bookings: async (ctx) => {
      const q = (ctx && ctx.query) || {};
      const filters = {
        limit: q.page ? 2000 : Number(q.limit || 500),
        companyId: q.companyId || null,
        busId: q.busId || null,
        status: q.status || null,
        date: q.date || null,
        q: q.q || null,
      };
      const list = await adminService.bookings(filters, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_VIEWED_BOOKINGS', null, { count: list.length }, { entityType: 'booking' });
      if (q.page !== undefined) {
        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(q.limit) || 25));
        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const start = (safePage - 1) * limit;
        return {
          bookings: list.slice(start, start + limit),
          pagination: { page: safePage, limit, total, totalPages },
        };
      }
      return {
        bookings: list,
        pagination: { page: 1, limit: list.length || filters.limit, total: list.length, totalPages: 1 },
      };
    },

    messages: async () => ({ messages: await adminService.messages() }),

    cancel: async (ctx) => {
      const scoped = await ensureScopedBooking(ctx.params.id, ctx.admin);
      const booking = await bookingService.cancel(ctx.params.id, null, { asAdmin: true });
      await audit(ctx, 'BOOKING_CANCELLED_BY_ADMIN', booking.id, { status: booking.status }, {
        companyId: (scoped && scoped.companyId) || booking.companyId || null,
        entityType: 'booking',
        entityId: booking.id,
      });
      return { booking };
    },

    updateStatus: async (ctx) => {
      const scoped = await ensureScopedBooking(ctx.params.id, ctx.admin);
      const booking = await bookingService.updateStatus(ctx.params.id, ctx.body?.status, ctx ? ctx.admin : null);
      await audit(ctx, 'BOOKING_STATUS_UPDATED', booking.id, { status: booking.status, paymentVerified: booking.paymentVerified }, {
        companyId: (scoped && scoped.companyId) || booking.companyId || null,
        entityType: 'booking',
        entityId: booking.id,
      });
      return { booking };
    },

    deleteBooking: async (ctx) => {
      const scoped = await ensureScopedBooking(ctx.params.id, ctx.admin);
      const result = await bookingService.delete(ctx.params.id);
      await audit(ctx, 'BOOKING_DELETED_BY_ADMIN', ctx.params.id, {}, {
        companyId: (scoped && scoped.companyId) || null,
        entityType: 'booking',
        entityId: ctx.params.id,
      });
      return { result };
    },

    updateBookingPhone: async (ctx) => {
      if (!ticketAccess) throw new Error('Ticket access service unavailable');
      await ensureScopedBooking(ctx.params.id, ctx.admin);
      const { phone, passengerIndex, reason } = ctx.body || {};
      const booking = await ticketAccess.adminUpdateBookingPhone({
        bookingId: ctx.params.id,
        phone,
        passengerIndex: passengerIndex || 0,
        reason,
        admin: ctx ? ctx.admin : null,
        ip: clientIp(ctx),
      });
      return { booking };
    },

    verifyPassenger: async (ctx) => {
      const id = String(ctx.params.id || '').trim().toUpperCase();
      const scoped = await ensureScopedBooking(id, ctx.admin);
      await audit(ctx, 'ADMIN_PASSENGER_VERIFIED', id, {
        note: String((ctx.body && ctx.body.note) || 'Passenger details inspected & verified').slice(0, 140),
      }, {
        companyId: (scoped && scoped.companyId) || null,
        entityType: 'booking',
        entityId: id,
      });
      return { success: true, bookingId: id };
    },

    auditLogs: async (ctx) => {
      const limit = Math.min(500, Math.max(10, Number(ctx.query && ctx.query.limit) || 200));
      const companyId = (ctx.query && ctx.query.companyId) || null;
      const logs = await adminService.listAuditLogs({ limit, companyId }, ctx ? ctx.admin : null);
      return { logs };
    },

    // Sub-Admins / Terminal Managers & Permission Matrix
    listSubAdmins: async (ctx) => ({ admins: await adminAuth.listAdmins(ctx ? ctx.admin : null) }),
    createSubAdmin: async (ctx) => {
      const admin = await adminAuth.createSubAdmin(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_USER_CREATED', null, { email: admin.email, role: admin.role }, {
        companyId: (admin.companyIds && admin.companyIds[0]) || null,
        entityType: 'admin',
        entityId: admin.id,
      });
      return { admin };
    },
    updateSubAdmin: async (ctx) => {
      const admin = await adminAuth.updateSubAdmin(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_USER_UPDATED', null, { email: admin.email, role: admin.role, status: admin.status }, {
        companyId: (admin.companyIds && admin.companyIds[0]) || null,
        entityType: 'admin',
        entityId: admin.id,
      });
      return { admin };
    },
    deleteSubAdmin: async (ctx) => {
      await adminAuth.deleteSubAdmin(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_USER_ARCHIVED', null, {}, { entityType: 'admin', entityId: ctx.params.id });
      return { success: true, message: 'Sub-admin account removed' };
    },
    assignSubAdminCompanies: async (ctx) => {
      const companyIds = (ctx.body && ctx.body.companyIds) || [];
      const result = await adminAuth.assignCompanies(ctx.params.id, companyIds, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_COMPANIES_ASSIGNED', null, { companyIds: result.companyIds }, { entityType: 'admin', entityId: ctx.params.id });
      return result;
    },
    listPermissionsCatalog: async () => ({ permissions: PERMISSION_DEFINITIONS }),
    updateSubAdminPermissions: async (ctx) => {
      const permMap = (ctx.body && (ctx.body.permissions || ctx.body)) || {};
      const result = await adminAuth.updatePermissions(ctx.params.id, permMap, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_PERMISSIONS_UPDATED', null, { targetAdminId: ctx.params.id }, { entityType: 'admin', entityId: ctx.params.id });
      return result;
    },

    // Companies / Operators
    listCompanies: async (ctx) => ({ companies: await adminService.listCompanies(ctx ? ctx.admin : null) }),
    createCompany: async (ctx) => {
      const company = await adminService.createCompany(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'COMPANY_CREATED', null, { name: company.name }, { companyId: company.id, entityType: 'company', entityId: company.id });
      return { company };
    },
    updateCompany: async (ctx) => {
      const company = await adminService.updateCompany(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'COMPANY_UPDATED', null, { name: company.name, status: company.status }, { companyId: company.id, entityType: 'company', entityId: company.id });
      return { company };
    },
    setCompanyStatus: async (ctx) => {
      const company = await adminService.setCompanyStatus(ctx.params.id, ctx.body && ctx.body.status, ctx ? ctx.admin : null);
      await audit(ctx, 'COMPANY_STATUS_CHANGED', null, { status: company.status }, { companyId: company.id, entityType: 'company', entityId: company.id });
      return { company };
    },
    deleteCompany: async (ctx) => {
      const company = await adminService.deleteCompany(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'COMPANY_DELETED', null, { name: company.name }, { entityType: 'company', entityId: ctx.params.id });
      return { company };
    },
    companyReport: async (ctx) => await adminService.getCompanyReport(ctx.params.id, ctx ? ctx.admin : null),

    // Terminals
    listTerminals: async (ctx) => ({ terminals: await adminService.listTerminals(ctx ? ctx.admin : null) }),
    createTerminal: async (ctx) => {
      const terminal = await adminService.createTerminal(ctx.body || {}, ctx ? ctx.admin : null);
      return { terminal };
    },
    updateTerminal: async (ctx) => ({ terminal: await adminService.updateTerminal(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null) }),
    deleteTerminal: async (ctx) => ({ terminal: await adminService.deleteTerminal(ctx.params.id, ctx ? ctx.admin : null) }),

    // Bus Types
    listBusTypes: async () => ({ busTypes: await adminService.listBusTypes() }),
    createBusType: async (ctx) => ({ busType: await adminService.createBusType(ctx.body || {}, ctx ? ctx.admin : null) }),
    deleteBusType: async (ctx) => await adminService.deleteBusType(ctx.params.id, ctx ? ctx.admin : null),

    // Buses
    listBuses: async (ctx) => ({ buses: await adminService.listBuses(ctx ? ctx.admin : null) }),
    createBus: async (ctx) => {
      const bus = await adminService.createBus(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'BUS_CREATED', null, { busName: bus.busName, type: bus.type }, { companyId: bus.companyId, entityType: 'bus', entityId: bus.id });
      return { bus };
    },
    updateBus: async (ctx) => {
      const bus = await adminService.updateBus(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'BUS_UPDATED', null, { busName: bus.busName, status: bus.status, maintenanceStatus: bus.maintenanceStatus }, { companyId: bus.companyId, entityType: 'bus', entityId: bus.id });
      return { bus };
    },
    busHistory: async (ctx) => await adminService.getBusHistory(ctx.params.id, ctx ? ctx.admin : null),
    deleteBus: async (ctx) => {
      const bus = await adminService.deleteBus(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'BUS_DELETED', null, { busName: bus.busName }, { companyId: bus.companyId, entityType: 'bus', entityId: bus.id });
      return { bus };
    },

    // Visual Seat Layouts & Per-Seat Availability
    listSeatLayouts: async (ctx) => ({ layouts: await adminService.listSeatLayouts(ctx ? ctx.admin : null) }),
    getSeatLayout: async (ctx) => ({ layout: await adminService.getSeatLayout(ctx.params.id, ctx ? ctx.admin : null) }),
    createSeatLayout: async (ctx) => {
      const layout = await adminService.saveSeatLayout(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'SEAT_LAYOUT_CREATED', null, { name: layout.name, arrangement: layout.arrangement }, { companyId: layout.companyId, entityType: 'seat_layout', entityId: layout.id });
      return { layout };
    },
    updateSeatLayout: async (ctx) => {
      const layout = await adminService.saveSeatLayout({ ...(ctx.body || {}), id: ctx.params.id }, ctx ? ctx.admin : null);
      await audit(ctx, 'SEAT_LAYOUT_UPDATED', null, { name: layout.name, arrangement: layout.arrangement }, { companyId: layout.companyId, entityType: 'seat_layout', entityId: layout.id });
      return { layout };
    },
    updateSeatStatus: async (ctx) => {
      const seat = await adminService.updateSeatStatus(ctx.params.id, ctx.params.seatId, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'SEAT_STATUS_UPDATED', null, { layoutId: ctx.params.id, seatNumber: seat.seatNumber, status: seat.status }, { entityType: 'bus_seat', entityId: seat.id });
      return { seat };
    },
    deleteSeatLayout: async (ctx) => {
      const layout = await adminService.deleteSeatLayout(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'SEAT_LAYOUT_DELETED', null, { name: layout.name }, { companyId: layout.companyId, entityType: 'seat_layout', entityId: layout.id });
      return { layout };
    },

    // Routes & Stops
    routes: async (ctx) => ({ routes: await adminService.listRoutes(ctx ? ctx.admin : null) }),
    listRoutes: async (ctx) => ({ routes: await adminService.listRoutes(ctx ? ctx.admin : null) }),
    createRoute: async (ctx) => {
      const route = await adminService.saveRoute(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'ROUTE_CREATED', null, { fromCity: route.fromCity, toCity: route.toCity }, { companyId: route.companyId, entityType: 'route', entityId: route.id });
      return { route };
    },
    updateRoute: async (ctx) => {
      const route = await adminService.saveRoute({ ...(ctx.body || {}), id: ctx.params.id }, ctx ? ctx.admin : null);
      await audit(ctx, 'ROUTE_UPDATED', null, { fromCity: route.fromCity, toCity: route.toCity }, { companyId: route.companyId, entityType: 'route', entityId: route.id });
      return { route };
    },
    deleteRoute: async (ctx) => {
      const route = await adminService.deleteRoute(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'ROUTE_DELETED', null, { fromCity: route.fromCity, toCity: route.toCity }, { companyId: route.companyId, entityType: 'route', entityId: route.id });
      return { route };
    },

    // Schedules (Trips)
    listSchedules: async (ctx) => ({ schedules: await adminService.listSchedules(ctx ? ctx.admin : null) }),
    createSchedule: async (ctx) => {
      const schedule = await adminService.createSchedule(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'SCHEDULE_CREATED', null, { scheduleId: schedule.schedule_id, departureTime: schedule.departure_time }, { companyId: schedule.companyId, entityType: 'schedule', entityId: schedule.schedule_id });
      return { schedule };
    },
    updateSchedule: async (ctx) => {
      const schedule = await adminService.updateSchedule(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'SCHEDULE_UPDATED', null, { scheduleId: schedule.schedule_id, status: schedule.status }, { companyId: schedule.companyId, entityType: 'schedule', entityId: schedule.schedule_id });
      return { schedule };
    },
    deleteSchedule: async (ctx) => {
      const schedule = await adminService.deleteSchedule(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'SCHEDULE_DELETED', null, { scheduleId: schedule.schedule_id }, { companyId: schedule.companyId, entityType: 'schedule', entityId: schedule.schedule_id });
      return { schedule };
    },

    // Payments Ledger
    listPayments: async (ctx) => ({ payments: await adminService.payments(ctx.query || {}, ctx ? ctx.admin : null) }),
    updatePaymentStatus: async (ctx) => {
      const result = await adminService.updatePaymentStatus(ctx.params.bookingId, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'PAYMENT_STATUS_UPDATED', ctx.params.bookingId, { paymentStatus: result.paymentStatus, bookingStatus: result.bookingStatus }, { entityType: 'payment', entityId: ctx.params.bookingId });
      return result;
    },

    // Analytics & Platform Settings
    reports: async (ctx) => await adminService.reports(ctx.query || {}, ctx ? ctx.admin : null),
    getSettings: async () => ({ settings: await adminService.getSettings() }),
    saveSettings: async (ctx) => {
      const settings = await adminService.saveSettings(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'PLATFORM_SETTINGS_UPDATED', null, { keys: Object.keys(ctx.body || {}) }, { entityType: 'settings' });
      return { settings };
    },

    // Cars
    listCars: async () => ({ cars: await adminService.listCars() }),
    createCar: async (ctx) => {
      const car = await adminService.createCar(ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'CAR_CREATED', null, { model: car.model, type: car.type }, { entityType: 'car', entityId: car.car_id });
      return { car };
    },
    updateCar: async (ctx) => {
      const car = await adminService.updateCar(ctx.params.id, ctx.body || {}, ctx ? ctx.admin : null);
      await audit(ctx, 'CAR_UPDATED', null, { model: car.model, status: car.status, available: car.available }, { entityType: 'car', entityId: car.car_id });
      return { car };
    },
    deleteCar: async (ctx) => {
      const car = await adminService.deleteCar(ctx.params.id, ctx ? ctx.admin : null);
      await audit(ctx, 'CAR_DELETED', null, { model: car.model }, { entityType: 'car', entityId: car.car_id });
      return { car };
    },
  };
};
