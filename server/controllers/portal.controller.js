'use strict';

const crypto = require('crypto');
const config = require('../config');
const { HttpError, badRequest, unauthorized, notFound, conflict, forbidden } = require('../utils/errors');
const { phoneKey, maskPhone } = require('../utils/phone');
const { isPast, todayPk } = require('../utils/dates');
const { isCustomerOwner, canDownloadTicket, sanitizePublicBookingSummary, isValidPkPhone } = require('../utils/ticket-security');
const logger = require('../utils/logger');

// In-memory cache & fallback store
const users = [];
const seatLocks = new Map(); // key: `${scheduleId}|${seatId}` -> { userId, expiresAt }
const portalBookings = [];
let currentStore = null;
let currentTicketAccess = null;

// Helper token generator/verifier for customers
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (body) => crypto.createHmac('sha256', config.authSecret).update(body).digest('base64url');

function issueCustomerToken(user) {
  const body = b64({ sub: user.id, role: 'customer', email: user.email, name: user.name, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
  return `${body}.${sign(body)}`;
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

function getAuthUser(ctx) {
  const header = ctx.req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const payload = verifyCustomerToken(header.slice(7));
  if (!payload) return null;
  return users.find((u) => u.id === payload.sub) || payload;
}

async function resolveAuthUser(ctx) {
  const header = ctx.req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const payload = verifyCustomerToken(header.slice(7));
  if (!payload) return null;
  let user = users.find((u) => u.id === payload.sub);
  if (!user && currentStore && typeof currentStore.findUserById === 'function') {
    try {
      user = await currentStore.findUserById(payload.sub);
      if (!user && payload.email && typeof currentStore.findUserByEmail === 'function') {
        user = await currentStore.findUserByEmail(payload.email);
      }
      if (user && !users.some((u) => u.id === user.id)) users.push(user);
    } catch {
      user = null;
    }
  }
  if (user) return user;
  const safeId = String(payload.sub || '').length <= 36 ? payload.sub : `usr-${crypto.createHash('sha256').update(String(payload.sub)).digest('hex').slice(0, 24)}`;
  return { id: safeId, email: payload.email, name: payload.name, role: 'customer' };
}

function getMemBooking(id) {
  const clean = String(id || '').trim().toUpperCase();
  return portalBookings.find((b) => String(b.id || '').toUpperCase() === clean || String(b.booking_ref || '').toUpperCase() === clean) || null;
}

// 2D Cars dataset - Toyota Corolla GLi, Toyota Corolla Grande, Toyota Fielder (4 passengers)
const CARS = [
  {
    car_id: 'car-1',
    model: 'Toyota Corolla GLi',
    type: 'Sedan (AC)',
    seats: 4,
    luggage_allowance: 'One luggage item per passenger',
    departure_note: 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    daily_rate: 7500,
    image_2d_url: '/assets/images/corolla-gli.jpg',
    features: ['Chilled AC', '4 Passengers', 'Spacious Trunk', 'Verified Highway Chauffeur', '1 Luggage Item / Passenger'],
    available: true,
  },
  {
    car_id: 'car-2',
    model: 'Toyota Corolla Grande',
    type: 'Executive Sedan',
    seats: 4,
    luggage_allowance: 'One luggage item per passenger',
    departure_note: 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    daily_rate: 7500,
    image_2d_url: '/assets/images/corolla-grande.jpg',
    features: ['Sunroof', 'Leather Upholstery', 'Smooth Motorway Ride', 'Chilled Dual AC', '1 Luggage Item / Passenger'],
    available: true,
  },
  {
    car_id: 'car-3',
    model: 'Toyota Fielder',
    type: 'Estate / Wagon',
    seats: 4,
    luggage_allowance: 'One luggage item per passenger',
    departure_note: 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    daily_rate: 7500,
    image_2d_url: '/assets/images/toyota-fielder.jpg',
    features: ['Extra Luggage Boot', 'Fuel Efficient', 'Chilled AC', 'Ideal for Family & Business', '1 Luggage Item / Passenger'],
    available: true,
  },
];

// Popular routes
const POPULAR_ROUTES = [
  { id: 'r1', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir Royal Coach', departure_time: '07:30 AM', image: '/assets/images/sleeper-bus.jpg' },
  { id: 'r2', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir Royal Coach', departure_time: '04:30 PM', image: '/assets/images/sleeper-bus.jpg' },
  { id: 'r3', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '07:30 AM', image: '/assets/images/business-bus.jpg' },
  { id: 'r4', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '04:30 PM', image: '/assets/images/business-bus.jpg' },
  { id: 'r5', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Sleeper', bus_type: 'Sleeper Bus', layout: '2x1', price: 4500, operator: 'Al Munir Royal Coach', departure_time: '07:30 AM', image: '/assets/images/sleeper-bus.jpg' },
  { id: 'r6', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Business Class', bus_type: 'Business Class', layout: '2x2', price: 3500, operator: 'Shandar Daiwoo', departure_time: '04:30 PM', image: '/assets/images/business-bus.jpg' },
];

// Bus Facilities specification
const BUS_FACILITIES = [
  { id: 'tv', name: 'LED TV', nameUr: 'ایل ای ڈی ٹی وی', icon: 'tv', desc: 'In-coach entertainment screen' },
  { id: 'ac', name: 'Air Conditioning (AC)', nameUr: 'ایئر کنڈیشننگ (AC)', icon: 'snowflake', desc: 'Chilled climate control' },
  { id: 'charging', name: 'Mobile Charging Ports', nameUr: 'موبائل چارجنگ پورٹس', icon: 'bolt', desc: 'USB & power sockets at every seat/berth' },
  { id: 'meal', name: 'Meal Service', nameUr: 'کھانے کی سروس', icon: 'utensils', desc: 'Complimentary highway meal & fresh tea' },
  { id: 'luggage', name: 'Luggage Facility', nameUr: 'سامان کی سہولت', icon: 'suitcase', desc: 'Secure boot compartment up to 20kg free' },
];

// Schedules template pool - Quetta → Khuzdar → Karachi (Morning 7:30 AM, Evening 4:30 PM)
const SCHEDULES = [
  {
    schedule_id: 'sch-101',
    operator: 'Al Munir Royal Coach',
    bus_name: 'Al Munir Royal Sleeper (Morning)',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'Sleeper Bus',
    from_city: 'Quetta',
    to_city: 'Karachi',
    via: 'Khuzdar',
    from_terminal: 'Saryab Road Terminal, Quetta',
    to_terminal: 'Cantt Station Terminal, Karachi',
    departure_time: '07:30 AM',
    arrival_time: '06:30 PM',
    ticket_price: 4500,
    seats_available: 16,
    facilities: BUS_FACILITIES,
  },
  {
    schedule_id: 'sch-102',
    operator: 'Al Munir Royal Coach',
    bus_name: 'Al Munir Royal Sleeper (Evening)',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'Sleeper Bus',
    from_city: 'Quetta',
    to_city: 'Karachi',
    via: 'Khuzdar',
    from_terminal: 'Zarghoon Road Terminal, Quetta',
    to_terminal: 'Sohrab Goth Terminal, Karachi',
    departure_time: '04:30 PM',
    arrival_time: '04:00 AM',
    ticket_price: 4500,
    seats_available: 14,
    facilities: BUS_FACILITIES,
  },
  {
    schedule_id: 'sch-103',
    operator: 'Shandar Daiwoo',
    bus_name: 'Shandar Business Class (Morning)',
    category: 'Business Class',
    seat_layout: '2x2',
    bus_type: 'Business Class',
    from_city: 'Quetta',
    to_city: 'Karachi',
    via: 'Khuzdar',
    from_terminal: 'Saryab Road Terminal, Quetta',
    to_terminal: 'Saddar Terminal, Karachi',
    departure_time: '07:30 AM',
    arrival_time: '06:30 PM',
    ticket_price: 3500,
    seats_available: 22,
    facilities: BUS_FACILITIES,
  },
  {
    schedule_id: 'sch-104',
    operator: 'Shandar Daiwoo',
    bus_name: 'Shandar Business Class (Evening)',
    category: 'Business Class',
    seat_layout: '2x2',
    bus_type: 'Business Class',
    from_city: 'Quetta',
    to_city: 'Karachi',
    via: 'Khuzdar',
    from_terminal: 'Saryab Road Terminal, Quetta',
    to_terminal: 'Saddar Terminal, Karachi',
    departure_time: '04:30 PM',
    arrival_time: '03:30 AM',
    ticket_price: 3500,
    seats_available: 20,
    facilities: BUS_FACILITIES,
  },
  {
    schedule_id: 'sch-105',
    operator: 'Al Munir Royal Coach',
    bus_name: 'Al Munir Royal Sleeper (Return Morning)',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'Sleeper Bus',
    from_city: 'Karachi',
    to_city: 'Quetta',
    via: 'Khuzdar',
    from_terminal: 'Cantt Station Terminal, Karachi',
    to_terminal: 'Saryab Road Terminal, Quetta',
    departure_time: '07:30 AM',
    arrival_time: '06:30 PM',
    ticket_price: 4500,
    seats_available: 18,
    facilities: BUS_FACILITIES,
  },
  {
    schedule_id: 'sch-106',
    operator: 'Shandar Daiwoo',
    bus_name: 'Shandar Business Class (Return Evening)',
    category: 'Business Class',
    seat_layout: '2x2',
    bus_type: 'Business Class',
    from_city: 'Karachi',
    to_city: 'Quetta',
    via: 'Khuzdar',
    from_terminal: 'Sohrab Goth Terminal, Karachi',
    to_terminal: 'Zarghoon Road Terminal, Quetta',
    departure_time: '04:30 PM',
    arrival_time: '03:30 AM',
    ticket_price: 3500,
    seats_available: 24,
    facilities: BUS_FACILITIES,
  },
];

// Seed default demo user for instant customer testing
const demoSalt = crypto.randomBytes(16).toString('hex');
const demoHash = `${demoSalt}:${crypto.scryptSync('Pakistan@123', demoSalt, 64).toString('hex')}`;
const demoUser = {
  id: 'usr-demo-1',
  name: 'Ahmed Khan',
  email: 'ahmed@easetraveling.pk',
  passwordHash: demoHash,
  phone: '0300-1234567',
  cnic: '12345-1234567-1',
  currentAddress: 'Gulshan-e-Iqbal, Karachi',
  createdAt: new Date().toISOString(),
};
users.push(demoUser);


// Generates the seats layout dynamically according to category and layout rules
async function buildSeatMap(schedule, currentUserId, travelDate) {
  const seats = [];
  const now = Date.now();
  const isSleeper = schedule.category === 'Sleeper';
  const is2x1 = schedule.seat_layout === '2x1';
  const dateKey = travelDate || todayPk();
  const slotKey = `bus_${schedule.schedule_id}_${dateKey}`;

  // Read locks from store or map
  let activeLocks = [];
  if (currentStore && currentStore.getSeatLocks) {
    try {
      activeLocks = await currentStore.getSeatLocks(schedule.schedule_id);
    } catch {
      activeLocks = [];
    }
  }

  // Read already booked seats from slot + active store bookings
  const bookedSeatSet = new Set();
  try {
    if (currentStore && currentStore.takenSeats) {
      const slotSeats = await currentStore.takenSeats(slotKey);
      slotSeats.forEach((s) => bookedSeatSet.add(String(s)));
    }
    if (!currentStore) {
      for (const b of portalBookings) {
        if (b.type === 'bus' && b.status !== 'Cancelled' && b.status !== 'Rejected' && (b.date === dateKey || b.travel_date === dateKey) && Array.isArray(b.seats)) {
          b.seats.forEach((s) => bookedSeatSet.add(String(s)));
        }
      }
    }
  } catch {
    // ignore
  }

  const rowsCount = isSleeper ? 6 : (is2x1 ? 8 : 8);

  for (let r = 1; r <= rowsCount; r++) {
    if (isSleeper) {
      const cols = is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
      cols.forEach((col) => {
        ['L', 'U'].forEach((berth) => {
          const seatId = `${r}${col}-${berth}`;
          let status = 'Available';

          if ((r === 1 && col === 'A') || (r === 3 && col === 'B' && berth === 'U') || bookedSeatSet.has(seatId)) {
            status = 'Booked';
          }

          const lockKey = `${schedule.schedule_id}|${seatId}`;
          const storeLock = activeLocks.find((l) => l.seatId === seatId || l.lockKey === lockKey);
          const memLock = seatLocks.get(lockKey);
          const lock = storeLock || memLock;

          if (lock) {
            if (lock.expiresAt > now) {
              status = currentUserId && lock.userId === currentUserId ? 'Mine' : 'Held';
            } else {
              seatLocks.delete(lockKey);
            }
          }

          seats.push({
            seat_id: seatId,
            seat_number: seatId,
            seat_type: berth === 'L' ? 'Lower Berth' : 'Upper Berth',
            row_no: r,
            seat_status: status,
          });
        });
      });
    } else {
      const cols = is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
      cols.forEach((col) => {
        const seatId = `${r}${col}`;
        let status = 'Available';
        if ((r === 1 && col === 'A') || (r === 2 && col === 'C') || bookedSeatSet.has(seatId)) {
          status = 'Booked';
        }

        const lockKey = `${schedule.schedule_id}|${seatId}`;
        const storeLock = activeLocks.find((l) => l.seatId === seatId || l.lockKey === lockKey);
        const memLock = seatLocks.get(lockKey);
        const lock = storeLock || memLock;

        if (lock) {
          if (lock.expiresAt > now) {
            status = currentUserId && lock.userId === currentUserId ? 'Mine' : 'Held';
          } else {
            seatLocks.delete(lockKey);
          }
        }

        seats.push({
          seat_id: seatId,
          seat_number: seatId,
          seat_type: col === 'A' || col === cols[cols.length - 1] ? 'Window' : 'Aisle',
          row_no: r,
          seat_status: status,
        });
      });
    }
  }

  return {
    bus_category: schedule.category,
    seat_layout: schedule.seat_layout,
    total_seats: seats.length,
    ticket_price: schedule.ticket_price,
    seats,
  };
}

const controller = {
  setStore(storeInstance) {
    currentStore = storeInstance;
    seatLocks.clear();
    if (storeInstance && storeInstance.findUserByEmail) {
      storeInstance.findUserByEmail(demoUser.email).then((existing) => {
        if (!existing && storeInstance.createUser) {
          storeInstance.createUser(demoUser).catch(() => {});
        }
      }).catch(() => {});
    }
  },

  // GET /api/routes/popular
  popularRoutes: () => POPULAR_ROUTES,

  // GET /api/trips/search?from=&to=&date=&category=&layout=
  searchTrips(ctx) {
    const { from, to, category, layout, time } = ctx.query;
    let list = SCHEDULES;

    if (from) {
      const f = from.toLowerCase();
      list = list.filter((s) => s.from_city.toLowerCase() === f || (s.via && s.via.toLowerCase() === f));
    }
    if (to) {
      const t = to.toLowerCase();
      list = list.filter((s) => s.to_city.toLowerCase() === t || (s.via && s.via.toLowerCase() === t));
    }
    if (category && category !== 'Any') {
      const c = category.toLowerCase();
      list = list.filter((s) => s.category.toLowerCase() === c || (s.bus_type && s.bus_type.toLowerCase().includes(c)));
    }
    if (layout && layout !== 'Any') {
      list = list.filter((s) => s.seat_layout.toLowerCase() === layout.toLowerCase());
    }
    if (time && time !== 'Any') {
      const tm = time.toLowerCase();
      list = list.filter((s) => s.departure_time.toLowerCase().includes(tm));
    }

    if (list.length === 0 && (from || to)) {
      const src = from || 'Quetta';
      const dst = to || 'Karachi';
      list = [
        {
          schedule_id: `sch-${Date.now().toString().slice(-4)}`,
          operator: 'Al Munir Royal Coach',
          bus_name: `${src} to ${dst} Sleeper`,
          category: category && category !== 'Any' ? category : 'Sleeper',
          seat_layout: layout && layout !== 'Any' ? layout : '2x1',
          bus_type: category && category !== 'Any' ? category : 'Sleeper Bus',
          from_city: src,
          to_city: dst,
          via: 'Khuzdar',
          from_terminal: `${src} Main Terminal`,
          to_terminal: `${dst} Central Terminal`,
          departure_time: time && time !== 'Any' ? time : '07:30 AM',
          arrival_time: '06:30 PM',
          ticket_price: 4500,
          seats_available: 18,
          facilities: BUS_FACILITIES,
        },
      ];
    }

    return list;
  },

  // GET /api/trips/upcoming
  upcomingTrips: () => SCHEDULES,

  // GET /api/cars and GET /api/cars?start=&end=
  cars(ctx) {
    const { start, end } = ctx.query;
    return CARS.filter((car) => car.available !== false).map((car) => ({
      ...car,
      rental_start: start || null,
      rental_end: end || null,
    }));
  },

  // GET /api/trips/:scheduleId/seats
  async tripSeats(ctx) {
    const scheduleId = ctx.params.scheduleId;
    const travelDate = ctx.query && ctx.query.date ? ctx.query.date : todayPk();
    let schedule = SCHEDULES.find((s) => s.schedule_id === scheduleId);
    if (!schedule) {
      schedule = {
        schedule_id: scheduleId,
        operator: 'Al Munir Royal Coach',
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
    const authUser = getAuthUser(ctx);
    const map = await buildSeatMap(schedule, authUser ? authUser.id : null, travelDate);
    return {
      ...map,
      operator: schedule.operator,
      bus_name: schedule.bus_name,
      bus_type: schedule.bus_type,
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
    const authUser = getAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Please sign in to select seats');
    }
    const { scheduleId, seatId } = ctx.params;
    const cleanSeatId = String(seatId || '').trim().toUpperCase();
    const lockKey = `${scheduleId}|${cleanSeatId}`;
    const now = Date.now();
    const existing = seatLocks.get(lockKey);

    if (existing && existing.expiresAt > now && existing.userId !== authUser.id) {
      throw conflict('This seat is currently held by another passenger. Please choose another seat.');
    }

    const travelDateRaw = (ctx.query && ctx.query.date) || (ctx.body && ctx.body.date) || '';
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(travelDateRaw).trim()) ? String(travelDateRaw).trim() : todayPk();
    const slotKey = `bus_${scheduleId}_${dateKey}`;

    if (currentStore && currentStore.takenSeats) {
      try {
        const booked = (await currentStore.takenSeats(slotKey)).map((s) => String(s).trim().toUpperCase());
        if (booked.includes(cleanSeatId)) {
          throw conflict('This seat has already been booked for this departure.');
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
      }
    }

    if (currentStore && currentStore.getSeatLocks) {
      try {
        const storeLocks = await currentStore.getSeatLocks(scheduleId);
        const clash = storeLocks.find(
          (l) => String(l.seatId).toUpperCase() === cleanSeatId && l.expiresAt > now && String(l.userId) !== String(authUser.id),
        );
        if (clash) {
          throw conflict('This seat is currently held by another passenger. Please choose another seat.');
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
      }
    }

    const expiresAt = now + 10 * 60 * 1000; // 10 minutes
    seatLocks.set(lockKey, { userId: authUser.id, expiresAt });

    if (currentStore && currentStore.lockSeat) {
      const ok = await currentStore.lockSeat({ lockKey, scheduleId, seatId: cleanSeatId, userId: authUser.id, expiresAt });
      if (!ok) {
        seatLocks.delete(lockKey);
        throw conflict('This seat is currently held by another passenger. Please choose another seat.');
      }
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
    const authUser = getAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Authentication required');
    }
    const { scheduleId, seatId } = ctx.params;
    const cleanSeatId = String(seatId || '').trim().toUpperCase();
    const lockKey = `${scheduleId}|${cleanSeatId}`;
    const existing = seatLocks.get(lockKey);
    if (existing && existing.userId === authUser.id) {
      seatLocks.delete(lockKey);
    }

    if (currentStore && currentStore.unlockSeat) {
      try {
        await currentStore.unlockSeat(lockKey, authUser.id);
      } catch {
        // ignore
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

    let schedule = SCHEDULES.find((s) => s.schedule_id === scheduleId);
    if (!schedule && currentStore && typeof currentStore.getSchedule === 'function') {
      try {
        schedule = await currentStore.getSchedule(scheduleId);
      } catch {
        schedule = null;
      }
    }
    if (!schedule && /^sch-\d{4}$/i.test(scheduleId)) {
      schedule = { ...SCHEDULES[0], schedule_id: scheduleId };
    }
    if (!schedule) {
      throw notFound('Selected bus schedule was not found');
    }

    // Build valid seat layout set for this schedule
    const validSeats = new Set();
    const isSleeper = schedule.category === 'Sleeper';
    const is2x1 = schedule.seat_layout === '2x1';
    const rowsCount = isSleeper ? 6 : 8;
    const cols = is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
    for (let r = 1; r <= rowsCount; r++) {
      for (const col of cols) {
        if (isSleeper) {
          validSeats.add(`${r}${col}-L`);
          validSeats.add(`${r}${col}-U`);
        } else {
          validSeats.add(`${r}${col}`);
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
      if (!validSeats.has(seatId)) {
        throw badRequest(`Seat "${seatId}" is invalid for this bus (${schedule.category} ${schedule.seat_layout})`);
      }
      if (seenSeats.has(seatId)) {
        throw badRequest(`Duplicate seat "${seatId}" selected in the same booking`);
      }
      seenSeats.add(seatId);
      normalizedPassengers.push({
        seatId,
        name,
        cnic,
        phone: p.phone ? String(p.phone).trim() : '',
        email: p.email ? String(p.email).trim() : '',
      });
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
    const heldByOther = normalizedPassengers
      .map((p) => p.seatId)
      .filter((seatId) => {
        const lock = seatLocks.get(`${schedule.schedule_id}|${seatId}`);
        return lock && lock.expiresAt > nowMs && (!requesterId || String(lock.userId) !== requesterId);
      });
    if (heldByOther.length) {
      throw conflict('One or more selected seats are currently held by another passenger', { unavailable: heldByOther });
    }

    const unitPrice = Number(schedule.ticket_price) || 4000;
    const totalAmount = unitPrice * normalizedPassengers.length;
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
      idempotencyKey: cleanIdempKey,
      operatorId: schedule.operator || 'Al Munir',
      operatorName: schedule.operator || 'Al Munir Royal Coach',
      from: schedule.from_city,
      from_city: schedule.from_city,
      to: schedule.to_city,
      to_city: schedule.to_city,
      via: schedule.via || 'Khuzdar',
      date: dateStr,
      travel_date: dateStr,
      time: schedule.departure_time,
      departure_time: schedule.departure_time,
      classLabel: `${schedule.bus_type || schedule.category} · ${schedule.seat_layout}`,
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
      items: normalizedPassengers.map((p) => ({
        passenger_name: p.name,
        cnic: p.cnic,
        seat_number: p.seatId,
        seat_type: p.seatId.includes('-U') ? 'Upper Berth' : (p.seatId.includes('-L') ? 'Lower Berth' : 'Seater'),
        source_city: schedule.from_city,
        destination_city: schedule.to_city,
        departure_time: schedule.departure_time,
        price: unitPrice,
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
        // Direct in-memory fallback when no store is attached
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
      if (err instanceof HttpError) throw err;
      throw new HttpError(500, 'Unable to save bus booking right now. Please try again shortly.');
    }

    // Release locks for this user now that seats are committed
    normalizedSeats.forEach((seatId) => {
      const lockKey = `${schedule.schedule_id}|${seatId}`;
      seatLocks.delete(lockKey);
      if (currentStore && currentStore.unlockSeat) {
        currentStore.unlockSeat(lockKey, authUser ? authUser.id : null).catch(() => {});
      }
    });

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
    const car = CARS.find((c) => c.car_id === carId || c.model === carId) || CARS[0];
    const travelDate = date || todayPk();
    const selectedRoute = (route || 'Khuzdar').toLowerCase();
    const isSukkur = selectedRoute.includes('sukkur');
    const slotKey = `car_${car.car_id}_${isSukkur ? 'sukkur' : 'khuzdar'}_${travelDate}`;

    let bookedSeats = [];
    if (currentStore && currentStore.takenSeats) {
      try {
        bookedSeats = (await currentStore.takenSeats(slotKey)).map(Number);
      } catch {
        bookedSeats = [];
      }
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
    const {
      carId,
      carType,
      route,
      from,
      to,
      travelDate,
      startDate,
      endDate,
      seatType, // 'front', 'back', 'complete'
      seats: requestedSeats,
      isCompleteCar,
      passengers,
      passengerName,
      passengerCnic,
      passengerPhone,
      paymentMethod,
      transactionId,
    } = ctx.body || {};

    const car = CARS.find((c) => c.car_id === carId || c.model === carId || c.model === carType) || CARS[0];
    const carModelName = car.model;

    const rawRoute = route || (to ? `${from || 'Quetta'} - ${to}` : 'Quetta - Khuzdar');
    const isSukkur = rawRoute.toLowerCase().includes('sukkur');
    const selectedRoute = isSukkur ? 'Quetta ⇄ Sukkur' : 'Quetta ⇄ Khuzdar';
    const date = travelDate || startDate || todayPk();

    // Determine seat numbers: 1 is Front Seat, 2, 3, 4 are Back Seats
    let seatList = [];
    if (isCompleteCar || seatType === 'complete') {
      seatList = [1, 2, 3, 4];
    } else if (Array.isArray(requestedSeats) && requestedSeats.length > 0) {
      seatList = requestedSeats.map(Number).filter((n) => n >= 1 && n <= 4);
    } else if (seatType === 'front') {
      seatList = [1];
    } else {
      seatList = [2]; // Default back seat
    }

    if (seatList.length === 0) seatList = [1];

    // Check availability: Do not allow customers to book already reserved seats!
    const slotKey = `car_${car.car_id}_${isSukkur ? 'sukkur' : 'khuzdar'}_${date}`;
    let taken = [];
    if (currentStore && currentStore.takenSeats) {
      try {
        taken = (await currentStore.takenSeats(slotKey)).map(Number);
      } catch {
        taken = [];
      }
    }
    const clash = seatList.filter((s) => taken.includes(s));
    if (clash.length > 0) {
      throw conflict(`Seat(s) ${clash.map((s) => (s === 1 ? 'Front Seat' : `Back Seat (${s})`)).join(', ')} already reserved for this date. Please choose another seat.`);
    }

    // Fares:
    // Khuzdar Route: Front Seat: PKR 8,500; Back Seat: PKR 7,500; Complete Car: PKR 30,000
    // Sukkur Route: Front Seat: PKR 11,000; Back Seat: PKR 10,000; Complete Car: PKR 40,000
    let totalFare = 0;
    if (seatList.length === 4 || isCompleteCar || seatType === 'complete') {
      totalFare = isSukkur ? 40000 : 30000;
    } else {
      for (const s of seatList) {
        if (s === 1) {
          totalFare += isSukkur ? 11000 : 8500;
        } else {
          totalFare += isSukkur ? 10000 : 7500;
        }
      }
    }

    const authUser = await resolveAuthUser(ctx);
    const suppliedPhone = String(passengerPhone || (Array.isArray(passengers) && passengers[0] && passengers[0].phone) || (authUser && authUser.phone) || '').trim();
    if (suppliedPhone && !isValidPkPhone(suppliedPhone)) {
      throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567)');
    }
    const finalCarPhone = suppliedPhone || '0300-1234567';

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
      transactionId: transactionId || null,
      transaction_id: transactionId || null,
      amount: { base: totalFare, serviceFee: 0, total: totalFare },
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

    if (currentStore && currentStore.createBooking) {
      await currentStore.createBooking({ booking: bookingRecord, slotKey });
    } else {
      portalBookings.unshift(bookingRecord);
    }

    return {
      status: 201,
      body: {
        bookingRef,
        ticketNumber,
        totalAmount: totalFare,
        status: 'Pending Verification',
        booking_status: 'Pending Verification',
        paymentVerified: false,
        downloadable: false,
        seats: seatList,
        carModel: carModelName,
        route: selectedRoute,
        travelDate: date,
        departureTime: 'Departure when fully booked',
        sourceCity: 'Quetta',
        destinationCity: isSukkur ? 'Sukkur' : 'Khuzdar',
        luggageAllowance: 'One luggage item per passenger',
        paymentMethod: paymentMethod || 'EasyPaisa',
        transactionId: transactionId || null,
      },
    };
  },

  // GET /api/bookings/find?reference=
  // Public reference lookup MUST NEVER expose private passenger details or allow ticket downloads.
  async findBookings(ctx) {
    const { reference } = ctx.query;
    const refClean = String(reference || '').trim().toUpperCase();
    if (!refClean) {
      throw badRequest('Please enter a valid booking reference number.');
    }

    const authUser = await resolveAuthUser(ctx);

    let all = portalBookings;
    if (currentStore && currentStore.listBookings) {
      try {
        all = await currentStore.listBookings(500);
      } catch {
        all = portalBookings;
      }
    }

    const matches = all.filter((b) => {
      const bRef = String(b.booking_ref || b.id || '').toUpperCase();
      return bRef === refClean;
    });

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

    let all = portalBookings;
    if (currentStore && currentStore.listBookings) {
      try {
        all = await currentStore.listBookings(500);
      } catch {
        all = portalBookings;
      }
    }

    return all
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

    let booking = portalBookings.find((b) => (b.ticket_number === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber));
    if (!booking && currentStore && currentStore.listBookings) {
      const all = await currentStore.listBookings();
      booking = all.find((b) => b.ticket_number === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber);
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
    const cancellation_fee = Math.round(original_amount * 0.10); // 10% fee
    const refund_amount = original_amount - cancellation_fee;

    booking.ticket_status = 'Cancelled';
    booking.booking_status = 'Cancelled';
    booking.status = 'Cancelled';
    booking.cancellation_reason = reason || 'Customer requested';
    booking.cancellation_fee = cancellation_fee;
    booking.refund_amount = refund_amount;

    if (currentStore && currentStore.cancelBooking) {
      try {
        await currentStore.cancelBooking(booking.id, new Date().toISOString());
      } catch {
        // ignore
      }
    }

    return {
      ticket_number: booking.ticket_number || booking.id,
      original_amount,
      cancellation_fee,
      refund_amount,
      message: 'Ticket cancelled successfully. 10% cancellation fee deducted.',
    };
  },

  // POST /api/auth/register
  async register(ctx) {
    const { name, email, password, phone, cnic, currentAddress } = ctx.body || {};
    if (!name || name.trim().length < 2) throw badRequest('Name must be at least 2 characters');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw badRequest('Valid email is required');
    if (!password || password.length < 8) throw badRequest('Password must be at least 8 characters');
    if (!phone || phone.trim().length < 7) throw badRequest('Phone number is required');

    const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
    if (!cnic || !cnicRegex.test(cnic.trim())) {
      throw badRequest('Invalid CNIC format. Required: 12345-1234567-1');
    }

    const emailClean = email.trim().toLowerCase();
    const cnicClean = cnic.trim();

    if (users.some((u) => u.email.toLowerCase() === emailClean)) {
      throw conflict('An account with this email already exists. Please log in.');
    }

    if (currentStore && currentStore.findUserByEmail) {
      try {
        const existing = await currentStore.findUserByEmail(emailClean);
        if (existing) throw conflict('An account with this email already exists. Please log in.');
      } catch (err) {
        if (err.status === 409) throw err;
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
    const user = {
      id: `usr-${crypto.randomBytes(12).toString('hex')}`,
      name: name.trim(),
      email: emailClean,
      passwordHash: hash,
      phone: phone.trim(),
      cnic: cnicClean,
      currentAddress: (currentAddress || '').trim(),
      createdAt: new Date().toISOString(),
    };

    if (currentStore && currentStore.createUser) {
      try {
        await currentStore.createUser(user);
      } catch {
        // ignore
      }
    }

    users.push(user);
    const token = issueCustomerToken(user);
    return {
      status: 201,
      body: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          cnic: user.cnic,
          currentAddress: user.currentAddress,
        },
      },
    };
  },

  // POST /api/auth/login
  async login(ctx) {
    const { email, password } = ctx.body || {};
    if (!email || !password) throw badRequest('Email and password are required');

    const emailClean = email.trim().toLowerCase();
    let user = users.find((u) => u.email.toLowerCase() === emailClean);

    if (!user && currentStore && currentStore.findUserByEmail) {
      try {
        user = await currentStore.findUserByEmail(emailClean);
        if (user) users.push(user);
      } catch {
        // ignore
      }
    }

    if (!user) {
      if (currentTicketAccess) {
        await currentTicketAccess.recordAudit({
          eventType: 'AUTH_LOGIN_FAILED',
          actorType: 'customer',
          actorId: emailClean,
          details: { reason: 'user_not_found' },
        });
      }
      throw unauthorized('Incorrect email or password');
    }

    const [salt, hash] = user.passwordHash.split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      if (currentTicketAccess) {
        await currentTicketAccess.recordAudit({
          eventType: 'AUTH_LOGIN_FAILED',
          actorType: 'customer',
          actorId: emailClean,
          details: { reason: 'bad_password' },
        });
      }
      throw unauthorized('Incorrect email or password');
    }

    if (currentTicketAccess) {
      await currentTicketAccess.recordAudit({
        eventType: 'AUTH_LOGIN_SUCCESS',
        actorType: 'customer',
        actorId: emailClean,
        details: { userId: user.id },
      });
    }

    const token = issueCustomerToken(user);
    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        cnic: user.cnic,
        currentAddress: user.currentAddress,
      },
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
