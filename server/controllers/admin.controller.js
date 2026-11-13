'use strict';

function clientIp(ctx) {
  const fwd = ctx && ctx.req && ctx.req.headers && ctx.req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return (ctx && ctx.req && ctx.req.socket && ctx.req.socket.remoteAddress) || 'unknown';
}

module.exports = (adminService, bookingService, adminAuth, ticketAccess = null) => {
  const audit = async (ctx, eventType, bookingId = null, details = null) => {
    if (!ticketAccess || typeof ticketAccess.recordAudit !== 'function') return;
    await ticketAccess.recordAudit({
      eventType,
      actorType: 'admin',
      actorId: ctx && ctx.admin ? ctx.admin.email : 'admin',
      bookingId,
      ipAddress: clientIp(ctx),
      details,
    });
  };

  return {
    stats: async (ctx) => ({ stats: await adminService.stats(ctx ? ctx.admin : null) }),
    bookings: async (ctx) => {
      const list = await adminService.bookings(500, ctx ? ctx.admin : null);
      await audit(ctx, 'ADMIN_VIEWED_BOOKINGS', null, { count: list.length });
      return { bookings: list };
    },
    messages: async () => ({ messages: await adminService.messages() }),
    routes: () => ({ routes: adminService.routes() }),
    cancel: async (ctx) => {
      const booking = await bookingService.cancel(ctx.params.id, null, { asAdmin: true });
      await audit(ctx, 'BOOKING_CANCELLED_BY_ADMIN', booking.id, { status: booking.status });
      return { booking };
    },
    updateStatus: async (ctx) => {
      const booking = await bookingService.updateStatus(ctx.params.id, ctx.body?.status, ctx ? ctx.admin : null);
      await audit(ctx, 'BOOKING_STATUS_UPDATED', booking.id, { status: booking.status, paymentVerified: booking.paymentVerified });
      return { booking };
    },
    deleteBooking: async (ctx) => {
      const result = await bookingService.delete(ctx.params.id);
      await audit(ctx, 'BOOKING_DELETED_BY_ADMIN', ctx.params.id, {});
      return { result };
    },
    updateBookingPhone: async (ctx) => {
      if (!ticketAccess) throw new Error('Ticket access service unavailable');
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
      await audit(ctx, 'ADMIN_PASSENGER_VERIFIED', id, {
        note: String((ctx.body && ctx.body.note) || 'Passenger details inspected & verified').slice(0, 140),
      });
      return { success: true, bookingId: id };
    },
    auditLogs: async (ctx) => {
      const limit = Math.min(500, Math.max(10, Number(ctx.query && ctx.query.limit) || 200));
      const logs = ticketAccess ? await ticketAccess.listAuditLogs(limit) : [];
      return { logs };
    },

    // Sub-Admins / Terminal Managers
    listSubAdmins: async () => ({ admins: await adminAuth.listAdmins() }),
    createSubAdmin: async (ctx) => ({ admin: await adminAuth.createSubAdmin(ctx.body || {}) }),
    updateSubAdmin: async (ctx) => ({ admin: await adminAuth.updateSubAdmin(ctx.params.id, ctx.body || {}) }),
    deleteSubAdmin: async (ctx) => {
      await adminAuth.deleteSubAdmin(ctx.params.id);
      return { success: true, message: 'Sub-admin account removed' };
    },

    // Companies / Operators
    listCompanies: async (ctx) => ({ companies: adminService.listCompanies(ctx ? ctx.admin : null) }),
    createCompany: async (ctx) => ({ company: adminService.createCompany(ctx.body || {}) }),
    updateCompany: async (ctx) => ({ company: adminService.updateCompany(ctx.params.id, ctx.body || {}) }),
    deleteCompany: async (ctx) => ({ company: adminService.deleteCompany(ctx.params.id) }),

    // Terminals
    listTerminals: async (ctx) => ({ terminals: adminService.listTerminals(ctx ? ctx.admin : null) }),
    createTerminal: async (ctx) => ({ terminal: adminService.createTerminal(ctx.body || {}) }),
    updateTerminal: async (ctx) => ({ terminal: adminService.updateTerminal(ctx.params.id, ctx.body || {}) }),
    deleteTerminal: async (ctx) => ({ terminal: adminService.deleteTerminal(ctx.params.id) }),

    // Buses
    listBuses: async (ctx) => ({ buses: adminService.listBuses(ctx ? ctx.admin : null) }),
    createBus: async (ctx) => ({ bus: adminService.createBus(ctx.body || {}) }),
    updateBus: async (ctx) => ({ bus: adminService.updateBus(ctx.params.id, ctx.body || {}) }),
    deleteBus: async (ctx) => ({ bus: adminService.deleteBus(ctx.params.id) }),

    // Schedules (Trips)
    listSchedules: async (ctx) => ({ schedules: adminService.listSchedules(ctx ? ctx.admin : null) }),
    createSchedule: async (ctx) => ({ schedule: adminService.createSchedule(ctx.body || {}) }),
    updateSchedule: async (ctx) => ({ schedule: adminService.updateSchedule(ctx.params.id, ctx.body || {}) }),
    deleteSchedule: async (ctx) => ({ schedule: adminService.deleteSchedule(ctx.params.id) }),

    // Cars
    listCars: async () => ({ cars: adminService.listCars() }),
    createCar: async (ctx) => ({ car: adminService.createCar(ctx.body || {}) }),
    updateCar: async (ctx) => ({ car: adminService.updateCar(ctx.params.id, ctx.body || {}) }),
    deleteCar: async (ctx) => ({ car: adminService.deleteCar(ctx.params.id) }),
  };
};
