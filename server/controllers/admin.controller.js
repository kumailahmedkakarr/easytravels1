'use strict';

module.exports = (adminService, bookingService, adminAuth) => ({
  stats: async (ctx) => ({ stats: await adminService.stats(ctx ? ctx.admin : null) }),
  bookings: async (ctx) => ({ bookings: await adminService.bookings(500, ctx ? ctx.admin : null) }),
  messages: async () => ({ messages: await adminService.messages() }),
  routes: () => ({ routes: adminService.routes() }),
  cancel: async (ctx) => ({ booking: await bookingService.cancel(ctx.params.id, null, { asAdmin: true }) }),
  updateStatus: async (ctx) => ({ booking: await bookingService.updateStatus(ctx.params.id, ctx.body?.status) }),
  deleteBooking: async (ctx) => ({ result: await bookingService.delete(ctx.params.id) }),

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
});
