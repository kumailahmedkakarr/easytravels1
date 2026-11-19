'use strict';

const crypto = require('crypto');
const config = require('../config');
const { HttpError, badRequest, unauthorized, notFound, conflict, forbidden } = require('../utils/errors');
const { DuplicateKeyError, DatabaseUnavailableError, DatabaseSchemaError } = require('../db/errors');
const { phoneKey } = require('../utils/phone');
const { isPast, todayPk } = require('../utils/dates');
const { isCustomerOwner, canDownloadTicket, sanitizePublicBookingSummary, isValidPkPhone } = require('../utils/ticket-security');
const logger = require('../utils/logger');
const { cacheFor, invalidateCacheFor } = require('../utils/cache');
const { parseCookies, isSecureRequest, verifyPassword: safeVerifyPassword } = require('../services/admin-auth.service');
const {
  scryptHashPassword,
  validatePasswordStrength,
  validateEmailAddress,
  validateAndDecodeAvatarImage,
  uploadAvatarToSupabaseStorage,
  deleteAvatarFromSupabaseStorage,
  validateProfilePatch,
  generateEmailVerificationCode,
  hashEmailVerificationCode,
  verifyEmailVerificationCodeHash,
  computeAccountStats,
} = require('../services/account.service');
const {
  DEFAULT_BUS_TYPES,
  DEFAULT_COMPANIES,
  DEFAULT_ROUTES,
  DEFAULT_SEAT_LAYOUTS,
  DEFAULT_BUSES,
  DEFAULT_SCHEDULES,
  DEFAULT_CARS,
  buildSeatsFromLayout,
} = require('../data/default-platform-seed');

// In-memory cache & fallback store (when currentStore is null in standalone unit tests)
const users = [];
const seatLocks = new Map(); // key: `${scheduleId}|${seatId}` -> { userId, expiresAt }
const portalBookings = [];
let currentStore = null;
let currentTicketAccess = null;

// Helper token generator/verifier for customers
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (body) => crypto.createHmac('sha256', config.authSecret).update(body).digest('base64url');

