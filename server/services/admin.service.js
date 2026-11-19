'use strict';

const { todayPk } = require('../utils/dates');
const { shortUid } = require('../utils/ids');
const { isSuperAdmin } = require('../utils/permissions');
const { badRequest, notFound, conflict, forbidden } = require('../utils/errors');
const {
  DEFAULT_COMPANIES,
  DEFAULT_TERMINALS,
  buildSeatsFromLayout,
} = require('../data/default-platform-seed');
const { cacheFor, invalidateCacheFor } = require('../utils/cache');

const lastDays = (n = 7) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10));

function parseTimeToMinutes(timeStr) {
  const raw = String(timeStr || '').trim().toUpperCase();
  const match = raw.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const mins = Number(match[2]);
  const mer = match[3] || '';
  if (mer === 'PM' && hours < 12) hours += 12;
  if (mer === 'AM' && hours === 12) hours = 0;
  return (hours % 24) * 60 + mins;
}

function intervalsOverlap(depA, arrA, depB, arrB) {
  const s1 = parseTimeToMinutes(depA);
  let e1 = parseTimeToMinutes(arrA);
  const s2 = parseTimeToMinutes(depB);
  let e2 = parseTimeToMinutes(arrB);
  if (s1 == null || s2 == null) return String(depA).trim().toLowerCase() === String(depB).trim().toLowerCase();
  if (e1 == null) e1 = s1 + 120;
  if (e2 == null) e2 = s2 + 120;
  if (e1 <= s1) e1 += 1440;
  if (e2 <= s2) e2 += 1440;
  return s1 < e2 && s2 < e1;
}

function matchesCompanyScope(record, admin) {
  if (!admin || isSuperAdmin(admin)) return true;
  const ids = Array.isArray(admin.companyIds) ? admin.companyIds : [];
  const names = (Array.isArray(admin.companyNames) ? admin.companyNames : []).map((n) => String(n).toLowerCase());
  if (admin.company && admin.company !== 'All') names.push(String(admin.company).toLowerCase());

  if (record.companyId && ids.includes(record.companyId)) return true;
  const opName = String(record.operatorName || record.operator || record.company || record.name || '').toLowerCase();
  return names.some((n) => n && opName && (opName === n || opName.includes(n) || n.includes(opName)));
}

function assertCompanyAccess(record, admin, resourceLabel = 'resource') {
  if (!admin || isSuperAdmin(admin)) return;
  if (!matchesCompanyScope(record, admin)) {
    throw forbidden(`You do not have permission to access this ${resourceLabel} outside your assigned company`);
  }
}

function createAdminService(store) {
  const cache = cacheFor(store);
  const rawCompanies = () => cache.remember('catalog:companies', () => store.listCompanies());
  const rawTerminals = () => cache.remember('catalog:terminals', () => store.listTerminals());
  const rawBusTypes = () => cache.remember('catalog:busTypes', () => store.listBusTypes());
  const rawBuses = () => cache.remember('catalog:buses', () => store.listBuses());
  const rawRoutes = () => cache.remember('catalog:routes', () => store.listRoutes());
  const rawSchedules = () => cache.remember('catalog:schedules', () => store.listSchedules());
  const rawLayouts = () => cache.remember('catalog:seatLayouts', () => store.listSeatLayouts());
  const rawLayoutSummaries = () => cache.remember(
    'catalog:seatLayoutSummaries',
    () => (typeof store.listSeatLayoutSummaries === 'function' ? store.listSeatLayoutSummaries() : store.listSeatLayouts()),
  );
  const rawCars = () => cache.remember('catalog:cars', () => store.listCars());
  const rawSettings = () => cache.remember(
    'catalog:settings',
    () => (typeof store.getSettings === 'function' ? store.getSettings() : Promise.resolve({})),
  );
  const invalidateCatalog = () => invalidateCacheFor(store);

  async function resolveCompany(data = {}, admin = null) {
    const companies = await rawCompanies();
    if (admin && !isSuperAdmin(admin)) {
      const allowedIds = admin.companyIds || [];
      const requestedId = data.companyId || null;
      if (requestedId && !allowedIds.includes(requestedId)) {
        throw forbidden('Cannot create or assign records to another transport company');
      }
      const targetId = requestedId || allowedIds[0];
      const match = companies.find((c) => c.id === targetId || matchesCompanyScope(c, admin));
      if (!match) throw forbidden('No active transport company assigned to your account');
      return match;
    }

    if (data.companyId) {
      const byId = companies.find((c) => c.id === data.companyId);
      if (byId) return byId;
    }
    if (data.operator || data.company) {
      const target = String(data.operator || data.company).trim().toLowerCase();
      const byName = companies.find((c) => c.name.toLowerCase() === target || c.name.toLowerCase().includes(target));
      if (byName) return byName;
    }
    return null;
  }

  return {
    // ---------- Dashboard KPIs ----------
    async stats(admin = null) {
      const todayUtc = new Date().toISOString().slice(0, 10);
      const todayP = todayPk();
      const days = lastDays();
      const bookingsLoader = typeof store.listBookingsStatsProjection === 'function'
        ? store.listBookingsStatsProjection(2000)
        : store.listBookings(2000);
      const safeStatsPromise = store.stats({ todayUtc, todayPk: todayP, days }).catch((err) => {
        if (err && err.name === 'DatabaseUnavailableError') throw err;
        return { revenueTotal: 0, revenue7d: days.map((date) => ({ date, revenue: 0, bookings: 0 })), recentBookingsCount: 0, totalBookings: 0, confirmedCount: 0, pendingCount: 0, cancelledCount: 0 };
      });
      const safeCountUsersPromise = typeof store.countUsers === 'function'
        ? store.countUsers().catch((err) => {
            if (err && err.name === 'DatabaseUnavailableError') throw err;
            return 0;
          })
        : Promise.resolve(0);
      const [allCompanies, allBuses, allRoutes, allSchedules, allBookings, layoutSummaries, baseStats, totalUsers] = await Promise.all([
        rawCompanies(),
        rawBuses(),
        rawRoutes(),
        rawSchedules(),
        bookingsLoader,
        rawLayoutSummaries(),
        safeStatsPromise,
        safeCountUsersPromise,
      ]);

      const scopedCompanies = allCompanies.filter((c) => matchesCompanyScope(c, admin));
      const scopedBuses = allBuses.filter((b) => matchesCompanyScope(b, admin));
      const scopedRoutes = allRoutes.filter((r) => isSuperAdmin(admin) || !r.companyId || matchesCompanyScope(r, admin));
      const scopedSchedules = allSchedules.filter((s) => matchesCompanyScope(s, admin));
      const scopedBookings = allBookings.filter((b) => matchesCompanyScope(b, admin));

      const confirmed = scopedBookings.filter((b) => b.status === 'Confirmed' || b.status === 'Completed');
      const pending = scopedBookings.filter((b) => b.status === 'Pending Verification' || b.status === 'Pending' || b.status === 'Under Review');
      const cancelled = scopedBookings.filter((b) => b.status === 'Cancelled' || b.status === 'Rejected');
      const todaysBookings = scopedBookings.filter(
        (b) => (b.createdAt && b.createdAt.slice(0, 10) === todayUtc) || b.date === todayP,
      );

      const todaysDepartures = scopedSchedules.filter(
        (s) => (s.status || 'Active') === 'Active' && (!s.scheduleDate || s.scheduleDate === 'daily' || s.scheduleDate === todayP),
      ).length;

      // Seat capacity & occupancy summary (supports both lightweight SQL summaries and full layout objects)
      const layoutById = new Map(layoutSummaries.map((l) => [l.id, l]));
      let totalSeatCapacity = 0;
      let blockedSeatsCount = 0;
      for (const bus of scopedBuses) {
        if ((bus.status || 'Active') !== 'Active') continue;
        const layout = (bus.seatLayoutId && layoutById.get(bus.seatLayoutId)) || layoutSummaries.find((l) => l.busId === bus.id);
        if (layout && Array.isArray(layout.seats) && layout.seats.length) {
          totalSeatCapacity += layout.seats.length;
          blockedSeatsCount += layout.seats.filter((s) => ['Unavailable', 'Maintenance', 'Reserved', 'Booked'].includes(s.status)).length;
        } else if (layout && Number(layout.totalSeats) > 0) {
          totalSeatCapacity += Number(layout.totalSeats);
          blockedSeatsCount += Number(layout.blockedSeats) || 0;
        } else {
          totalSeatCapacity += Number(bus.totalSeats) || 32;
        }
      }
      const bookedTodaySeats = scopedBookings
        .filter((b) => b.date === todayP && b.status !== 'Cancelled' && b.status !== 'Rejected')
        .reduce((sum, b) => sum + (Array.isArray(b.seats) ? b.seats.length : 1), 0);
      const occupiedSeatsCount = blockedSeatsCount + bookedTodaySeats;
      const availableSeatsCount = Math.max(0, totalSeatCapacity - occupiedSeatsCount);

      // Daily chart scoped
      const daily = isSuperAdmin(admin)
        ? baseStats.daily
        : days.map((d) => {
          const dayRows = confirmed.filter((b) => b.createdAt && b.createdAt.slice(0, 10) === d);
          return {
            date: d,
            bookings: dayRows.length,
            revenue: dayRows.reduce((sum, b) => sum + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
          };
        });

      const companyPerformance = scopedCompanies.map((c) => {
        const compBookings = scopedBookings.filter(
          (b) => b.companyId === c.id || String(b.operatorName || '').toLowerCase().includes(c.name.toLowerCase()),
        );
        const compConfirmed = compBookings.filter((b) => b.status === 'Confirmed' || b.status === 'Completed');
        const compPending = compBookings.filter((b) => b.status === 'Pending Verification' || b.status === 'Pending');
        const compBuses = scopedBuses.filter((b) => b.companyId === c.id || String(b.operator || '').toLowerCase().includes(c.name.toLowerCase()));
        return {
          companyId: c.id,
          companyName: c.name,
          status: c.status,
          busesCount: compBuses.length,
          totalBookings: compBookings.length,
          confirmedBookings: compConfirmed.length,
          pendingBookings: compPending.length,
          confirmedRevenue: compConfirmed.reduce((sum, b) => sum + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
        };
      });

      return {
        totalRevenue: confirmed.reduce((sum, b) => sum + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
        bookingsToday: todaysBookings.length,
        completedTrips: confirmed.filter((b) => b.date && b.date < todayP).length,
        cancelledBookings: cancelled.length,
        pendingVerification: pending.length,
        pendingBookings: pending.length,
        confirmedBookings: confirmed.length,
        totalBookings: scopedBookings.length,
        totalUsers: Number(totalUsers) || 0,
        totalCompanies: scopedCompanies.length,
        activeCompanies: scopedCompanies.filter((c) => c.status === 'Active').length,
        totalBuses: scopedBuses.length,
        activeBuses: scopedBuses.filter((b) => (b.status || 'Active') === 'Active').length,
        totalRoutes: scopedRoutes.length,
        todaysDepartures,
        availableSeatsCount,
        occupiedSeatsCount,
        fleetSize: scopedBuses.length + scopedSchedules.length,
        companyPerformance,
        daily,
      };
    },

    // ---------- Registered Users & Database Verification ----------
    async listUsers(filters = {}, admin = null) {
      if (typeof store.listUsers !== 'function') return [];
      const limit = Math.min(1000, Math.max(10, Number(filters.limit) || 500));
      let list = await store.listUsers(limit);
      if (admin && !isSuperAdmin(admin)) {
        const scopedBookings = (await store.listBookings(2000)).filter((b) => matchesCompanyScope(b, admin));
        const allowedUserIds = new Set(scopedBookings.map((b) => b.userId).filter(Boolean));
        const allowedEmails = new Set(scopedBookings.map((b) => String(b.email || '').toLowerCase()).filter(Boolean));
        list = list.filter((u) => allowedUserIds.has(u.id) || allowedEmails.has(String(u.email || '').toLowerCase()));
      }
      if (filters.q) {
        const q = String(filters.q).trim().toLowerCase();
        list = list.filter((u) => [u.id, u.name, u.email, u.phone, u.cnic, u.currentAddress].join(' ').toLowerCase().includes(q));
      }
      return list;
    },

    async verifyDatabase() {
      if (typeof store.verifyDatabaseHealth === 'function') {
        return await store.verifyDatabaseHealth();
      }
      const ping = typeof store.ping === 'function' ? await store.ping() : { driver: 'unknown', connected: false };
      return {
        connected: Boolean(ping && ping.connected),
        driver: ping.driver || 'unknown',
        databaseName: null,
        requiredTables: [],
        missingTables: [],
        tableCounts: {},
        readOk: Boolean(ping && ping.connected),
        writeOk: false,
        latencyMs: 0,
        checkedAt: new Date().toISOString(),
      };
    },

    // ---------- Bookings & Reports ----------
    async bookings(limitOrFilters = 500, admin = null) {
      const filters = typeof limitOrFilters === 'object' && limitOrFilters !== null ? limitOrFilters : { limit: limitOrFilters };
      const limit = Number(filters.limit) || 500;
      let list = (await store.listBookings(limit)).filter((b) => matchesCompanyScope(b, admin));
      if (filters.companyId) {
        const comp = await store.getCompany(filters.companyId);
        list = list.filter((b) => b.companyId === filters.companyId || (comp && String(b.operatorName || '').toLowerCase().includes(comp.name.toLowerCase())));
      }
      if (filters.busId) list = list.filter((b) => b.busId === filters.busId);
      if (filters.status) list = list.filter((b) => b.status === filters.status);
      if (filters.date) list = list.filter((b) => b.date === filters.date);
      if (filters.q) {
        const q = String(filters.q).toLowerCase();
        list = list.filter((b) => [b.id, b.ticketNumber, b.operatorName, b.from, b.to, b.contactPhone, ...(b.passengers || []).map((p) => p.name)].join(' ').toLowerCase().includes(q));
      }
      return list;
    },

    async reports(filters = {}, admin = null) {
      const bookings = await this.bookings({ ...filters, limit: 2000 }, admin);
      const payments = await this.payments(filters, admin);
      const companies = await this.listCompanies(admin);
      let rows = bookings;
      if (filters.dateFrom) rows = rows.filter((b) => b.date >= filters.dateFrom);
      if (filters.dateTo) rows = rows.filter((b) => b.date <= filters.dateTo);
      if (filters.paymentStatus) {
        const payByBooking = new Map(payments.map((p) => [p.bookingId, p.status]));
        rows = rows.filter((b) => (payByBooking.get(b.id) || (b.paymentVerified ? 'Verified' : 'Pending Verification')) === filters.paymentStatus);
      }

      const confirmed = rows.filter((b) => b.status === 'Confirmed' || b.status === 'Completed');
      const pending = rows.filter((b) => b.status === 'Pending Verification' || b.status === 'Pending' || b.status === 'Under Review');

      return {
        summary: {
          totalBookings: rows.length,
          confirmedBookings: confirmed.length,
          pendingVerification: pending.length,
          confirmedRevenue: confirmed.reduce((s, b) => s + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
          pendingRevenue: pending.reduce((s, b) => s + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
        },
        companies: companies.map((c) => {
          const cb = rows.filter((b) => b.companyId === c.id || String(b.operatorName || '').toLowerCase().includes(c.name.toLowerCase()));
          const cc = cb.filter((b) => b.status === 'Confirmed' || b.status === 'Completed');
          return {
            companyId: c.id,
            companyName: c.name,
            bookings: cb.length,
            confirmed: cc.length,
            revenue: cc.reduce((s, b) => s + ((b.amount && b.amount.total) || b.totalAmount || 0), 0),
          };
        }),
        rows,
      };
    },

    // ---------- Payments ----------
    async payments(filters = {}, admin = null) {
      let list = typeof store.listPayments === 'function' ? await store.listPayments(1000) : [];
      list = list.filter((p) => matchesCompanyScope(p, admin));
      if (filters.companyId) {
        const comp = await store.getCompany(filters.companyId);
        list = list.filter((p) => p.companyId === filters.companyId || (comp && String(p.operatorName || '').toLowerCase().includes(comp.name.toLowerCase())));
      }
      if (filters.status) list = list.filter((p) => p.status === filters.status);
      if (filters.method) list = list.filter((p) => String(p.method || '').toLowerCase().includes(String(filters.method).toLowerCase()));
      return list;
    },

    async updatePaymentStatus(bookingId, { paymentStatus, note = null }, admin = null) {
      const allowed = ['Pending', 'Pending Verification', 'Under Review', 'Verified', 'Rejected', 'Refunded'];
      if (!allowed.includes(paymentStatus)) {
        throw badRequest(`Invalid payment status. Must be one of: ${allowed.join(', ')}`);
      }
      const existing = await store.getBooking(String(bookingId || '').trim().toUpperCase());
      if (!existing) throw notFound('Booking not found');
      assertCompanyAccess(existing, admin, 'payment record');
      if (typeof store.updatePaymentStatus !== 'function') {
        throw badRequest('Payment management is unavailable on current store');
      }
      const res = await store.updatePaymentStatus(existing.id, {
        paymentStatus,
        note: note ? String(note).trim().slice(0, 300) : null,
        adminEmail: admin ? admin.email : 'admin',
      });
      if (!res) throw notFound('Booking not found');
      return {
        ...res,
        paymentStatus: (res.payment && res.payment.status) || paymentStatus,
        bookingStatus: (res.booking && res.booking.status) || null,
      };
    },

    messages: () => store.listMessages(),

    // ---------- Companies ----------
    async listCompanies(admin = null) {
      const companies = await rawCompanies();
      return companies.filter((c) => matchesCompanyScope(c, admin));
    },

    async createCompany(data = {}, admin = null) {
      if (admin && !isSuperAdmin(admin)) {
        throw forbidden('Only Super Admin can register new transport companies');
      }
      const name = String(data.name || '').trim();
      if (!name || name.length < 2) throw badRequest('Company name must be at least 2 characters');
      const existing = await store.listCompanies();
      if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        throw conflict('A transport company with this name already exists');
      }
      const nowIso = new Date().toISOString();
      const company = {
        id: data.id || shortUid('comp'),
        name,
        type: data.type || 'Bus Service',
        phone: data.phone ? String(data.phone).trim() : '',
        email: data.email ? String(data.email).trim() : '',
        cityHeadquarters: String(data.cityHeadquarters || data.city || 'Quetta').trim(),
        address: String(data.address || '').trim(),
        logoUrl: data.logoUrl ? String(data.logoUrl).trim() : '',
        status: data.status || 'Active',
        description: String(data.description || '').trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const saved = await store.saveCompany(company);
      invalidateCatalog();
      return saved;
    },

    async updateCompany(id, data = {}, admin = null) {
      const existing = await store.getCompany(id);
      if (!existing) throw notFound('Company not found');
      assertCompanyAccess(existing, admin, 'company');
      if (data.name && data.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
        const all = await rawCompanies();
        if (all.some((c) => c.id !== id && c.name.toLowerCase() === data.name.trim().toLowerCase())) {
          throw conflict('Another transport company already uses this name');
        }
      }
      const updated = {
        ...existing,
        ...data,
        id,
        name: data.name ? String(data.name).trim() : existing.name,
        cityHeadquarters: data.cityHeadquarters || data.city || existing.cityHeadquarters,
        logoUrl: data.logoUrl !== undefined ? String(data.logoUrl).trim() : existing.logoUrl,
        address: data.address !== undefined ? String(data.address).trim() : existing.address,
        updatedAt: new Date().toISOString(),
      };
      const saved = await store.saveCompany(updated);
      invalidateCatalog();
      return saved;
    },

    async setCompanyStatus(id, status, admin = null) {
      if (!['Active', 'Inactive', 'Suspended'].includes(status)) {
        throw badRequest('Invalid company status. Allowed: Active, Inactive, Suspended');
      }
      return this.updateCompany(id, { status }, admin);
    },

    async deleteCompany(id, admin = null) {
      if (admin && !isSuperAdmin(admin)) {
        throw forbidden('Only Super Admin can remove transport companies');
      }
      const existing = await store.getCompany(id);
      if (!existing) throw notFound('Company not found');
      const deps = await store.countCompanyDependencies(id);
      if (deps.bookings > 0 || deps.buses > 0 || deps.schedules > 0) {
        throw conflict(
          `Cannot delete ${existing.name} because it has ${deps.bookings} booking(s), ${deps.buses} bus(es), and ${deps.schedules} schedule(s). Deactivate the company instead.`,
        );
      }
      await store.deleteCompany(id);
      invalidateCatalog();
      return existing;
    },

    async getCompanyReport(id, admin = null) {
      const comp = await store.getCompany(id);
      if (!comp) throw notFound('Company not found');
      assertCompanyAccess(comp, admin, 'company report');
      const report = await this.reports({ companyId: id }, admin);
      const buses = (await store.listBuses()).filter((b) => b.companyId === id || String(b.operator || '').toLowerCase() === comp.name.toLowerCase());
      const schedules = (await store.listSchedules()).filter((s) => s.companyId === id || String(s.operator || '').toLowerCase() === comp.name.toLowerCase());
      return {
        company: comp,
        busesCount: buses.length,
        schedulesCount: schedules.length,
        ...report,
      };
    },

    // ---------- Terminals ----------
    async listTerminals(admin = null) {
      const terminals = await rawTerminals();
      return terminals.filter((t) => matchesCompanyScope(t, admin));
    },

    async createTerminal(data = {}, admin = null) {
      if (!data.city || !data.name) throw badRequest('City and terminal name are required');
      const company = await resolveCompany(data, admin);
      const companyName = company ? company.name : String(data.company || '').trim();
      if (!companyName) throw badRequest('Company / operator is required');
      const terminal = {
        id: shortUid('term'),
        companyId: company ? company.id : (data.companyId || null),
        company: companyName,
        city: String(data.city).trim(),
        name: String(data.name).trim(),
        address: data.address ? String(data.address).trim() : '',
        phone: data.phone ? String(data.phone).trim() : '',
        status: data.status || 'Active',
      };
      const saved = await store.saveTerminal(terminal);
      invalidateCatalog();
      return saved;
    },

    async updateTerminal(id, data = {}, admin = null) {
      const existing = await store.getTerminal(id);
      if (!existing) throw notFound('Terminal not found');
      assertCompanyAccess(existing, admin, 'terminal');
      const company = data.companyId || data.company ? await resolveCompany(data, admin) : null;
      const saved = await store.saveTerminal({
        ...existing,
        ...data,
        id,
        companyId: company ? company.id : existing.companyId,
        company: company ? company.name : (data.company ? String(data.company).trim() : existing.company),
      });
      invalidateCatalog();
      return saved;
    },

    async deleteTerminal(id, admin = null) {
      const existing = await store.getTerminal(id);
      if (!existing) throw notFound('Terminal not found');
      assertCompanyAccess(existing, admin, 'terminal');
      await store.deleteTerminal(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- Bus Types ----------
    async listBusTypes() {
      return await rawBusTypes();
    },

    async createBusType(data = {}, admin = null) {
      if (admin && !isSuperAdmin(admin)) {
        throw forbidden('Only Super Admin can configure global bus types');
      }
      const name = String(data.name || '').trim();
      if (!name) throw badRequest('Bus type name is required');
      const bt = {
        id: data.id || shortUid('bt'),
        name,
        defaultLayoutType: data.defaultLayoutType || '2x2',
        defaultRows: Number(data.defaultRows) || 8,
        defaultCols: Number(data.defaultCols) || 4,
        description: String(data.description || '').trim(),
        isSystem: 0,
        status: data.status || 'Active',
        createdAt: new Date().toISOString(),
      };
      const saved = await store.saveBusType(bt);
      invalidateCatalog();
      return saved;
    },

    async deleteBusType(id, admin = null) {
      if (admin && !isSuperAdmin(admin)) {
        throw forbidden('Only Super Admin can delete bus types');
      }
      const ok = await store.deleteBusType(id);
      if (!ok) throw badRequest('Built-in system bus types cannot be deleted');
      invalidateCatalog();
      return { success: true, id };
    },

    // ---------- Buses Fleet CRUD ----------
    async listBuses(admin = null) {
      const buses = await rawBuses();
      return buses.filter((b) => matchesCompanyScope(b, admin));
    },

    async createBus(data = {}, admin = null) {
      if (!data.from || !data.to) throw badRequest('Origin and destination cities are required');
      const company = await resolveCompany(data, admin);
      const operatorName = company ? company.name : String(data.operator || '').trim();
      if (!operatorName) throw badRequest('Transport company is required');
      const nowIso = new Date().toISOString();
      const busId = data.id || shortUid('bus');
      const type = String(data.type || 'Business Class').trim();
      const isSleeper = /sleeper/i.test(type);

      let seatLayoutId = data.seatLayoutId || null;
      if (!seatLayoutId) {
        const arrangement = data.arrangement || (isSleeper ? '2x1' : '2x2');
        const rowsCount = Number(data.rowsCount) || (isSleeper ? 6 : 8);
        const colsCount = Number(data.colsCount) || (arrangement === '2x1' ? 3 : 4);
        const layout = {
          id: `layout-${busId}`,
          companyId: company ? company.id : (data.companyId || null),
          busId,
          name: `${data.busName || operatorName} ${type} Layout`,
          busType: type,
          arrangement,
          rowsCount,
          colsCount,
          aisleAfterCols: arrangement === '1x1' ? [1] : [2],
          driverPosition: data.driverPosition || 'left',
          doorPosition: data.doorPosition || 'left',
          hasUpperDeck: isSleeper,
          config: { frontLabel: "Driver's Cabin" },
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        layout.seats = buildSeatsFromLayout(layout);
        await store.saveSeatLayout(layout);
        seatLayoutId = layout.id;
      }

      const assignedLayout = await store.getSeatLayout(seatLayoutId);
      const totalSeats = Number(data.totalSeats) || (assignedLayout && assignedLayout.seats ? assignedLayout.seats.length : (isSleeper ? 36 : 32));
      const facilities = Array.isArray(data.facilities)
        ? data.facilities
        : (data.facilities ? String(data.facilities).split(',').map((s) => s.trim()).filter(Boolean) : ['LED TV', 'Air Conditioning (AC)', 'Mobile Charging Ports']);

      const bus = {
        id: busId,
        companyId: company ? company.id : (data.companyId || null),
        operator: operatorName,
        busName: String(data.busName || `${operatorName} ${type}`).trim(),
        registrationNumber: String(data.registrationNumber || '').trim(),
        model: String(data.model || '').trim(),
        type,
        totalSeats,
        seatLayoutId,
        from: String(data.from).trim(),
        to: String(data.to).trim(),
        via: data.via ? String(data.via).trim() : 'Direct',
        times: Array.isArray(data.times) ? data.times : ['07:30 AM', '04:30 PM'],
        classes: Array.isArray(data.classes) ? data.classes : [{ label: type, price: Number(data.price) || 4000 }],
        facilities,
        description: String(data.description || '').trim(),
        image: data.image || (company && company.logoUrl) || '/assets/images/buses/business-bus.webp',
        maintenanceStatus: data.maintenanceStatus || 'Operational',
        status: data.status || 'Active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const saved = await store.saveBus(bus);
      invalidateCatalog();
      return saved;
    },

    async updateBus(id, data = {}, admin = null) {
      const existing = await store.getBus(id);
      if (!existing) throw notFound('Bus not found');
      assertCompanyAccess(existing, admin, 'bus');
      const company = (data.companyId || data.operator) ? await resolveCompany(data, admin) : null;
      const facilities = Array.isArray(data.facilities)
        ? data.facilities
        : (data.facilities !== undefined ? String(data.facilities).split(',').map((s) => s.trim()).filter(Boolean) : existing.facilities);

      let seatLayoutId = data.seatLayoutId !== undefined ? data.seatLayoutId : existing.seatLayoutId;
      let totalSeats = data.totalSeats !== undefined ? Number(data.totalSeats) : existing.totalSeats;
      if (seatLayoutId && seatLayoutId !== existing.seatLayoutId) {
        const layout = await store.getSeatLayout(seatLayoutId);
        if (!layout) throw notFound('Assigned seat layout not found');
        assertCompanyAccess(layout, admin, 'seat layout');
        if (layout.seats && layout.seats.length) totalSeats = layout.seats.length;
      }

      const updated = {
        ...existing,
        ...data,
        id,
        companyId: company ? company.id : existing.companyId,
        operator: company ? company.name : (data.operator ? String(data.operator).trim() : existing.operator),
        seatLayoutId,
        totalSeats,
        facilities,
        updatedAt: new Date().toISOString(),
      };
      const saved = await store.saveBus(updated);
      invalidateCatalog();
      return saved;
    },

    async getBusHistory(id, admin = null) {
      const bus = await store.getBus(id);
      if (!bus) throw notFound('Bus not found');
      assertCompanyAccess(bus, admin, 'bus');
      const bookings = await store.getBusBookingHistory(id);
      return { bus, bookings };
    },

    async deleteBus(id, admin = null) {
      const existing = await store.getBus(id);
      if (!existing) throw notFound('Bus not found');
      assertCompanyAccess(existing, admin, 'bus');
      const deps = await store.countBusDependencies(id);
      if (deps.bookings > 0) {
        throw conflict(
          `Cannot delete bus ${existing.busName || existing.id} because ${deps.bookings} booking record(s) are linked to it. Mark the bus as Inactive or Maintenance instead.`,
        );
      }
      await store.deleteBus(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- Visual Seat Layouts & Per-Seat Status ----------
    async listSeatLayouts(admin = null) {
      const layouts = await rawLayouts();
      if (!admin || isSuperAdmin(admin)) return layouts;
      const buses = await this.listBuses(admin);
      const busIds = new Set(buses.map((b) => b.id));
      return layouts.filter((l) => matchesCompanyScope(l, admin) || (l.busId && busIds.has(l.busId)));
    },

    async getSeatLayout(id, admin = null) {
      const layout = await store.getSeatLayout(id);
      if (!layout) throw notFound('Seat layout not found');
      if (admin && !isSuperAdmin(admin)) {
        const buses = await this.listBuses(admin);
        const busIds = new Set(buses.map((b) => b.id));
        if (!matchesCompanyScope(layout, admin) && (!layout.busId || !busIds.has(layout.busId))) {
          throw forbidden('Seat layout is outside your company scope');
        }
      }
      return layout;
    },

    async saveSeatLayout(data = {}, admin = null) {
      const layoutId = data.id || shortUid('layout');
      const existing = data.id ? await store.getSeatLayout(data.id) : null;
      if (existing) assertCompanyAccess(existing, admin, 'seat layout');

      let bus = null;
      if (data.busId) {
        bus = await store.getBus(data.busId);
        if (!bus) throw notFound('Selected bus not found');
        assertCompanyAccess(bus, admin, 'bus');
      }

      const company = (data.companyId || (bus && bus.companyId))
        ? await resolveCompany({ companyId: data.companyId || bus.companyId }, admin)
        : await resolveCompany({}, admin);

      if (existing && !data.confirmOverride) {
        const activeCount = await store.countActiveSeatBookings({
          busId: data.busId || existing.busId,
          layoutId,
        });
        const newSeatNumbers = new Set((Array.isArray(data.seats) ? data.seats : []).map((s) => String(s.seatNumber).toUpperCase()));
        const removedSeats = (existing.seats || []).filter((s) => !newSeatNumbers.has(String(s.seatNumber).toUpperCase()));
        if (activeCount > 0 && (removedSeats.length > 0 || Number(data.rowsCount) !== Number(existing.rowsCount) || Number(data.colsCount) !== Number(existing.colsCount))) {
          throw conflict(
            `This bus/layout has ${activeCount} active customer booking(s). Confirm override explicitly to regenerate layout geometry.`,
            { activeBookings: activeCount, requiresConfirmation: true },
          );
        }
      }

      const layout = {
        id: layoutId,
        companyId: company ? company.id : (existing && existing.companyId) || null,
        busId: data.busId !== undefined ? data.busId : (existing && existing.busId) || null,
        name: String(data.name || (existing && existing.name) || 'Custom Bus Layout').trim(),
        busType: String(data.busType || (existing && existing.busType) || 'Business Class').trim(),
        arrangement: String(data.arrangement || (existing && existing.arrangement) || '2x2').trim(),
        rowsCount: Math.min(18, Math.max(1, Number(data.rowsCount || (existing && existing.rowsCount) || 8))),
        colsCount: Math.min(6, Math.max(1, Number(data.colsCount || (existing && existing.colsCount) || 4))),
        aisleAfterCols: Array.isArray(data.aisleAfterCols) ? data.aisleAfterCols.map(Number) : (existing && existing.aisleAfterCols) || [2],
        driverPosition: data.driverPosition || (existing && existing.driverPosition) || 'left',
        doorPosition: data.doorPosition || (existing && existing.doorPosition) || 'left',
        hasUpperDeck: data.hasUpperDeck !== undefined ? Boolean(data.hasUpperDeck) : Boolean(existing && existing.hasUpperDeck),
        config: data.config || (existing && existing.config) || { frontLabel: "Driver's Cabin" },
      };

      layout.seats = Array.isArray(data.seats) && data.seats.length
        ? data.seats.map((s) => ({
          id: s.id || `${layout.id}:${s.seatNumber}:${s.deck || 'main'}`,
          layoutId: layout.id,
          busId: layout.busId,
          seatNumber: String(s.seatNumber).trim().toUpperCase(),
          rowNo: Number(s.rowNo) || 1,
          colNo: Number(s.colNo) || 1,
          deck: s.deck || 'main',
          category: s.category || 'Standard',
          positionType: s.positionType || 'window',
          fareOverride: s.fareOverride != null && s.fareOverride !== '' ? Number(s.fareOverride) : null,
          status: s.status || 'Available',
          lockReason: s.lockReason || null,
          updatedBy: admin ? admin.email : 'admin',
        }))
        : buildSeatsFromLayout(layout, existing ? existing.seats : []);

      const saved = await store.saveSeatLayout(layout);
      invalidateCatalog();
      return saved;
    },

    async updateSeatStatus(layoutId, seatId, updates = {}, admin = null) {
      const layout = await this.getSeatLayout(layoutId, admin);
      const validStatuses = ['Available', 'Booked', 'Held', 'Temporarily Locked', 'Reserved', 'Unavailable', 'Maintenance'];
      if (updates.status && !validStatuses.includes(updates.status)) {
        throw badRequest(`Invalid seat status. Allowed: ${validStatuses.join(', ')}`);
      }
      const targetSeat = (layout.seats || []).find(
        (s) => String(s.id).toUpperCase() === String(seatId).toUpperCase() || String(s.seatNumber).toUpperCase() === String(seatId).toUpperCase(),
      );
      if (!targetSeat) throw notFound('Seat not found in layout');

      if (!updates.confirmOverride) {
        const activeSeatBookings = await store.countActiveSeatBookings({
          busId: layout.busId,
          layoutId: layout.id,
          seatNumbers: [targetSeat.seatNumber],
        });
        if (activeSeatBookings > 0 && updates.status && updates.status !== 'Booked') {
          throw conflict(
            `Seat ${targetSeat.seatNumber} has ${activeSeatBookings} active customer booking(s) and cannot be overwritten without explicit confirmation.`,
            { activeBookings: activeSeatBookings, seatNumber: targetSeat.seatNumber, requiresConfirmation: true },
          );
        }
      }

      const saved = await store.updateBusSeatStatus(layoutId, seatId, {
        status: updates.status,
        category: updates.category,
        fareOverride: updates.fareOverride,
        lockReason: updates.lockReason,
        updatedBy: admin ? admin.email : 'admin',
      });
      if (!saved) throw notFound('Seat not found');
      invalidateCatalog();
      return saved;
    },

    async deleteSeatLayout(id, admin = null) {
      const existing = await this.getSeatLayout(id, admin);
      const activeCount = await store.countActiveSeatBookings({ layoutId: id, busId: existing.busId });
      if (activeCount > 0) {
        throw conflict(`Cannot delete seat layout with ${activeCount} active customer booking(s)`);
      }
      await store.deleteSeatLayout(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- Routes & Stops CRUD ----------
    async listRoutes(admin = null) {
      const routes = await rawRoutes();
      return routes.filter((r) => isSuperAdmin(admin) || !r.companyId || matchesCompanyScope(r, admin));
    },

    async saveRoute(data = {}, admin = null) {
      const fromCity = String(data.fromCity || data.from || '').trim();
      const toCity = String(data.toCity || data.to || '').trim();
      if (!fromCity || !toCity) throw badRequest('Origin and destination cities are required');
      if (fromCity.toLowerCase() === toCity.toLowerCase()) throw badRequest('Origin and destination must differ');
      const existing = data.id ? await store.getRoute(data.id) : null;
      if (existing) assertCompanyAccess(existing, admin, 'route');
      const company = await resolveCompany(data, admin);

      const rawStops = Array.isArray(data.stops) ? data.stops : [];
      const stops = rawStops.length
        ? rawStops.map((s, idx) => ({
          id: s.id || shortUid('rs'),
          stopOrder: Number(s.stopOrder) || (idx + 1),
          cityName: String(s.cityName || '').trim(),
          terminalName: String(s.terminalName || '').trim(),
          stopoverMinutes: Number(s.stopoverMinutes) || 0,
          offsetMinutes: Number(s.offsetMinutes) || 0,
        })).filter((s) => s.cityName)
        : [
          { id: shortUid('rs'), stopOrder: 1, cityName: fromCity, terminalName: `${fromCity} Terminal`, stopoverMinutes: 0, offsetMinutes: 0 },
          ...(data.via && String(data.via).toLowerCase() !== 'direct'
            ? [{ id: shortUid('rs'), stopOrder: 2, cityName: String(data.via).trim(), terminalName: `${String(data.via).trim()} Stop`, stopoverMinutes: 20, offsetMinutes: 240 }]
            : []),
          { id: shortUid('rs'), stopOrder: data.via && String(data.via).toLowerCase() !== 'direct' ? 3 : 2, cityName: toCity, terminalName: `${toCity} Terminal`, stopoverMinutes: 0, offsetMinutes: 600 },
        ];

      const viaJoined = stops.length > 2 ? stops.slice(1, -1).map((s) => s.cityName).join(' / ') : (data.via || 'Direct');

      const route = {
        id: data.id || shortUid('rt'),
        companyId: company ? company.id : (existing && existing.companyId) || null,
        mode: data.mode || 'bus',
        fromCity,
        toCity,
        via: viaJoined,
        distanceKm: data.distanceKm != null && data.distanceKm !== '' ? Number(data.distanceKm) : null,
        estimatedDuration: String(data.estimatedDuration || '').trim(),
        basePrice: Number(data.basePrice) || 3500,
        status: data.status || 'Active',
        stops,
      };
      const saved = await store.saveRoute(route);
      invalidateCatalog();
      return saved;
    },

    async deleteRoute(id, admin = null) {
      const existing = await store.getRoute(id);
      if (!existing) throw notFound('Route not found');
      assertCompanyAccess(existing, admin, 'route');
      await store.deleteRoute(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- Schedules (Trips) CRUD with Overlap Prevention ----------
    async listSchedules(admin = null) {
      const schedules = await rawSchedules();
      return schedules.filter((s) => matchesCompanyScope(s, admin));
    },

    async createSchedule(data = {}, admin = null) {
      if (!data.from_city || !data.to_city || !data.departure_time) {
        throw badRequest('Departure city, destination city, and departure time are required');
      }
      const company = await resolveCompany(data, admin);
      const operatorName = company ? company.name : String(data.operator || '').trim();
      if (!operatorName) throw badRequest('Transport company / operator is required');

      let bus = null;
      if (data.busId) {
        bus = await store.getBus(data.busId);
        if (!bus) throw notFound('Assigned bus not found');
        assertCompanyAccess(bus, admin, 'bus');
      }

      const scheduleDate = String(data.scheduleDate || 'daily').trim();
      const depTime = String(data.departure_time).trim();
      const arrTime = String(data.arrival_time || '08:00 PM').trim();

      if (bus) {
        const allSchedules = await store.listSchedules();
        const clash = allSchedules.find((s) => {
          if (s.busId !== bus.id || (s.status || 'Active') !== 'Active') return false;
          const sameDay = s.scheduleDate === 'daily' || scheduleDate === 'daily' || s.scheduleDate === scheduleDate;
          if (!sameDay) return false;
          return intervalsOverlap(depTime, arrTime, s.departure_time, s.arrival_time);
        });
        if (clash) {
          throw conflict(
            `Schedule conflict: Bus ${bus.busName || bus.id} already has an active departure (${clash.schedule_id}: ${clash.departure_time} – ${clash.arrival_time}) overlapping this window.`,
          );
        }
      }

      const seatLayoutId = data.seatLayoutId || (bus && bus.seatLayoutId) || null;
      const layout = seatLayoutId ? await store.getSeatLayout(seatLayoutId) : null;
      const defaultSeatsCount = layout && Array.isArray(layout.seats)
        ? layout.seats.filter((s) => s.status === 'Available').length
        : (bus ? Number(bus.totalSeats) : (data.category === 'Sleeper' ? 16 : 28));

      const schedule = {
        schedule_id: data.schedule_id || shortUid('sch'),
        companyId: company ? company.id : (bus && bus.companyId) || data.companyId || null,
        busId: bus ? bus.id : (data.busId || null),
        seatLayoutId,
        routeId: data.routeId || null,
        vehicleId: bus ? bus.id : (data.busId || null),
        operator: operatorName,
        bus_name: String(data.bus_name || (bus && bus.busName) || `${operatorName} Express`).trim(),
        category: data.category || (bus && bus.type) || 'Sleeper',
        seat_layout: data.seat_layout || (layout && layout.arrangement) || '2x1',
        bus_type: data.bus_type || (bus && bus.type) || `${data.category || 'Sleeper'} Class`,
        from_city: String(data.from_city).trim(),
        to_city: String(data.to_city).trim(),
        via: data.via || (bus && bus.via) || 'Direct',
        from_terminal: data.from_terminal || `${data.from_city} Terminal`,
        to_terminal: data.to_terminal || `${data.to_city} Terminal`,
        departure_time: depTime,
        arrival_time: arrTime,
        ticket_price: Number(data.ticket_price) || 4500,
        categoryFares: data.categoryFares || {},
        scheduleDate,
        seats_available: Number(data.seats_available) || defaultSeatsCount,
        status: data.status || 'Active',
      };
      const saved = await store.saveSchedule(schedule);
      invalidateCatalog();
      return saved;
    },

    async updateSchedule(id, data = {}, admin = null) {
      const existing = await store.getSchedule(id);
      if (!existing) throw notFound('Schedule not found');
      assertCompanyAccess(existing, admin, 'schedule');
      const company = (data.companyId || data.operator) ? await resolveCompany(data, admin) : null;
      const busId = data.busId !== undefined ? data.busId : existing.busId;
      const depTime = String(data.departure_time || existing.departure_time).trim();
      const arrTime = String(data.arrival_time || existing.arrival_time).trim();
      const scheduleDate = String(data.scheduleDate || existing.scheduleDate || 'daily').trim();
      const nextStatus = data.status || existing.status || 'Active';

      if (busId && nextStatus === 'Active') {
        const allSchedules = await store.listSchedules();
        const clash = allSchedules.find((s) => {
          if (s.schedule_id === id || s.busId !== busId || (s.status || 'Active') !== 'Active') return false;
          const sameDay = s.scheduleDate === 'daily' || scheduleDate === 'daily' || s.scheduleDate === scheduleDate;
          if (!sameDay) return false;
          return intervalsOverlap(depTime, arrTime, s.departure_time, s.arrival_time);
        });
        if (clash) {
          throw conflict(
            `Schedule overlap detected with ${clash.schedule_id} (${clash.departure_time} – ${clash.arrival_time}) on the same bus.`,
          );
        }
      }

      const updated = {
        ...existing,
        ...data,
        schedule_id: id,
        companyId: company ? company.id : existing.companyId,
        operator: company ? company.name : (data.operator ? String(data.operator).trim() : existing.operator),
        busId,
        departure_time: depTime,
        arrival_time: arrTime,
        scheduleDate,
        ticket_price: data.ticket_price !== undefined ? Number(data.ticket_price) : existing.ticket_price,
        seats_available: data.seats_available !== undefined ? Number(data.seats_available) : existing.seats_available,
      };
      const saved = await store.saveSchedule(updated);
      invalidateCatalog();
      return saved;
    },

    async deleteSchedule(id, admin = null) {
      const existing = await store.getSchedule(id);
      if (!existing) throw notFound('Schedule not found');
      assertCompanyAccess(existing, admin, 'schedule');
      const allBookings = await store.listBookings(500);
      const activeBookings = allBookings.filter((b) => b.scheduleId === id && b.status !== 'Cancelled' && b.status !== 'Rejected');
      if (activeBookings.length > 0) {
        throw conflict(`Cannot delete schedule ${id} because ${activeBookings.length} booking(s) reference it. Set status to Inactive instead.`);
      }
      await store.deleteSchedule(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- 2D Cars CRUD ----------
    async listCars() {
      return await rawCars();
    },

    async createCar(data = {}) {
      if (!data.model || !data.daily_rate) throw badRequest('Car model and daily rate are required');
      const car = {
        car_id: data.car_id || shortUid('car'),
        model: String(data.model).trim(),
        type: data.type || 'Sedan (AC)',
        seats: Number(data.seats) || 4,
        daily_rate: Number(data.daily_rate) || 5000,
        image_2d_url: data.image_2d_url || '/assets/images/cars/corolla-gli.webp',
        features: Array.isArray(data.features)
          ? data.features
          : (data.features ? String(data.features).split(',').map((f) => f.trim()).filter(Boolean) : ['Chilled AC', 'Fuel Efficient', 'Experienced Chauffeur']),
        fares: data.fares && typeof data.fares === 'object' ? data.fares : null,
        available: data.available !== false,
        status: data.status || 'Active',
      };
      const saved = await store.saveCar(car);
      invalidateCatalog();
      return saved;
    },

    async updateCar(id, data = {}) {
      const existing = await store.getCar(id);
      if (!existing) throw notFound('Car not found');
      const updated = {
        ...existing,
        ...data,
        car_id: id,
        daily_rate: data.daily_rate !== undefined ? Number(data.daily_rate) : existing.daily_rate,
        seats: data.seats !== undefined ? Number(data.seats) : existing.seats,
        features: Array.isArray(data.features)
          ? data.features
          : (data.features ? String(data.features).split(',').map((f) => f.trim()).filter(Boolean) : existing.features),
      };
      const saved = await store.saveCar(updated);
      invalidateCatalog();
      return saved;
    },

    async deleteCar(id) {
      const existing = await store.getCar(id);
      if (!existing) throw notFound('Car not found');
      await store.deleteCar(id);
      invalidateCatalog();
      return existing;
    },

    // ---------- Settings & Scoped Audit Logs ----------
    async getSettings() {
      return await rawSettings();
    },

    async saveSettings(patch = {}, admin = null) {
      if (admin && !isSuperAdmin(admin)) {
        throw forbidden('Only Super Admin can change global platform settings');
      }
      if (typeof store.saveSettings !== 'function') return {};
      const saved = await store.saveSettings(patch);
      invalidateCatalog();
      return saved;
    },

    async listAuditLogs({ limit = 200, companyId = null } = {}, admin = null) {
      if (typeof store.listAuditLogs !== 'function') return [];
      const logs = await store.listAuditLogs(Math.min(500, Math.max(10, Number(limit) || 200)));
      if (!admin || isSuperAdmin(admin)) {
        return companyId ? logs.filter((l) => l.companyId === companyId) : logs;
      }
      const allowedIds = new Set(admin.companyIds || []);
      return logs.filter(
        (l) => (l.companyId && allowedIds.has(l.companyId))
          || (l.actorId && String(l.actorId).toLowerCase() === String(admin.email).toLowerCase()),
      );
    },
  };
}

module.exports = { createAdminService, DEFAULT_COMPANIES, DEFAULT_TERMINALS, matchesCompanyScope, assertCompanyAccess };