const CUSTOMER_COOKIE_NAME = 'et_customer_session';
const CUSTOMER_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function buildCustomerCookie(token, req, maxAgeSeconds = Math.floor(CUSTOMER_TOKEN_TTL_MS / 1000)) {
  const parts = [
    `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function buildClearCustomerCookie(req) {
  const parts = [
    `${CUSTOMER_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function issueCustomerToken(user) {
  const body = b64({
    sub: user.id,
    role: 'customer',
    email: user.email,
    name: user.name,
    sv: Number(user.sessionVersion || 1),
    exp: Date.now() + CUSTOMER_TOKEN_TTL_MS,
  });
  return `${body}.${sign(body)}`;
}

function publicUserShape(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    cnic: user.cnic || '',
    currentAddress: user.currentAddress || '',
    city: user.city || '',
    avatarUrl: user.avatarUrl || '',
    status: user.status || 'Active',
    emailVerified: user.emailVerified !== false,
    createdAt: user.createdAt || null,
  };
}

function verifyCustomerToken(token) {
  const [body, signature] = String(token || '').split('.');
  if (!body || !signature) return null;
  const good = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.role === 'customer' && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

async function resolveAuthUser(ctx) {
  const header = (ctx && ctx.req && ctx.req.headers && ctx.req.headers.authorization) || '';
  const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const cookies = parseCookies(ctx && ctx.req && ctx.req.headers && ctx.req.headers.cookie);
  const cookieToken = cookies[CUSTOMER_COOKIE_NAME] || '';
  if (!bearerToken && !cookieToken) return null;
  const headerPayload = bearerToken ? verifyCustomerToken(bearerToken) : null;
  const cookiePayload = cookieToken ? verifyCustomerToken(cookieToken) : null;
  const payload = headerPayload || cookiePayload;
  if (!payload) return null;

  if (currentStore && typeof currentStore.findUserById === 'function') {
    let user = await currentStore.findUserById(payload.sub);
    if (!user && payload.email && typeof currentStore.findUserByEmail === 'function') {
      user = await currentStore.findUserByEmail(payload.email);
    }
    if (!user) return null;
    const statusLower = String(user.status || 'Active').toLowerCase();
    if (statusLower === 'suspended' || statusLower === 'archived') return null;
    if (payload.sv !== undefined && Number(payload.sv) !== Number(user.sessionVersion || 1)) return null;
    return user;
  }

  const memUser = users.find((u) => u.id === payload.sub);
  if (memUser) {
    const statusLower = String(memUser.status || 'Active').toLowerCase();
    if (statusLower === 'suspended' || statusLower === 'archived') return null;
    if (payload.sv !== undefined && Number(payload.sv) !== Number(memUser.sessionVersion || 1)) return null;
    return memUser;
  }
  const safeId = String(payload.sub || '').length <= 36 ? payload.sub : `usr-${crypto.createHash('sha256').update(String(payload.sub)).digest('hex').slice(0, 24)}`;
  return { id: safeId, email: payload.email, name: payload.name, role: 'customer', sessionVersion: Number(payload.sv || 1) };
}

function getMemBooking(id) {
  const clean = String(id || '').trim().toUpperCase();
  return portalBookings.find((b) => String(b.id || '').toUpperCase() === clean || String(b.booking_ref || '').toUpperCase() === clean) || null;
}

const CARS = DEFAULT_CARS;

const POPULAR_ROUTES = [
  { id: 'r1', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir', departure_time: '07:30 AM', image: '/assets/images/buses/sleeper-bus.webp' },
  { id: 'r2', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir', departure_time: '04:30 PM', image: '/assets/images/buses/sleeper-bus.webp' },
  { id: 'r3', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '07:30 AM', image: '/assets/images/buses/business-bus.webp' },
  { id: 'r4', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '04:30 PM', image: '/assets/images/buses/business-bus.webp' },
  { id: 'r5', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir', departure_time: '07:30 AM', image: '/assets/images/buses/sleeper-bus.webp' },
  { id: 'r6', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '04:30 PM', image: '/assets/images/buses/business-bus.webp' },
];

const BUS_FACILITIES = [
  { id: 'tv', name: 'LED TV', nameUr: 'ایل ای ڈی ٹی وی', icon: 'tv', desc: 'In-coach entertainment screen' },
  { id: 'ac', name: 'Air Conditioning (AC)', nameUr: 'ایئر کنڈیشننگ (AC)', icon: 'snowflake', desc: 'Chilled climate control' },
  { id: 'charging', name: 'Mobile Charging Ports', nameUr: 'موبائل چارجنگ پورٹس', icon: 'bolt', desc: 'USB & power sockets at every seat/berth' },
  { id: 'meal', name: 'Meal Service', nameUr: 'کھانے کی سروس', icon: 'utensils', desc: 'Complimentary highway meal & fresh tea' },
  { id: 'luggage', name: 'Luggage Facility', nameUr: 'سامان کی سہولت', icon: 'suitcase', desc: 'Secure boot compartment up to 20kg free' },
];

const SCHEDULES = DEFAULT_SCHEDULES.map((s) => ({ ...s, facilities: BUS_FACILITIES }));

// Seed default demo user for standalone unit tests when no store is attached
const demoSalt = crypto.randomBytes(16).toString('hex');
const demoHash = `${demoSalt}:${crypto.scryptSync('Pakistan@123', demoSalt, 64).toString('hex')}`;
const demoUser = {
  id: 'usr-demo-1',
  name: 'Ahmed Khan',
  email: 'ahmed@easetraveling.pk',
  passwordHash: demoHash,
  phone: '0300-0000123',
  cnic: '12345-1234567-1',
  currentAddress: 'Gulshan-e-Iqbal, Karachi',
  createdAt: new Date().toISOString(),
};
users.push(demoUser);

const getStoreCache = () => cacheFor(currentStore);

function getCachedCompanies() {
  if (!currentStore || typeof currentStore.listCompanies !== 'function') return Promise.resolve(DEFAULT_COMPANIES);
  return getStoreCache().remember('portal:companies', () => currentStore.listCompanies());
}

function getCachedBuses() {
  if (!currentStore || typeof currentStore.listBuses !== 'function') return Promise.resolve(DEFAULT_BUSES);
  return getStoreCache().remember('portal:buses', () => currentStore.listBuses());
}

function getCachedSchedules() {
  if (!currentStore || typeof currentStore.listSchedules !== 'function') return Promise.resolve(SCHEDULES);
  return getStoreCache().remember('portal:schedules', () => currentStore.listSchedules());
}

function getCachedRoutes() {
  if (!currentStore || typeof currentStore.listRoutes !== 'function') return Promise.resolve(DEFAULT_ROUTES);
  return getStoreCache().remember('portal:routes', () => currentStore.listRoutes());
}

function getCachedBusTypes() {
  if (!currentStore || typeof currentStore.listBusTypes !== 'function') return Promise.resolve(DEFAULT_BUS_TYPES);
  return getStoreCache().remember('portal:bus-types', () => currentStore.listBusTypes());
}

function getCachedCars() {
  if (!currentStore || typeof currentStore.listCars !== 'function') return Promise.resolve(CARS);
  return getStoreCache().remember('portal:cars', () => currentStore.listCars());
}

function getCachedLayoutSummaries() {
  if (!currentStore) return Promise.resolve(DEFAULT_SEAT_LAYOUTS);
  if (typeof currentStore.listSeatLayoutSummaries === 'function') {
    return getStoreCache().remember('portal:layout-summaries', () => currentStore.listSeatLayoutSummaries());
  }
  if (typeof currentStore.listSeatLayouts === 'function') {
    return getStoreCache().remember('portal:layouts', () => currentStore.listSeatLayouts());
  }
  return Promise.resolve(DEFAULT_SEAT_LAYOUTS);
}

async function getLiveCatalog() {
  const [companies, buses, schedules, routes, layouts, busTypes, cars] = await Promise.all([
    getCachedCompanies(),
    getCachedBuses(),
    getCachedSchedules(),
    getCachedRoutes(),
    !currentStore || typeof currentStore.listSeatLayouts !== 'function'
      ? Promise.resolve(DEFAULT_SEAT_LAYOUTS)
      : getStoreCache().remember('portal:layouts', () => currentStore.listSeatLayouts()),
    getCachedBusTypes(),
    getCachedCars(),
  ]);
  return { companies, buses, schedules, routes, layouts, busTypes, cars };
}

function matchCompanyForRecord(rec, companies) {
  if (!rec) return null;
  if (rec.companyId) {
    const byId = companies.find((c) => c.id === rec.companyId);
    if (byId) return byId;
  }
  const op = String(rec.operator || rec.operatorName || '').trim().toLowerCase();
  if (!op) return null;
  return companies.find((c) => c.name.toLowerCase() === op || op.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(op)) || null;
}

function scheduleMatchesCities(s, from, to, routeObj) {
  const f = from ? String(from).trim().toLowerCase() : '';
  const t = to ? String(to).trim().toLowerCase() : '';
  const stops = routeObj && Array.isArray(routeObj.stops) ? routeObj.stops.map((st) => String(st.cityName || '').toLowerCase()) : [];

  if (f) {
    const fromMatch = String(s.from_city || '').toLowerCase() === f
      || (s.via && String(s.via).toLowerCase().includes(f))
      || (stops.length > 1 && stops.slice(0, -1).includes(f));
    if (!fromMatch) return false;
  }
  if (t) {
    const toMatch = String(s.to_city || '').toLowerCase() === t
      || (s.via && String(s.via).toLowerCase().includes(t))
      || (stops.length > 1 && stops.slice(1).includes(t));
    if (!toMatch) return false;
  }
  if (f && t && stops.length > 1) {
    const fi = stops.indexOf(f);
    const ti = stops.indexOf(t);
    if (fi !== -1 && ti !== -1 && fi >= ti) return false;
  }
  return true;
}

async function resolveSeatLayoutForSchedule(schedule, bus = null) {
  const layoutId = (schedule && schedule.seatLayoutId) || (bus && bus.seatLayoutId) || null;
  if (currentStore) {
    if (layoutId && typeof currentStore.getSeatLayout === 'function') {
      const found = await currentStore.getSeatLayout(layoutId);
      if (found) return found;
    }
    if (bus && bus.id && typeof currentStore.getSeatLayoutByBusId === 'function') {
      const foundByBus = await currentStore.getSeatLayoutByBusId(bus.id);
      if (foundByBus) return foundByBus;
    }
  }
  return DEFAULT_SEAT_LAYOUTS.find((l) => l.id === layoutId || (bus && l.busId === bus.id)) || null;
}

function normalizeFacilities(list) {
  if (!Array.isArray(list) || !list.length) return BUS_FACILITIES;
  return list.map((item) => {
    if (typeof item === 'object' && item !== null) return item;
    const match = BUS_FACILITIES.find((f) => f.name.toLowerCase().includes(String(item).toLowerCase()) || String(item).toLowerCase().includes(f.id));
    return match || { id: String(item).toLowerCase().replace(/\W+/g, '-'), name: String(item), nameUr: String(item), icon: 'check', desc: String(item) };
  });
}

function computeSeatFare(seat, schedule) {
  if (seat && seat.fareOverride != null && Number.isFinite(Number(seat.fareOverride))) {
    return Number(seat.fareOverride);
  }
  const catFares = schedule && schedule.categoryFares && typeof schedule.categoryFares === 'object' ? schedule.categoryFares : {};
  if (seat && seat.category && catFares[seat.category] != null && Number.isFinite(Number(catFares[seat.category]))) {
    return Number(catFares[seat.category]);
  }
  return Number((schedule && schedule.ticket_price) || 4000);
}

// Generates the seats layout dynamically from configured bus_seat_layouts or schedule fallback
async function buildSeatMap(schedule, currentUserId, travelDate, bus = null, explicitLayout = null) {
  const now = Date.now();
  const dateKey = travelDate || todayPk();
  const slotKey = `bus_${schedule.schedule_id}_${dateKey}`;

  const [layout, activeLocks, slotSeats] = await Promise.all([
    explicitLayout ? Promise.resolve(explicitLayout) : resolveSeatLayoutForSchedule(schedule, bus),
    currentStore && typeof currentStore.getSeatLocks === 'function'
      ? currentStore.getSeatLocks(schedule.schedule_id)
      : Promise.resolve([]),
    currentStore && typeof currentStore.takenSeats === 'function'
      ? currentStore.takenSeats(slotKey)
      : Promise.resolve(null),
  ]);

  const bookedSeatSet = new Set();
  if (Array.isArray(slotSeats)) {
    slotSeats.forEach((s) => bookedSeatSet.add(String(s).trim().toUpperCase()));
  } else if (!currentStore) {
    for (const b of portalBookings) {
      if (b.type === 'bus' && b.status !== 'Cancelled' && b.status !== 'Rejected' && b.scheduleId === schedule.schedule_id && (b.date === dateKey || b.travel_date === dateKey) && Array.isArray(b.seats)) {
        b.seats.forEach((s) => bookedSeatSet.add(String(s).trim().toUpperCase()));
      }
    }
  }

  const resolveLockStatus = (seatId, baseStatus) => {
    if (baseStatus && ['Unavailable', 'Maintenance', 'Reserved', 'Booked'].includes(baseStatus)) {
      return baseStatus;
    }
    if (bookedSeatSet.has(String(seatId).toUpperCase())) {
      return 'Booked';
    }
    const lockKey = `${schedule.schedule_id}|${seatId}`;
    const lock = currentStore
      ? activeLocks.find((l) => String(l.seatId).toUpperCase() === String(seatId).toUpperCase() || l.lockKey === lockKey)
      : seatLocks.get(lockKey);
    if (lock) {
      if (lock.expiresAt > now) {
        return currentUserId && String(lock.userId) === String(currentUserId) ? 'Mine' : 'Held';
      }
      if (!currentStore) seatLocks.delete(lockKey);
    }
    return baseStatus === 'Temporarily Locked' ? 'Held' : (baseStatus || 'Available');
  };

  if (layout && Array.isArray(layout.seats) && layout.seats.length > 0) {
    const seats = layout.seats.map((s) => {
      const seatId = String(s.seatNumber).trim().toUpperCase();
      const seatStatus = resolveLockStatus(seatId, s.status);
      const unitFare = computeSeatFare(s, schedule);
      const berthLabel = s.deck === 'upper' ? 'Upper Berth' : (s.deck === 'lower' ? 'Lower Berth' : (s.positionType === 'window' ? 'Window' : (s.positionType === 'aisle' ? 'Aisle' : 'Middle')));
      return {
        id: s.id,
        seat_id: seatId,
        seat_number: seatId,
        seat_type: berthLabel,
        category: s.category || 'Standard',
        position_type: s.positionType || 'window',
        row_no: Number(s.rowNo) || 1,
        col_no: Number(s.colNo) || 1,
        deck: s.deck || 'main',
        fare_override: s.fareOverride != null ? Number(s.fareOverride) : null,
        unit_fare: unitFare,
        lock_reason: s.lockReason || null,
        seat_status: seatStatus,
      };
    });

    return {
      layout_id: layout.id,
      layout_name: layout.name,
      arrangement: layout.arrangement || schedule.seat_layout || '2x2',
      rows_count: Number(layout.rowsCount) || 8,
      cols_count: Number(layout.colsCount) || 4,
      aisle_after_cols: Array.isArray(layout.aisleAfterCols) ? layout.aisleAfterCols : [2],
      driver_position: layout.driverPosition || 'left',
      door_position: layout.doorPosition || 'left',
      has_upper_deck: Boolean(layout.hasUpperDeck),
      front_label: (layout.config && layout.config.frontLabel) || "Driver's Cabin",
      category_fares: schedule.categoryFares || {},
      bus_category: schedule.category,
      seat_layout: layout.arrangement || schedule.seat_layout,
      total_seats: seats.length,
      ticket_price: schedule.ticket_price,
      seats,
    };
  }

  // Fallback legacy dynamic grid when no custom layout is linked
  const isSleeper = /sleeper/i.test(String(schedule.category || ''));
  const is2x1 = schedule.seat_layout === '2x1';
  const rowsCount = isSleeper ? 6 : 8;
  const cols = is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
  const seats = buildSeatsFromLayout({
    id: `fallback-${schedule.schedule_id}`,
    busType: schedule.category || 'Business Class',
    arrangement: schedule.seat_layout || '2x2',
    rowsCount,
    colsCount: cols.length,
    aisleAfterCols: [2],
    hasUpperDeck: isSleeper,
  }).map((s) => ({
    seat_id: s.seatNumber,
    seat_number: s.seatNumber,
    seat_type: s.deck === 'upper' ? 'Upper Berth' : (s.deck === 'lower' ? 'Lower Berth' : (s.positionType === 'window' ? 'Window' : 'Aisle')),
    category: s.category,
    position_type: s.positionType,
    row_no: s.rowNo,
    col_no: s.colNo,
    deck: s.deck,
    fare_override: null,
    unit_fare: Number(schedule.ticket_price) || 4000,
    seat_status: resolveLockStatus(s.seatNumber, 'Available'),
  }));

  return {
    layout_id: null,
    layout_name: `${schedule.bus_name || schedule.operator} Layout`,
    arrangement: schedule.seat_layout || '2x2',
    rows_count: rowsCount,
    cols_count: cols.length,
    aisle_after_cols: [2],
    driver_position: 'left',
    door_position: 'left',
    has_upper_deck: isSleeper,
    front_label: "Driver's Cabin",
    category_fares: schedule.categoryFares || {},
    bus_category: schedule.category,
    seat_layout: schedule.seat_layout,
    total_seats: seats.length,
    ticket_price: schedule.ticket_price,
    seats,
  };
}

const controller = {
  setStore(storeInstance) {
    invalidateCacheFor(currentStore);
    invalidateCacheFor(storeInstance);
    currentStore = storeInstance;
    seatLocks.clear();
  },

  // GET /api/realtime/config (public anon config only; never returns DB credentials or service role keys)
  realtimeConfig: () => ({
    enabled: Boolean(config.supabase && config.supabase.url && config.supabase.anonKey),
    supabaseUrl: (config.supabase && config.supabase.url) || '',
    supabaseAnonKey: (config.supabase && config.supabase.anonKey) || '',
  }),

  // GET /api/bus-types
  async busTypes() {
    const busTypes = await getCachedBusTypes();
    return busTypes.filter((bt) => (bt.status || 'Active') === 'Active');
  },

  // GET /api/companies?from=&to=&date=&type=
  async companies(ctx) {
    const { from, to, date, type } = (ctx && ctx.query) || {};
    const needRouteStops = Boolean(from || to);
    const [companies, buses, schedules, routes] = await Promise.all([
      getCachedCompanies(),
      getCachedBuses(),
      getCachedSchedules(),
      needRouteStops ? getCachedRoutes() : Promise.resolve([]),
    ]);
    const routeById = new Map(routes.map((r) => [r.id, r]));

    const activeCompanies = companies.filter((c) => (c.status || 'Active') === 'Active');
    const results = [];

    for (const comp of activeCompanies) {
      if (type && type !== 'all' && String(comp.type || '').toLowerCase() !== String(type).toLowerCase()) continue;

      const compBuses = buses.filter(
        (b) => (b.status || 'Active') === 'Active'
          && (b.maintenanceStatus || 'Operational') !== 'Maintenance'
          && (b.companyId === comp.id || String(b.operator || '').toLowerCase() === comp.name.toLowerCase()),
      );

      let compSchedules = schedules.filter((s) => {
        if ((s.status || 'Active') !== 'Active') return false;
        const belongs = s.companyId === comp.id || String(s.operator || '').toLowerCase() === comp.name.toLowerCase();
        if (!belongs) return false;
        if (s.busId) {
          const bus = buses.find((b) => b.id === s.busId);
          if (bus && ((bus.status || 'Active') !== 'Active' || bus.maintenanceStatus === 'Maintenance')) return false;
        }
        return true;
      });

      if (from || to) {
        compSchedules = compSchedules.filter((s) => scheduleMatchesCities(s, from, to, s.routeId ? routeById.get(s.routeId) : null));
      }
      if (date) {
        compSchedules = compSchedules.filter((s) => !s.scheduleDate || s.scheduleDate === 'daily' || s.scheduleDate === date);
      }

      if ((from || to) && compSchedules.length === 0) continue;

      const fares = compSchedules.map((s) => Number(s.ticket_price)).filter((n) => Number.isFinite(n) && n > 0);
      const busTypesSet = [...new Set(compBuses.map((b) => b.type).filter(Boolean))];
      const facilitiesSet = new Map();
      for (const b of compBuses) {
        for (const fac of normalizeFacilities(b.facilities)) {
          if (!facilitiesSet.has(fac.name)) facilitiesSet.set(fac.name, fac);
        }
      }

      results.push({
        id: comp.id,
        name: comp.name,
        type: comp.type || 'Bus Service',
        phone: comp.phone || '',
        email: comp.email || '',
        cityHeadquarters: comp.cityHeadquarters || '',
        address: comp.address || '',
        logoUrl: comp.logoUrl || '',
        description: comp.description || '',
        busesCount: compBuses.length,
        schedulesCount: compSchedules.length,
        startingFare: fares.length ? Math.min(...fares) : null,
        busTypes: busTypesSet,
        facilities: facilitiesSet.size ? [...facilitiesSet.values()] : BUS_FACILITIES,
      });
    }

    return results;
  },

  // GET /api/routes/popular
  async popularRoutes() {
    const [companies, routes, schedules] = await Promise.all([
      getCachedCompanies(),
      getCachedRoutes(),
      getCachedSchedules(),
    ]);
    const activeCompanyIds = new Set(companies.filter((c) => (c.status || 'Active') === 'Active').map((c) => c.id));
    const cards = [];
    for (const s of schedules) {
      if ((s.status || 'Active') !== 'Active') continue;
      if (s.companyId && !activeCompanyIds.has(s.companyId)) continue;
      const route = s.routeId ? routes.find((r) => r.id === s.routeId) : routes.find(
        (r) => String(r.fromCity || '').toLowerCase() === String(s.from_city || '').toLowerCase()
          && String(r.toCity || '').toLowerCase() === String(s.to_city || '').toLowerCase(),
      );
      cards.push({
        id: s.schedule_id,
        schedule_id: s.schedule_id,
        companyId: s.companyId || null,
        from: s.from_city,
        to: s.to_city,
        via: s.via || (route && route.via) || 'Direct',
        category: s.category,
        bus_type: s.bus_type || s.category,
        layout: s.seat_layout,
        price: s.ticket_price,
        operator: s.operator,
        departure_time: s.departure_time,
        stops: (route && route.stops) || [],
        distanceKm: (route && route.distanceKm) || null,
        estimatedDuration: (route && route.estimatedDuration) || '',
        image: /sleeper/i.test(String(s.category)) ? '/assets/images/buses/sleeper-bus.webp' : '/assets/images/buses/business-bus.webp',
      });
    }
    return cards.length ? cards : POPULAR_ROUTES;
  },

  // GET /api/trips/search?from=&to=&date=&category=&layout=&companyId=&operator=&busId=
  async searchTrips(ctx) {
    const { from, to, date, category, layout, time, companyId, operator, busId } = ctx.query || {};
    const [companies, buses, schedules, routes, layouts] = await Promise.all([
      getCachedCompanies(),
      getCachedBuses(),
      getCachedSchedules(),
      getCachedRoutes(),
      getCachedLayoutSummaries(),
    ]);
    const routeById = new Map(routes.map((r) => [r.id, r]));
    const busById = new Map(buses.map((b) => [b.id, b]));
    const layoutById = new Map(layouts.map((l) => [l.id, l]));
    const layoutByBusId = new Map(layouts.filter((l) => l.busId).map((l) => [l.busId, l]));

    const enriched = [];
    for (const s of schedules) {
      if ((s.status || 'Active') !== 'Active') continue;
      const comp = matchCompanyForRecord(s, companies);
      if (comp && (comp.status || 'Active') !== 'Active') continue;

      const bus = s.busId ? busById.get(s.busId) : null;
      if (bus && ((bus.status || 'Active') !== 'Active' || bus.maintenanceStatus === 'Maintenance')) continue;

      const route = s.routeId ? routeById.get(s.routeId) : routes.find(
        (r) => String(r.fromCity || '').toLowerCase() === String(s.from_city || '').toLowerCase()
          && String(r.toCity || '').toLowerCase() === String(s.to_city || '').toLowerCase(),
      );

      if (!scheduleMatchesCities(s, from, to, route)) continue;
      if (date && s.scheduleDate && s.scheduleDate !== 'daily' && s.scheduleDate !== date) continue;

      if (companyId) {
        const compMatch = (s.companyId && s.companyId === companyId) || (comp && comp.id === companyId);
        if (!compMatch) continue;
      }
      if (operator && operator !== 'Any') {
        const opLower = String(operator).trim().toLowerCase();
        const opName = String((comp && comp.name) || s.operator || '').toLowerCase();
        if (!opName.includes(opLower) && !opLower.includes(opName)) continue;
      }
      if (busId && s.busId !== busId) continue;

      if (category && category !== 'Any') {
        const c = category.toLowerCase();
        if (String(s.category || '').toLowerCase() !== c && !String(s.bus_type || '').toLowerCase().includes(c)) continue;
      }
      if (layout && layout !== 'Any') {
        if (String(s.seat_layout || '').toLowerCase() !== layout.toLowerCase()) continue;
      }
      if (time && time !== 'Any') {
        if (!String(s.departure_time || '').toLowerCase().includes(time.toLowerCase())) continue;
      }

      const seatLayout = (s.seatLayoutId && layoutById.get(s.seatLayoutId))
        || (bus && bus.seatLayoutId && layoutById.get(bus.seatLayoutId))
        || (bus && layoutByBusId.get(bus.id))
        || null;

      let seatsAvailable = Number(s.seats_available) || 32;
      if (seatLayout) {
        if (typeof seatLayout.availableSeats === 'number' && seatLayout.totalSeats > 0) {
          seatsAvailable = seatLayout.availableSeats;
        } else if (Array.isArray(seatLayout.seats) && seatLayout.seats.length) {
          seatsAvailable = seatLayout.seats.filter((st) => st.status === 'Available').length;
        }
      }

      enriched.push({
        ...s,
        company_id: (comp && comp.id) || s.companyId || null,
        company_name: (comp && comp.name) || s.operator,
        company_logo: (comp && comp.logoUrl) || (bus && bus.image) || '',
        company_description: (comp && comp.description) || '',
        bus_id: (bus && bus.id) || s.busId || null,
        bus_model: (bus && bus.model) || '',
        registration_number: (bus && bus.registrationNumber) || '',
        bus_image: (bus && bus.image) || (comp && comp.logoUrl) || '',
        seat_layout_id: (seatLayout && seatLayout.id) || s.seatLayoutId || null,
        seats_available: seatsAvailable,
        facilities: normalizeFacilities((bus && bus.facilities) || s.facilities),
        stops: (route && route.stops) || [],
        distance_km: (route && route.distanceKm) || null,
        estimated_duration: (route && route.estimatedDuration) || '',
      });
    }

    return enriched;
  },

  // GET /api/trips/upcoming
  async upcomingTrips(ctx) {
    return controller.searchTrips(ctx || { query: {} });
  },

  // GET /api/cars and GET /api/cars?start=&end=&includeBooked=1&route=&date=
  async cars(ctx) {
    const { start, end, includeBooked, route, date } = (ctx && ctx.query) || {};
    const cars = await getCachedCars();
    const activeCars = cars.filter((car) => car.available !== false && (car.status || 'Active') === 'Active');

    if (includeBooked === '1' || includeBooked === 'true') {
      const travelDate = date || start || todayPk();
      const selectedRoute = String(route || 'Khuzdar').toLowerCase();
      const isSukkur = selectedRoute.includes('sukkur');
      const routeSuffix = isSukkur ? 'sukkur' : 'khuzdar';

      if (currentStore && typeof currentStore.takenSeats === 'function') {
        const seatLists = await Promise.all(
          activeCars.map((car) => currentStore.takenSeats(`car_${car.car_id}_${routeSuffix}_${travelDate}`).catch(() => [])),
        );
        return activeCars.map((car, idx) => ({
          ...car,
          rental_start: start || null,
          rental_end: end || null,
          bookedSeats: [...new Set((seatLists[idx] || []).map(Number).filter(Boolean))].sort((a, b) => a - b),
        }));
      }

      return activeCars.map((car) => {
        const bookedSeats = [];
        for (const b of portalBookings) {
          const bRoute = String(b.route || b.to || '').toLowerCase();
          const routeMatches = isSukkur ? bRoute.includes('sukkur') : !bRoute.includes('sukkur');
          if (b.type === 'car' && b.status !== 'Cancelled' && b.status !== 'Rejected' && routeMatches && b.travel_date === travelDate && (b.carId === car.car_id || (b.classLabel && b.classLabel.includes(car.model)))) {
            if (Array.isArray(b.seats)) {
              b.seats.forEach((s) => {
                const n = Number(s);
                if (n && !bookedSeats.includes(n)) bookedSeats.push(n);
              });
            }
          }
        }
        return {
          ...car,
          rental_start: start || null,
          rental_end: end || null,
          bookedSeats: bookedSeats.sort((a, b) => a - b),
        };
      });
    }

    return activeCars.map((car) => ({
      ...car,
      rental_start: start || null,
      rental_end: end || null,
    }));
  },

  // GET /api/trips/:scheduleId/seats
  async tripSeats(ctx) {
    const scheduleId = ctx.params.scheduleId;
    const travelDate = ctx.query && ctx.query.date ? ctx.query.date : todayPk();

    let schedule = null;
    if (currentStore && typeof currentStore.getSchedule === 'function') {
      schedule = await currentStore.getSchedule(scheduleId);
    }
    if (!schedule) {
      const schedules = await getCachedSchedules();
      schedule = schedules.find((s) => s.schedule_id === scheduleId) || null;
    }
    if (!schedule) {
      schedule = {
        schedule_id: scheduleId,
        operator: 'Al Munir',
        bus_name: 'Al Munir Royal Sleeper',
        category: 'Sleeper',
        seat_layout: '2x1',
        bus_type: 'Sleeper Bus',
        from_city: 'Quetta',
        to_city: 'Karachi',
        via: 'Khuzdar',
        departure_time: '07:30 AM',
        arrival_time: '06:30 PM',
        ticket_price: 4500,
      };
    }

    const [bus, companies] = await Promise.all([
      schedule.busId && currentStore && typeof currentStore.getBus === 'function'
        ? currentStore.getBus(schedule.busId)
        : (schedule.busId ? getCachedBuses().then((list) => list.find((b) => b.id === schedule.busId) || null) : Promise.resolve(null)),
      getCachedCompanies(),
    ]);
    const comp = matchCompanyForRecord(schedule, companies);
    const explicitLayout = await resolveSeatLayoutForSchedule(schedule, bus);

    const authUser = await resolveAuthUser(ctx);
    const map = await buildSeatMap(schedule, authUser ? authUser.id : null, travelDate, bus, explicitLayout);
    return {
      ...map,
      company_id: (comp && comp.id) || schedule.companyId || null,
      company_logo: (comp && comp.logoUrl) || '',
      operator: (comp && comp.name) || schedule.operator,
      bus_id: (bus && bus.id) || schedule.busId || null,
      bus_name: schedule.bus_name,
      bus_type: schedule.bus_type,
      bus_model: (bus && bus.model) || '',
      registration_number: (bus && bus.registrationNumber) || '',
      facilities: normalizeFacilities((bus && bus.facilities) || schedule.facilities),
      from_city: schedule.from_city,
      to_city: schedule.to_city,
      via: schedule.via || 'Khuzdar',
      departure_time: schedule.departure_time,
      arrival_time: schedule.arrival_time,
      travel_date: travelDate,
    };
  },

  // POST /api/trips/:scheduleId/seats/:seatId/lock
  async lockSeat(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Please sign in to select seats');
    }
    const { scheduleId, seatId } = ctx.params;
    const cleanSeatId = String(seatId || '').trim().toUpperCase();
    const lockKey = `${scheduleId}|${cleanSeatId}`;
    const now = Date.now();
    const travelDateRaw = (ctx.query && ctx.query.date) || (ctx.body && ctx.body.date) || '';
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(travelDateRaw).trim()) ? String(travelDateRaw).trim() : todayPk();
    const slotKey = `bus_${scheduleId}_${dateKey}`;

    if (currentStore && typeof currentStore.getSchedule === 'function') {
      const sch = await currentStore.getSchedule(scheduleId);
      if (sch) {
        const bus = sch.busId && currentStore.getBus ? await currentStore.getBus(sch.busId) : null;
        const layout = await resolveSeatLayoutForSchedule(sch, bus);
        if (layout && Array.isArray(layout.seats)) {
          const seatObj = layout.seats.find((s) => String(s.seatNumber).toUpperCase() === cleanSeatId);
          if (seatObj && ['Unavailable', 'Maintenance', 'Reserved', 'Booked'].includes(seatObj.status)) {
            throw conflict(`Seat ${cleanSeatId} is marked as ${seatObj.status} and cannot be selected.`);
          }
        }
      }
    }

    const expiresAt = now + 10 * 60 * 1000; // 10 minutes
    if (currentStore) {
      if (typeof currentStore.takenSeats === 'function') {
        const booked = (await currentStore.takenSeats(slotKey)).map((s) => String(s).trim().toUpperCase());
        if (booked.includes(cleanSeatId)) {
          throw conflict('This seat has already been booked for this departure.');
        }
      }
      if (typeof currentStore.getSeatLocks === 'function') {
        const storeLocks = await currentStore.getSeatLocks(scheduleId);
        const clash = storeLocks.find(
          (l) => String(l.seatId).toUpperCase() === cleanSeatId && l.expiresAt > now && String(l.userId) !== String(authUser.id),
        );
        if (clash) {
          throw conflict('This seat is currently held by another passenger. Please choose another seat.');
        }
      }
      if (typeof currentStore.lockSeat === 'function') {
        const ok = await currentStore.lockSeat({
          lockKey,
          scheduleId,
          seatId: cleanSeatId,
          userId: authUser.id,
          expiresAt,
          slotKey,
        });
        if (!ok) {
          throw conflict('This seat is currently held by another passenger. Please choose another seat.');
        }
      }
    } else {
      const existing = seatLocks.get(lockKey);
      if (existing && existing.expiresAt > now && String(existing.userId) !== String(authUser.id)) {
        throw conflict('This seat is currently held by another passenger. Please choose another seat.');
      }
      seatLocks.set(lockKey, { userId: authUser.id, expiresAt });
    }

    return {
      success: true,
      seatId: cleanSeatId,
      lockedUntil: expiresAt,
      message: 'Seat locked for 10 minutes',
    };
  },

  // DELETE /api/trips/:scheduleId/seats/:seatId/lock
  async unlockSeat(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Authentication required');
    }
    const { scheduleId, seatId } = ctx.params;
    const cleanSeatId = String(seatId || '').trim().toUpperCase();
    const lockKey = `${scheduleId}|${cleanSeatId}`;

    if (currentStore && typeof currentStore.unlockSeat === 'function') {
      await currentStore.unlockSeat(lockKey, authUser.id);
    } else {
      const existing = seatLocks.get(lockKey);
      if (existing && existing.userId === authUser.id) {
        seatLocks.delete(lockKey);
      }
    }

    return { success: true, seatId: cleanSeatId, message: 'Seat lock released' };
  },

  // POST /api/bookings/bus
  async bookBus(ctx) {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const { passengers, paymentMethod, transactionId, travelDate } = body;
    const scheduleId = String(body.scheduleId || '').trim();
    if (!scheduleId) throw badRequest('scheduleId is required');

    let schedule = null;
    if (currentStore && typeof currentStore.getSchedule === 'function') {
      schedule = await currentStore.getSchedule(scheduleId);
    }
    if (!schedule) {
      schedule = SCHEDULES.find((s) => s.schedule_id === scheduleId) || null;
    }
    if (!schedule && /^sch-\d{4}$/i.test(scheduleId)) {
      schedule = { ...SCHEDULES[0], schedule_id: scheduleId };
    }
    if (!schedule) {
      throw notFound('Selected bus schedule was not found');
    }

    let company = null;
    let bus = null;
    if (currentStore) {
      if (schedule.companyId && typeof currentStore.getCompany === 'function') {
        company = await currentStore.getCompany(schedule.companyId);
      }
      if (schedule.busId && typeof currentStore.getBus === 'function') {
        bus = await currentStore.getBus(schedule.busId);
      }
    }
    if (company && (company.status || 'Active') !== 'Active') {
      throw badRequest(`${company.name} is currently inactive for new bookings.`);
    }
    if (bus && ((bus.status || 'Active') !== 'Active' || bus.maintenanceStatus === 'Maintenance')) {
      throw badRequest(`This bus is currently ${bus.maintenanceStatus === 'Maintenance' ? 'under maintenance' : 'inactive'} and cannot accept bookings.`);
    }

    const seatLayout = await resolveSeatLayoutForSchedule(schedule, bus);

    // Build valid seat map from configured layout or schedule fallback
    const validSeatMap = new Map();
    if (seatLayout && Array.isArray(seatLayout.seats) && seatLayout.seats.length > 0) {
      for (const s of seatLayout.seats) {
        validSeatMap.set(String(s.seatNumber).trim().toUpperCase(), s);
      }
    } else {
      const isSleeper = /sleeper/i.test(String(schedule.category || ''));
      const is2x1 = schedule.seat_layout === '2x1';
      const rowsCount = isSleeper ? 6 : 8;
      const cols = is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
      for (let r = 1; r <= rowsCount; r++) {
        for (const col of cols) {
          if (isSleeper) {
            validSeatMap.set(`${r}${col}-L`, { seatNumber: `${r}${col}-L`, category: 'Sleeper Lower', deck: 'lower', status: 'Available' });
            validSeatMap.set(`${r}${col}-U`, { seatNumber: `${r}${col}-U`, category: 'Sleeper Upper', deck: 'upper', status: 'Available' });
          } else {
            validSeatMap.set(`${r}${col}`, { seatNumber: `${r}${col}`, category: 'Standard', deck: 'main', status: 'Available' });
          }
        }
      }
    }

    let dateStr;
    if (travelDate === undefined || travelDate === null || String(travelDate).trim() === '') {
      dateStr = todayPk();
    } else {
      dateStr = String(travelDate).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw badRequest('Invalid travelDate format. Expected YYYY-MM-DD.');
      }
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
        throw badRequest('Invalid calendar date for travelDate.');
      }
      if (isPast(dateStr)) {
        throw badRequest('Travel date cannot be in the past.');
      }
    }

    if (!Array.isArray(passengers) || passengers.length === 0) {
      throw badRequest('Please provide at least one passenger');
    }
    if (passengers.length > 6) {
      throw badRequest('Maximum 6 seats allowed per booking');
    }

    const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
    const seenSeats = new Set();
    const normalizedPassengers = [];
    const blockedSeats = [];

    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      if (!p || typeof p !== 'object') {
        throw badRequest(`Passenger ${i + 1} details are missing or invalid`);
      }
      const name = String(p.name || '').trim();
      if (name.length < 2 || name.length > 80) {
        throw badRequest(`Passenger ${i + 1} name must be between 2 and 80 characters`);
      }
      const cnic = String(p.cnic || '').trim();
      if (!cnicRegex.test(cnic)) {
        throw badRequest(`Passenger ${i + 1} CNIC is invalid. Required format: 12345-1234567-1`);
      }
      const rawSeat = p.seatId || p.seat_id || p.seat || (Array.isArray(body.seats) ? body.seats[i] : '');
      const seatId = String(rawSeat || '').trim().toUpperCase();
      if (!seatId) {
        throw badRequest(`Passenger ${i + 1} seatId is required`);
      }
      const seatObj = validSeatMap.get(seatId);
      if (!seatObj) {
        throw badRequest(`Seat "${seatId}" is invalid for this bus (${schedule.category} ${schedule.seat_layout})`);
      }
      if (['Unavailable', 'Maintenance', 'Reserved', 'Booked'].includes(seatObj.status)) {
        blockedSeats.push(seatId);
      }
      if (seenSeats.has(seatId)) {
        throw badRequest(`Duplicate seat "${seatId}" selected in the same booking`);
      }
      seenSeats.add(seatId);
      normalizedPassengers.push({
        seatId,
        seatObj,
        name,
        cnic,
        phone: p.phone ? String(p.phone).trim() : '',
        email: p.email ? String(p.email).trim() : '',
      });
    }

    if (blockedSeats.length) {
      throw conflict('One or more selected seats are currently blocked or unavailable', { unavailable: blockedSeats });
    }

    const authUser = await resolveAuthUser(ctx);
    const leadPhone = String((normalizedPassengers[0] && normalizedPassengers[0].phone) || (authUser && authUser.phone) || '').trim();
    if (leadPhone && !isValidPkPhone(leadPhone)) {
      throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567)');
    }
    const finalLeadPhone = leadPhone || '0300-1234567';

    const rawPay = String(paymentMethod == null ? 'EasyPaisa' : paymentMethod).trim();
    const payLower = rawPay.toLowerCase();
    let chosenPayment;
    if (!rawPay || payLower === 'easypaisa') {
      chosenPayment = 'EasyPaisa';
    } else if (payLower === 'bank alfalah' || payLower === 'bank' || payLower === 'bank transfer' || payLower === 'bank_transfer') {
      chosenPayment = 'Bank Alfalah';
    } else if (payLower === 'cash') {
      throw badRequest('Cash payment is not available for bus bookings. Please use EasyPaisa or Bank Alfalah.');
    } else {
      throw badRequest('Unsupported bus payment method. Accepted methods: EasyPaisa or Bank Alfalah.');
    }

    const cleanTxId = String(transactionId == null ? '' : transactionId).trim();
    if (!cleanTxId) {
      throw badRequest('Payment transaction reference ID is required for verification');
    }
    if (cleanTxId.length < 4 || cleanTxId.length > 80) {
      throw badRequest('Payment transaction reference ID must be between 4 and 80 characters');
    }
    if (!/^[A-Za-z0-9._\-\/ ]+$/.test(cleanTxId)) {
      throw badRequest('Payment transaction reference ID contains invalid characters');
    }

    const headerIdemp = ctx.req && ctx.req.headers ? ctx.req.headers['idempotency-key'] : null;
    const rawIdemp = headerIdemp || body.idempotencyKey || '';
    const cleanIdempKey = String(rawIdemp || '').trim() || null;
    if (cleanIdempKey && cleanIdempKey.length > 80) {
      throw badRequest('Idempotency-Key must be 80 characters or fewer');
    }

    const nowMs = Date.now();
    const requesterId = authUser ? String(authUser.id) : null;
    if (!currentStore) {
      const heldByOther = normalizedPassengers
        .map((p) => p.seatId)
        .filter((seatId) => {
          const lock = seatLocks.get(`${schedule.schedule_id}|${seatId}`);
          return lock && lock.expiresAt > nowMs && (!requesterId || String(lock.userId) !== requesterId);
        });
      if (heldByOther.length) {
        throw conflict('One or more selected seats are currently held by another passenger', { unavailable: heldByOther });
      }
    }

    const seatPrices = normalizedPassengers.map((p) => computeSeatFare(p.seatObj, schedule));
    const totalAmount = seatPrices.reduce((sum, n) => sum + n, 0);
    const nowIso = new Date().toISOString();
    const normalizedSeats = normalizedPassengers.map((p) => p.seatId);
    const slotKey = `bus_${schedule.schedule_id}_${dateStr}`;

    const bookingRecord = {
      type: 'bus',
      booking_type: 'bus',
      status: 'Pending Verification',
      booking_status: 'Pending Verification',
      paymentVerified: false,
      payment_verified: false,
      scheduleId: schedule.schedule_id,
      companyId: (company && company.id) || schedule.companyId || null,
      busId: (bus && bus.id) || schedule.busId || null,
      seatLayoutId: (seatLayout && seatLayout.id) || schedule.seatLayoutId || null,
      idempotencyKey: cleanIdempKey,
      operatorId: (company && company.id) || schedule.operator || 'Al Munir',
      operatorName: (company && company.name) || schedule.operator || 'Al Munir',
      from: schedule.from_city,
      from_city: schedule.from_city,
      to: schedule.to_city,
      to_city: schedule.to_city,
      via: schedule.via || 'Khuzdar',
      date: dateStr,
      travel_date: dateStr,
      time: schedule.departure_time,
      departure_time: schedule.departure_time,
      classLabel: `${schedule.bus_type || schedule.category} · ${(seatLayout && seatLayout.arrangement) || schedule.seat_layout}`,
      currentCity: schedule.from_city,
      current_city: schedule.from_city,
      pickup: null,
      seats: normalizedSeats,
      contactPhone: finalLeadPhone,
      phoneKey: phoneKey(finalLeadPhone),
      passengers: normalizedPassengers.map((p) => ({
        name: p.name,
        cnic: p.cnic,
        phone: p.phone || finalLeadPhone,
        email: p.email || (authUser ? authUser.email : 'guest@easytravel.pk'),
      })),
      paymentMethod: chosenPayment,
      payment_method: chosenPayment,
      transactionId: cleanTxId,
      transaction_id: cleanTxId,
      amount: { base: totalAmount, serviceFee: 0, total: totalAmount },
      base_amount: totalAmount,
      service_fee: 0,
      total_amount: totalAmount,
      userId: authUser ? authUser.id : null,
      user_id: authUser ? authUser.id : null,
      email: authUser ? authUser.email : (normalizedPassengers[0].email || 'guest@easytravel.pk'),
      user_email: authUser ? authUser.email : (normalizedPassengers[0].email || 'guest@easytravel.pk'),
      createdAt: nowIso,
      created_at: nowIso,
      ticket_status: 'Pending Verification',
      minutes_to_departure: 720,
      items: normalizedPassengers.map((p, idx) => ({
        passenger_name: p.name,
        cnic: p.cnic,
        seat_number: p.seatId,
        seat_category: p.seatObj.category || 'Standard',
        seat_type: p.seatId.includes('-U') ? 'Upper Berth' : (p.seatId.includes('-L') ? 'Lower Berth' : (p.seatObj.category || 'Seater')),
        source_city: schedule.from_city,
        destination_city: schedule.to_city,
        departure_time: schedule.departure_time,
        price: seatPrices[idx],
      })),
    };

    let savedBooking;
    try {
      if (currentStore && currentStore.createBooking) {
        savedBooking = await currentStore.createBooking({
          booking: bookingRecord,
          slotKey,
          scheduleId: schedule.schedule_id,
          requesterUserId: requesterId,
          idempotencyKey: cleanIdempKey,
        });
      } else {
        if (cleanIdempKey) {
          const hit = portalBookings.find((b) => b.idempotencyKey && b.idempotencyKey.toLowerCase() === cleanIdempKey.toLowerCase());
          if (hit) {
            savedBooking = { ...hit };
            Object.defineProperty(savedBooking, '_idempotentReplay', { value: true, enumerable: false, configurable: true });
          }
        }
        if (!savedBooking) {
          const taken = new Set();
          for (const b of portalBookings) {
            if (b.type === 'bus' && b.status !== 'Cancelled' && b.status !== 'Rejected' && b.date === dateStr && (b.scheduleId === schedule.schedule_id)) {
              (b.seats || []).forEach((s) => taken.add(String(s).toUpperCase()));
            }
          }
          const clash = normalizedSeats.filter((s) => taken.has(s));
          if (clash.length) {
            throw conflict('Some seats were just booked by someone else', { unavailable: clash });
          }
          let ref;
          do {
            ref = `ET-${crypto.randomInt(100000, 1000000)}`;
          } while (portalBookings.some((b) => b.id === ref));
          let tkt;
          do {
            tkt = `TKT-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;
          } while (portalBookings.some((b) => b.ticketNumber === tkt));
          savedBooking = { ...bookingRecord, id: ref, booking_ref: ref, ticketNumber: tkt, ticket_number: tkt };
          portalBookings.unshift(savedBooking);
        }
      }
    } catch (err) {
      logger.error('POST /api/bookings/bus failed', {
        scheduleId: schedule.schedule_id,
        travelDate: dateStr,
        seatCount: normalizedSeats.length,
        status: err && err.status ? err.status : 500,
        code: err && err.code ? err.code : null,
        constraint: err && err.constraint ? err.constraint : null,
        table: err && err.table ? err.table : null,
        column: err && err.column ? err.column : null,
      });
      if (err instanceof DuplicateKeyError) {
        throw conflict('Some seats were just booked or transaction ID is already used');
      }
      if (err instanceof HttpError || err instanceof DatabaseUnavailableError || err instanceof DatabaseSchemaError) {
        throw err;
      }
      throw new HttpError(500, 'Unable to save bus booking right now. Please try again shortly.');
    }

    if (!currentStore) {
      normalizedSeats.forEach((seatId) => {
        seatLocks.delete(`${schedule.schedule_id}|${seatId}`);
      });
    }

    const finalRef = savedBooking.id || savedBooking.booking_ref;
    const finalTicketNumber = savedBooking.ticketNumber || savedBooking.ticket_number || finalRef;
    const finalStatus = savedBooking.status || 'Pending Verification';
    const isVerified = finalStatus === 'Confirmed' || finalStatus === 'Completed' ? Boolean(savedBooking.paymentVerified) : false;

    return {
      status: savedBooking._idempotentReplay ? 200 : 201,
      body: {
        bookingRef: finalRef,
        ticketNumber: finalTicketNumber,
        totalAmount,
        status: finalStatus,
        booking_status: finalStatus,
        paymentVerified: isVerified,
        downloadable: canDownloadTicket(savedBooking),
        idempotentReplay: Boolean(savedBooking._idempotentReplay),
        seats: savedBooking.seats || normalizedSeats,
        operatorName: bookingRecord.operatorName,
        companyId: bookingRecord.companyId,
        departureTime: schedule.departure_time,
        travelDate: dateStr,
        sourceCity: schedule.from_city,
        destinationCity: schedule.to_city,
        paymentMethod: chosenPayment,
        transactionId: cleanTxId,
      },
    };
  },

  // GET /api/cars/booked-seats?carId=&route=&date=
  async carBookedSeats(ctx) {
    const { carId, route, date } = ctx.query || {};
    const { cars } = await getLiveCatalog();
    const car = cars.find((c) => c.car_id === carId || c.model === carId) || cars[0] || CARS[0];
    const travelDate = date || todayPk();
    const selectedRoute = (route || 'Khuzdar').toLowerCase();
    const isSukkur = selectedRoute.includes('sukkur');
    const slotKey = `car_${car.car_id}_${isSukkur ? 'sukkur' : 'khuzdar'}_${travelDate}`;

    let bookedSeats = [];
    if (currentStore && typeof currentStore.takenSeats === 'function') {
      bookedSeats = (await currentStore.takenSeats(slotKey)).map(Number);
    } else {
      for (const b of portalBookings) {
        const bRoute = String(b.route || b.to || '').toLowerCase();
        const routeMatches = isSukkur ? bRoute.includes('sukkur') : !bRoute.includes('sukkur');
        if (b.type === 'car' && b.status !== 'Cancelled' && b.status !== 'Rejected' && routeMatches && b.travel_date === travelDate && (b.carId === car.car_id || (b.classLabel && b.classLabel.includes(car.model)))) {
          if (Array.isArray(b.seats)) {
            b.seats.forEach((s) => {
              const num = Number(s);
              if (num && !bookedSeats.includes(num)) bookedSeats.push(num);
            });
          }
        }
      }
    }

    return {
      carId: car.car_id,
      carModel: car.model,
      route: isSukkur ? 'Quetta ⇄ Sukkur' : 'Quetta ⇄ Khuzdar',
      date: travelDate,
      totalSeats: 4,
      bookedSeats: bookedSeats.sort((a, b) => a - b),
    };
  },

  // POST /api/cars/book
  async bookCar(ctx) {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const {
      carId,
      carType,
      route,
      from,
      to,
      travelDate,
      startDate,
      seatType,
      seats: requestedSeats,
      isCompleteCar,
      passengers,
      passengerName,
      passengerCnic,
      passengerPhone,
      paymentMethod,
      transactionId,
    } = body;

    const { cars } = await getLiveCatalog();
    const car = cars.find((c) => c.car_id === carId || c.model === carId || c.model === carType) || cars[0] || CARS[0];
    if (!car || (car.status && car.status !== 'Active') || car.available === false) {
      throw badRequest('Selected vehicle is currently unavailable for booking');
    }
    const carModelName = car.model;

    const rawRoute = route || (to ? `${from || 'Quetta'} - ${to}` : 'Quetta - Khuzdar');
    const isSukkur = String(rawRoute).toLowerCase().includes('sukkur');
    const selectedRoute = isSukkur ? 'Quetta ⇄ Sukkur' : 'Quetta ⇄ Khuzdar';

    const rawDate = travelDate || startDate;
    let date;
    if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
      date = todayPk();
    } else {
      date = String(rawDate).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw badRequest('Invalid travelDate format. Expected YYYY-MM-DD.');
      }
      if (isPast(date)) {
        throw badRequest('Travel date cannot be in the past.');
      }
    }

    let seatList = [];
    if (isCompleteCar || seatType === 'complete') {
      seatList = [1, 2, 3, 4];
    } else if (Array.isArray(requestedSeats) && requestedSeats.length > 0) {
      seatList = [...new Set(requestedSeats.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 4))];
    } else if (seatType === 'front') {
      seatList = [1];
    } else {
      seatList = [2];
    }

    if (seatList.length === 0) seatList = [1];

    const slotKey = `car_${car.car_id}_${isSukkur ? 'sukkur' : 'khuzdar'}_${date}`;
    let taken = [];
    if (currentStore && typeof currentStore.takenSeats === 'function') {
      taken = (await currentStore.takenSeats(slotKey)).map(Number);
    } else if (!currentStore) {
      for (const b of portalBookings) {
        const bRoute = String(b.route || b.to || '').toLowerCase();
        const routeMatches = isSukkur ? bRoute.includes('sukkur') : !bRoute.includes('sukkur');
        if (b.type === 'car' && b.status !== 'Cancelled' && b.status !== 'Rejected' && routeMatches && b.travel_date === date && (b.carId === car.car_id || (b.classLabel && b.classLabel.includes(car.model)))) {
          (b.seats || []).forEach((s) => taken.push(Number(s)));
        }
      }
    }
    const clash = seatList.filter((s) => taken.includes(s));
    if (clash.length > 0) {
      throw conflict(`Seat(s) ${clash.map((s) => (s === 1 ? 'Front Seat' : `Back Seat (${s})`)).join(', ')} already reserved for this date. Please choose another seat.`);
    }

    const routeFareKey = isSukkur ? 'sukkur' : 'khuzdar';
    const configuredFares = (car && car.fares && typeof car.fares === 'object' && (car.fares[routeFareKey] || car.fares)) || {};
    const frontFare = Number(configuredFares.frontSeat) || (isSukkur ? 11000 : 8500);
    const backFare = Number(configuredFares.backSeat) || (isSukkur ? 10000 : 7500);
    const completeCarFare = Number(configuredFares.completeCar) || (isSukkur ? 40000 : 30000);

    let totalFare = 0;
    if (seatList.length === 4 || isCompleteCar || seatType === 'complete') {
      totalFare = completeCarFare;
    } else {
      for (const s of seatList) {
        totalFare += s === 1 ? frontFare : backFare;
      }
    }

    const authUser = await resolveAuthUser(ctx);
    const suppliedPhone = String(passengerPhone || (Array.isArray(passengers) && passengers[0] && passengers[0].phone) || (authUser && authUser.phone) || '').trim();
    if (suppliedPhone && !isValidPkPhone(suppliedPhone)) {
      throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567)');
    }
    const finalCarPhone = suppliedPhone || '0300-1234567';

    const headerIdemp = ctx.req && ctx.req.headers ? ctx.req.headers['idempotency-key'] : null;
    const rawIdemp = headerIdemp || body.idempotencyKey || '';
    const cleanIdempKey = String(rawIdemp || '').trim() || null;
    if (cleanIdempKey && cleanIdempKey.length > 80) {
      throw badRequest('Idempotency-Key must be 80 characters or fewer');
    }

    let passengerList = [];
    if (Array.isArray(passengers) && passengers.length > 0) {
      passengerList = passengers;
    } else {
      passengerList = seatList.map((s, idx) => ({
        seat: s,
        seatLabel: s === 1 ? 'Front Seat' : `Back Seat ${s - 1}`,
        name: passengerName || (authUser ? authUser.name : (idx === 0 ? 'Lead Passenger' : `Passenger ${idx + 1}`)),
        cnic: passengerCnic || (authUser ? authUser.cnic : '12345-1234567-1'),
        phone: finalCarPhone,
      }));
    }

    const bookingRef = `ET-CAR-${crypto.randomInt(100000, 999999)}`;
    const ticketNumber = `TKT-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
    const nowIso = new Date().toISOString();

    const bookingRecord = {
      id: bookingRef,
      booking_ref: bookingRef,
      ticketNumber,
      ticket_number: ticketNumber,
      idempotencyKey: cleanIdempKey,
      type: 'car',
      booking_type: 'car',
      status: 'Pending Verification',
      booking_status: 'Pending Verification',
      paymentVerified: false,
      payment_verified: false,
      carId: car.car_id,
      carModel: carModelName,
      operatorId: car.car_id,
      operatorName: carModelName,
      route: selectedRoute,
      from: 'Quetta',
      from_city: 'Quetta',
      to: isSukkur ? 'Sukkur' : 'Khuzdar',
      to_city: isSukkur ? 'Sukkur' : 'Khuzdar',
      date,
      travel_date: date,
      time: 'Departure when fully booked',
      departure_time: 'Departure when fully booked',
      departure_note: 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
      classLabel: `${carModelName} · ${seatList.length === 4 ? 'Complete Car' : (seatList.includes(1) ? 'Front Seat' : 'Back Seat')}`,
      currentCity: 'Quetta',
      current_city: 'Quetta',
      pickup: null,
      seats: seatList,
      contactPhone: finalCarPhone,
      phoneKey: phoneKey(finalCarPhone),
      passengers: passengerList,
      paymentMethod: paymentMethod || 'EasyPaisa',
      payment_method: paymentMethod || 'EasyPaisa',
      transactionId: transactionId ? String(transactionId).trim() : null,
      transaction_id: transactionId ? String(transactionId).trim() : null,
      amount: { base: totalFare, serviceFee: 0, total: totalFare },
      base_amount: totalFare,
      service_fee: 0,
      totalAmount: totalFare,
      total_amount: totalFare,
      luggageAllowance: 'One luggage item per passenger',
      luggage_allowance: 'One luggage item per passenger',
      userId: authUser ? authUser.id : null,
      user_id: authUser ? authUser.id : null,
      email: authUser ? authUser.email : 'guest@easetraveling.pk',
      user_email: authUser ? authUser.email : 'guest@easetraveling.pk',
      createdAt: nowIso,
      created_at: nowIso,
      ticket_status: 'Pending Verification',
      minutes_to_departure: 1440,
      items: [
        {
          passenger_name: passengerList[0]?.name || 'Passenger',
          car_model: carModelName,
          route: selectedRoute,
          seats: seatList.join(', '),
          price: totalFare,
        },
      ],
    };

    let savedBooking;
    try {
      if (currentStore && currentStore.createBooking) {
        savedBooking = await currentStore.createBooking({
          booking: bookingRecord,
          slotKey,
          requesterUserId: authUser ? String(authUser.id) : null,
          idempotencyKey: cleanIdempKey,
        });
      } else {
        if (cleanIdempKey) {
          const hit = portalBookings.find((b) => b.idempotencyKey && b.idempotencyKey.toLowerCase() === cleanIdempKey.toLowerCase());
          if (hit) {
            savedBooking = { ...hit };
            Object.defineProperty(savedBooking, '_idempotentReplay', { value: true, enumerable: false, configurable: true });
          }
        }
        if (!savedBooking) {
          portalBookings.unshift(bookingRecord);
          savedBooking = bookingRecord;
        }
      }
    } catch (err) {
      logger.error('POST /api/cars/book failed', {
        carId: car.car_id,
        travelDate: date,
        seatCount: seatList.length,
        status: err && err.status ? err.status : 500,
        code: err && err.code ? err.code : null,
        constraint: err && err.constraint ? err.constraint : null,
      });
      if (err instanceof DuplicateKeyError) {
        throw conflict('One or more selected seats were just reserved by another passenger');
      }
      if (err instanceof HttpError || err instanceof DatabaseUnavailableError || err instanceof DatabaseSchemaError) {
        throw err;
      }
      throw new HttpError(500, 'Unable to save car booking right now. Please try again shortly.');
    }

    const finalRef = savedBooking.id || savedBooking.booking_ref || bookingRef;
    const finalTicket = savedBooking.ticketNumber || savedBooking.ticket_number || ticketNumber;
    const finalStatus = savedBooking.status || 'Pending Verification';

    return {
      status: savedBooking._idempotentReplay ? 200 : 201,
      body: {
        bookingRef: finalRef,
        ticketNumber: finalTicket,
        totalAmount: savedBooking.totalAmount || totalFare,
        status: finalStatus,
        booking_status: finalStatus,
        paymentVerified: Boolean(savedBooking.paymentVerified),
        downloadable: canDownloadTicket(savedBooking),
        idempotentReplay: Boolean(savedBooking._idempotentReplay),
        seats: savedBooking.seats || seatList,
        carModel: carModelName,
        route: selectedRoute,
        travelDate: date,
        departureTime: 'Departure when fully booked',
        sourceCity: 'Quetta',
        destinationCity: isSukkur ? 'Sukkur' : 'Khuzdar',
        luggageAllowance: 'One luggage item per passenger',
        paymentMethod: paymentMethod || 'EasyPaisa',
        transactionId: bookingRecord.transactionId,
      },
    };
  },

  // GET /api/bookings/find?reference=
  async findBookings(ctx) {
    const { reference } = ctx.query;
    const refClean = String(reference || '').trim().toUpperCase();
    if (!refClean) {
      throw badRequest('Please enter a valid booking reference number.');
    }

    const authUser = await resolveAuthUser(ctx);

    let matches = [];
    if (currentStore && typeof currentStore.findBookingByRef === 'function') {
      const hit = await currentStore.findBookingByRef(refClean);
      if (hit) matches = [hit];
    } else {
      const all = currentStore && typeof currentStore.listBookings === 'function'
        ? await currentStore.listBookings(500)
        : portalBookings;
      matches = all.filter((b) => String(b.booking_ref || b.id || '').toUpperCase() === refClean);
    }

    if (matches.length === 0) {
      throw notFound('No booking found matching your reference number.');
    }

    return matches.map((b) => {
      if (authUser && isCustomerOwner(b, authUser)) {
        return { ...b, downloadable: canDownloadTicket(b) };
      }
      return sanitizePublicBookingSummary(b);
    });
  },

  // GET /api/bookings/mine (Method A: Customer Login)
  async mineBookings(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Please sign in to view your bookings');
    }

    const mine = currentStore && typeof currentStore.listBookingsByUser === 'function'
      ? await currentStore.listBookingsByUser({ userId: authUser.id, email: authUser.email, limit: 500 })
      : (currentStore && typeof currentStore.listBookings === 'function'
        ? await currentStore.listBookings(500)
        : portalBookings);

    return mine
      .filter((b) => isCustomerOwner(b, authUser))
      .map((b) => ({
        ...b,
        downloadable: canDownloadTicket(b),
      }));
  },

  // POST /api/bookings/cancel
  async cancelTicket(ctx) {
    const authUser = await resolveAuthUser(ctx);
    const ticketToken = currentTicketAccess ? currentTicketAccess.extractTicketToken(ctx) : null;
    if (!authUser && !ticketToken) {
      throw unauthorized('Authentication or OTP verification is required to cancel a booking');
    }

    const { ticketNumber, reason } = ctx.body || {};
    if (!ticketNumber) throw badRequest('ticketNumber is required');

    let booking = null;
    if (currentStore && typeof currentStore.findBookingByTicketOrRef === 'function') {
      booking = await currentStore.findBookingByTicketOrRef(ticketNumber);
    } else if (currentStore && typeof currentStore.listBookings === 'function') {
      const all = await currentStore.listBookings(500);
      booking = all.find((b) => b.ticket_number === ticketNumber || b.ticketNumber === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber);
    } else {
      booking = portalBookings.find((b) => b.ticket_number === ticketNumber || b.ticketNumber === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber);
    }

    if (!booking) throw notFound('Booking not found');

    if (ticketToken && currentTicketAccess) {
      const payload = currentTicketAccess.verifyTicketAccessToken(ticketToken);
      if (!payload || payload.bookingId !== booking.id) {
        throw forbidden('You are not authorized to cancel this booking');
      }
    } else if (!isCustomerOwner(booking, authUser)) {
      throw forbidden('You are not authorized to cancel another passenger\'s booking');
    }

    if (booking.ticket_status === 'Cancelled' || booking.status === 'Cancelled' || booking.booking_status === 'Cancelled') {
      throw badRequest('This ticket has already been cancelled');
    }

    if (booking.minutes_to_departure !== undefined && booking.minutes_to_departure < 60) {
      throw badRequest('Cancellation is only permitted at least 1 hour before departure. Departure is in less than 60 minutes.');
    }

    const original_amount = booking.total_amount || (booking.amount && booking.amount.total) || 4000;
    const cancellation_fee = Math.round(original_amount * 0.10);
    const refund_amount = original_amount - cancellation_fee;

    if (currentStore && typeof currentStore.cancelBooking === 'function') {
      const cancelled = await currentStore.cancelBooking(booking.id, new Date().toISOString());
      if (!cancelled) {
        throw badRequest('This ticket has already been cancelled');
      }
    } else {
      booking.ticket_status = 'Cancelled';
      booking.booking_status = 'Cancelled';
      booking.status = 'Cancelled';
      booking.cancellation_reason = reason || 'Customer requested';
      booking.cancellation_fee = cancellation_fee;
      booking.refund_amount = refund_amount;
    }

    return {
      ticket_number: booking.ticket_number || booking.ticketNumber || booking.id,
      original_amount,
      cancellation_fee,
      refund_amount,
      message: 'Ticket cancelled successfully. 10% cancellation fee deducted.',
    };
  },

  // POST /api/auth/register
  async register(ctx) {
    const { name, email, password, phone, cnic, currentAddress } = ctx.body || {};
    if (!name || String(name).trim().length < 2) throw badRequest('Name must be at least 2 characters');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) throw badRequest('Valid email is required');
    if (!password || String(password).length < 8) throw badRequest('Password must be at least 8 characters');
    const cleanPhone = String(phone || '').trim();
    if (!cleanPhone || !isValidPkPhone(cleanPhone)) {
      throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567)');
    }

    const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
    if (!cnic || !cnicRegex.test(String(cnic).trim())) {
      throw badRequest('Invalid CNIC format. Required: 12345-1234567-1');
    }

    const emailClean = String(email).trim().toLowerCase();
    const cnicClean = String(cnic).trim();
    const pk = phoneKey(cleanPhone);

    if (currentStore) {
      if (typeof currentStore.findUserByEmail === 'function') {
        const existingEmail = await currentStore.findUserByEmail(emailClean);
        if (existingEmail) throw conflict('An account with this email already exists. Please log in.');
      }
      if (typeof currentStore.findUserByPhone === 'function') {
        const existingPhone = await currentStore.findUserByPhone(cleanPhone);
        if (existingPhone) throw conflict('An account with this phone number already exists. Please log in.');
      }
    } else {
      if (users.some((u) => u.email.toLowerCase() === emailClean)) {
        throw conflict('An account with this email already exists. Please log in.');
      }
      if (users.some((u) => (pk && phoneKey(u.phone) === pk) || String(u.phone || '').trim() === cleanPhone)) {
        throw conflict('An account with this phone number already exists. Please log in.');
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = `${salt}:${crypto.scryptSync(String(password), salt, 64).toString('hex')}`;
    const user = {
      id: `usr-${crypto.randomBytes(12).toString('hex')}`,
      name: String(name).trim(),
      email: emailClean,
      passwordHash: hash,
      phone: cleanPhone,
      cnic: cnicClean,
      currentAddress: String(currentAddress || '').trim(),
      createdAt: new Date().toISOString(),
    };

    let createdUser = user;
    if (currentStore && typeof currentStore.createUser === 'function') {
      try {
        createdUser = await currentStore.createUser(user);
      } catch (err) {
        if (err instanceof DuplicateKeyError) {
          throw conflict('An account with this email or phone number already exists. Please log in.');
        }
        throw err;
      }
    } else {
      users.push(user);
    }

    const token = issueCustomerToken(createdUser);
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildCustomerCookie(token, ctx.req));
    }
    return {
      status: 201,
      body: {
        token,
        user: publicUserShape(createdUser),
      },
    };
  },

  // POST /api/auth/login
  async login(ctx) {
    const { email, password } = ctx.body || {};
    if (!email || !password) throw badRequest('Email and password are required');

    const emailClean = String(email).trim().toLowerCase();
    const user = currentStore && typeof currentStore.findUserByEmail === 'function'
      ? await currentStore.findUserByEmail(emailClean)
      : users.find((u) => u.email.toLowerCase() === emailClean);

    if (!user) {
      if (currentTicketAccess) {
        await currentTicketAccess.recordAudit({
          eventType: 'AUTH_LOGIN_FAILED',
          actorType: 'customer',
          actorId: emailClean,
          details: { reason: 'user_not_found' },
        }).catch(() => {});
      }
      throw unauthorized('Incorrect email or password');
    }

    const userStatus = String(user.status || 'Active').toLowerCase();
    if (userStatus === 'suspended' || userStatus === 'archived') {
      throw forbidden('Your passenger account is currently inactive. Please contact support.');
    }

    if (!safeVerifyPassword(String(password), user.passwordHash)) {
      if (currentTicketAccess) {
        await currentTicketAccess.recordAudit({
          eventType: 'AUTH_LOGIN_FAILED',
          actorType: 'customer',
          actorId: emailClean,
          details: { reason: 'bad_password' },
        }).catch(() => {});
      }
      throw unauthorized('Incorrect email or password');
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'AUTH_LOGIN_SUCCESS',
        actorType: 'customer',
        actorId: emailClean,
        details: { userId: user.id },
      }).catch(() => {});
    }

    const token = issueCustomerToken(user);
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildCustomerCookie(token, ctx.req));
    }
    return {
      token,
      user: publicUserShape(user),
    };
  },

  // GET /api/auth/me
  async me(ctx) {
    const user = await resolveAuthUser(ctx);
    if (!user) throw unauthorized('Not signed in');
    return {
      authenticated: true,
      user: publicUserShape(user),
    };
  },

  // POST /api/auth/logout
  async logout(ctx) {
    if (ctx && ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildClearCustomerCookie(ctx.req));
    }
    return { success: true };
  },

  // ============================================================================
  // Authenticated Customer Account & Profile Management (/api/account/*)
  // ============================================================================

  // GET /api/account/profile
  async getAccountProfile(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to access your profile.');

    let profile = null;
    if (currentStore && typeof currentStore.getUserProfile === 'function') {
      profile = await currentStore.getUserProfile(authUser.id);
    } else {
      const mem = users.find((u) => u.id === authUser.id) || authUser;
      const { passwordHash: _omit, pendingEmailCodeHash: _omit2, ...safeMem } = mem;
      profile = {
        city: '',
        gender: '',
        dateOfBirth: '',
        emergencyContact: '',
        avatarUrl: '',
        notificationPreferences: { bookingEmail: true, bookingSms: true, promoUpdates: false },
        emailVerified: true,
        pendingEmail: null,
        status: 'Active',
        sessionVersion: 1,
        ...safeMem,
      };
    }
    if (!profile) throw notFound('Account profile was not found.');

    const allBookings = currentStore && typeof currentStore.listBookingsByUser === 'function'
      ? await currentStore.listBookingsByUser({ userId: authUser.id, email: authUser.email, limit: 500 })
      : (currentStore && typeof currentStore.listBookings === 'function'
        ? await currentStore.listBookings(500)
        : portalBookings);
    const myBookings = allBookings.filter((b) => isCustomerOwner(b, authUser));
    const stats = computeAccountStats(myBookings, todayPk());

    let activity = [];
    if (currentStore && typeof currentStore.listUserAuditLogs === 'function') {
      activity = await currentStore.listUserAuditLogs(authUser.id, profile.email, 20).catch(() => []);
    }

    return {
      profile,
      stats,
      activity,
      user: publicUserShape(profile),
    };
  },

  // PATCH /api/account/profile
  async updateAccountProfile(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to update your profile.');

    const patch = validateProfilePatch(ctx.body, authUser);

    let updatedProfile = null;
    if (currentStore && typeof currentStore.updateUserProfile === 'function') {
      updatedProfile = await currentStore.updateUserProfile(authUser.id, patch);
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (!mem) throw notFound('Account not found');
      if (patch.phone !== undefined && patch.phone !== mem.phone) {
        const pk = phoneKey(patch.phone);
        const dup = users.find((o) => o.id !== authUser.id && ((pk && phoneKey(o.phone) === pk) || o.phone === patch.phone));
        if (dup) throw conflict('Another account is already registered with this mobile number.');
      }
      Object.assign(mem, patch, { updatedAt: new Date().toISOString() });
      const { passwordHash: _omit, ...safeMem } = mem;
      updatedProfile = safeMem;
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_PROFILE_UPDATED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        ipAddress: (ctx.req && ctx.req.socket && ctx.req.socket.remoteAddress) || '',
        details: { updatedFields: Object.keys(patch) },
      }).catch(() => {});
    }

    return {
      success: true,
      message: 'Your personal information has been saved.',
      profile: updatedProfile,
      user: publicUserShape(updatedProfile),
    };
  },

  // POST /api/account/email/request
  async requestEmailChange(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to change your email address.');

    const { newEmail, currentPassword } = ctx.body || {};
    if (!currentPassword) {
      throw badRequest('Current password is required to verify an email change.');
    }
    const cleanEmail = validateEmailAddress(newEmail);
    if (cleanEmail === String(authUser.email || '').trim().toLowerCase()) {
      throw badRequest('The new email address matches your current email address.');
    }

    const fullUser = currentStore && typeof currentStore.findUserById === 'function'
      ? await currentStore.findUserById(authUser.id)
      : users.find((u) => u.id === authUser.id);
    if (!fullUser || !safeVerifyPassword(String(currentPassword), fullUser.passwordHash)) {
      throw unauthorized('Current password is incorrect.');
    }

    if (currentStore && typeof currentStore.findUserByEmail === 'function') {
      const existing = await currentStore.findUserByEmail(cleanEmail);
      if (existing && existing.id !== authUser.id) {
        throw conflict('This email address is already registered to another account.');
      }
    } else if (users.some((u) => u.id !== authUser.id && u.email.toLowerCase() === cleanEmail)) {
      throw conflict('This email address is already registered to another account.');
    }

    const code = generateEmailVerificationCode();
    const codeHash = hashEmailVerificationCode(authUser.id, cleanEmail, code);
    const expiresAt = Date.now() + 15 * 60 * 1000;

    if (currentStore && typeof currentStore.setPendingEmailChange === 'function') {
      await currentStore.setPendingEmailChange(authUser.id, { pendingEmail: cleanEmail, codeHash, expiresAt });
    } else {
      fullUser.pendingEmail = cleanEmail;
      fullUser.pendingEmailCodeHash = codeHash;
      fullUser.pendingEmailExpiresAt = expiresAt;
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_EMAIL_CHANGE_REQUESTED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: { pendingEmail: cleanEmail },
      }).catch(() => {});
    }

    return {
      success: true,
      pendingEmail: cleanEmail,
      expiresAt,
      expiresInSeconds: 900,
      deliveryMode: 'verification_challenge',
      verificationCode: code,
      message: `Enter the 6-digit verification code to confirm switching your email to ${cleanEmail}.`,
    };
  },

  // POST /api/account/email/confirm
  async confirmEmailChange(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to confirm your email change.');

    const code = String((ctx.body && (ctx.body.verificationCode || ctx.body.code)) || '').trim();
    if (!/^\d{6}$/.test(code)) {
      throw badRequest('Please enter the 6-digit verification code.');
    }

    let pending = null;
    if (currentStore && typeof currentStore.getPendingEmailVerification === 'function') {
      pending = await currentStore.getPendingEmailVerification(authUser.id);
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (mem && mem.pendingEmail) {
        pending = {
          pendingEmail: mem.pendingEmail,
          codeHash: mem.pendingEmailCodeHash,
          expiresAt: Number(mem.pendingEmailExpiresAt || 0),
        };
      }
    }

    if (!pending || !pending.pendingEmail) {
      throw badRequest('No pending email change request found. Request a new code.');
    }
    if (Date.now() > pending.expiresAt) {
      throw badRequest('Verification code has expired. Please request a new code.');
    }
    if (!verifyEmailVerificationCodeHash(authUser.id, pending.pendingEmail, code, pending.codeHash)) {
      throw badRequest('Invalid verification code. Please check the code and try again.');
    }

    let updatedProfile = null;
    if (currentStore && typeof currentStore.confirmEmailChange === 'function') {
      updatedProfile = await currentStore.confirmEmailChange(authUser.id, pending.pendingEmail);
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (!mem) throw notFound('Account not found');
      mem.email = pending.pendingEmail;
      mem.emailVerified = true;
      mem.pendingEmail = null;
      mem.pendingEmailCodeHash = null;
      mem.pendingEmailExpiresAt = null;
      mem.sessionVersion = Number(mem.sessionVersion || 1) + 1;
      updatedProfile = mem;
    }

    const token = issueCustomerToken(updatedProfile);
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildCustomerCookie(token, ctx.req));
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_EMAIL_CHANGED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: { newEmail: updatedProfile.email },
      }).catch(() => {});
    }

    return {
      success: true,
      message: 'Email address updated and verified.',
      token,
      profile: updatedProfile,
      user: publicUserShape(updatedProfile),
    };
  },

  // POST /api/account/password
  async changePassword(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to change your password.');

    const { currentPassword, newPassword, confirmPassword } = ctx.body || {};
    if (!currentPassword) {
      throw badRequest('Current password is required.');
    }
    if (!newPassword || !confirmPassword) {
      throw badRequest('New password and confirm password are required.');
    }
    if (String(newPassword) !== String(confirmPassword)) {
      throw badRequest('New password and confirm password do not match.');
    }
    validatePasswordStrength(newPassword, 'New password');
    if (String(newPassword) === String(currentPassword)) {
      throw badRequest('New password must be different from your current password.');
    }

    const fullUser = currentStore && typeof currentStore.findUserById === 'function'
      ? await currentStore.findUserById(authUser.id)
      : users.find((u) => u.id === authUser.id);
    if (!fullUser || !safeVerifyPassword(String(currentPassword), fullUser.passwordHash)) {
      if (currentTicketAccess) {
        await currentTicketAccess.recordAudit({
          eventType: 'ACCOUNT_PASSWORD_CHANGE_FAILED',
          actorType: 'customer',
          actorId: authUser.id,
          details: { reason: 'bad_current_password' },
        }).catch(() => {});
      }
      throw unauthorized('Current password is incorrect.');
    }

    const nextHash = scryptHashPassword(newPassword);
    let sessionVersion = Number(fullUser.sessionVersion || 1) + 1;

    if (currentStore && typeof currentStore.updateUserPassword === 'function') {
      const updated = await currentStore.updateUserPassword(authUser.id, nextHash);
      if (updated && updated.sessionVersion != null) {
        sessionVersion = Number(updated.sessionVersion);
      }
    } else {
      fullUser.passwordHash = nextHash;
      fullUser.sessionVersion = sessionVersion;
      fullUser.updatedAt = new Date().toISOString();
    }

    const refreshedUser = { ...fullUser, sessionVersion };
    const newToken = issueCustomerToken(refreshedUser);
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildCustomerCookie(newToken, ctx.req));
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_PASSWORD_CHANGED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: { sessionVersion, otherSessionsRevoked: true },
      }).catch(() => {});
    }

    return {
      success: true,
      message: 'Password updated successfully. All other signed-in sessions have been logged out.',
      token: newToken,
      sessionVersion,
      user: publicUserShape(refreshedUser),
    };
  },

  // POST /api/account/avatar
  async uploadAvatar(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to upload a profile picture.');

    const { dataUrl, fileName } = ctx.body || {};
    const validated = validateAndDecodeAvatarImage({ dataUrl, fileName });

    let existingProfile = null;
    if (currentStore && typeof currentStore.getUserProfile === 'function') {
      existingProfile = await currentStore.getUserProfile(authUser.id);
    }
    const previousPath = (existingProfile && existingProfile.avatarPath) || '';

    const storageResult = await uploadAvatarToSupabaseStorage({
      userId: authUser.id,
      buffer: validated.buffer,
      mime: validated.mime,
      ext: validated.ext,
      previousPath,
    });

    const avatarUrl = storageResult ? storageResult.avatarUrl : validated.dataUrl;
    const avatarPath = storageResult ? storageResult.avatarPath : '';
    const storageMode = storageResult ? 'supabase' : 'inline';

    let updatedProfile = null;
    if (currentStore && typeof currentStore.updateUserAvatar === 'function') {
      updatedProfile = await currentStore.updateUserAvatar(authUser.id, { avatarUrl, avatarPath });
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (!mem) throw notFound('Account not found');
      mem.avatarUrl = avatarUrl;
      mem.avatarPath = avatarPath;
      mem.updatedAt = new Date().toISOString();
      updatedProfile = mem;
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_AVATAR_UPDATED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: { mime: validated.mime, sizeBytes: validated.sizeBytes, storageMode },
      }).catch(() => {});
    }

    return {
      success: true,
      message: 'Profile picture updated.',
      avatarUrl,
      storageMode,
      profile: updatedProfile,
      user: publicUserShape(updatedProfile),
    };
  },

  // DELETE /api/account/avatar
  async removeAvatar(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to remove your profile picture.');

    let updatedProfile = null;
    if (currentStore && typeof currentStore.getUserProfile === 'function') {
      const current = await currentStore.getUserProfile(authUser.id);
      if (current && current.avatarPath) {
        await deleteAvatarFromSupabaseStorage(current.avatarPath).catch(() => false);
      }
      updatedProfile = await currentStore.updateUserAvatar(authUser.id, { avatarUrl: null, avatarPath: null });
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (mem) {
        mem.avatarUrl = '';
        mem.avatarPath = '';
        mem.updatedAt = new Date().toISOString();
      }
      updatedProfile = mem || authUser;
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_AVATAR_REMOVED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: {},
      }).catch(() => {});
    }

    return {
      success: true,
      message: 'Profile picture removed.',
      profile: updatedProfile,
      user: publicUserShape(updatedProfile),
    };
  },

  // GET /api/account/bookings
  async getAccountBookings(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to view your bookings.');

    const all = currentStore && typeof currentStore.listBookingsByUser === 'function'
      ? await currentStore.listBookingsByUser({ userId: authUser.id, email: authUser.email, limit: 500 })
      : (currentStore && typeof currentStore.listBookings === 'function'
        ? await currentStore.listBookings(500)
        : portalBookings);

    const mine = all.filter((b) => isCustomerOwner(b, authUser));
    const enriched = mine.map((b) => {
      const status = b.ticket_status || b.booking_status || b.status || 'Pending Verification';
      const paymentStatus = b.paymentStatus || b.payment_status || (b.paymentVerified ? 'Verified' : (status === 'Rejected' ? 'Rejected' : 'Pending Verification'));
      const firstItem = Array.isArray(b.items) && b.items[0] ? b.items[0] : {};
      const fromCity = b.from_city || b.from || b.sourceCity || firstItem.source_city || '';
      const toCity = b.to_city || b.to || b.destinationCity || firstItem.destination_city || '';
      const route = b.route || (fromCity && toCity ? `${fromCity} → ${toCity}` : firstItem.route || '');
      return {
        ...b,
        bookingRef: b.booking_ref || b.id,
        ticketNumber: b.ticket_number || b.ticketNumber || '',
        bookingType: b.booking_type || b.type || 'bus',
        route,
        fromCity,
        toCity,
        travelDate: b.travelDate || b.travel_date || b.date || '',
        departureTime: b.departure_time || b.departureTime || b.time || firstItem.departure_time || 'Scheduled when full',
        companyName: b.operatorName || b.operator || b.carModel || firstItem.car_model || 'EasyTravel',
        bookingStatus: status,
        paymentStatus,
        totalAmount: Number(b.total_amount || b.totalAmount || (b.amount && b.amount.total) || 0),
        downloadable: canDownloadTicket(b),
      };
    });

    return {
      bookings: enriched,
      stats: computeAccountStats(mine, todayPk()),
    };
  },

  // POST /api/account/delete
  async deleteAccount(ctx) {
    const authUser = await resolveAuthUser(ctx);
    if (!authUser) throw unauthorized('Please sign in to delete your account.');

    const { currentPassword, confirmationText } = ctx.body || {};
    if (String(confirmationText || '').trim().toUpperCase() !== 'DELETE') {
      throw badRequest('Type DELETE to permanently confirm account deletion.');
    }
    if (!currentPassword) {
      throw badRequest('Your current password is required to delete your account.');
    }

    const fullUser = currentStore && typeof currentStore.findUserById === 'function'
      ? await currentStore.findUserById(authUser.id)
      : users.find((u) => u.id === authUser.id);
    if (!fullUser || !safeVerifyPassword(String(currentPassword), fullUser.passwordHash)) {
      throw unauthorized('Current password is incorrect.');
    }

    if (currentStore && typeof currentStore.getUserProfile === 'function') {
      const prof = await currentStore.getUserProfile(authUser.id).catch(() => null);
      if (prof && prof.avatarPath) {
        await deleteAvatarFromSupabaseStorage(prof.avatarPath).catch(() => false);
      }
      await currentStore.softDeleteUserAccount(authUser.id);
    } else {
      const mem = users.find((u) => u.id === authUser.id);
      if (mem) {
        mem.status = 'Archived';
        mem.passwordHash = '!deleted';
        mem.sessionVersion = Number(mem.sessionVersion || 1) + 1;
        mem.email = `deleted-${mem.id}@archived.easetraveling.pk`;
      }
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'ACCOUNT_DELETED',
        actorType: 'customer',
        actorId: authUser.id,
        entityType: 'user',
        entityId: authUser.id,
        details: { previousEmail: authUser.email },
      }).catch(() => {});
    }

    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildClearCustomerCookie(ctx.req));
    }

    return {
      success: true,
      message: 'Your EasyTravel account has been permanently deleted and all active sessions have been signed out.',
    };
  },

  resolveAuthUser,
  getMemBooking,
  SCHEDULES,
  CARS,
  POPULAR_ROUTES,
};

function createPortalController(storeInstance, _bookingService, ticketAccessInstance = null) {
  if (storeInstance) {
    controller.setStore(storeInstance);
  }
  if (ticketAccessInstance) {
    currentTicketAccess = ticketAccessInstance;
  }
  return controller;
}

Object.assign(createPortalController, controller);
module.exports = createPortalController;
