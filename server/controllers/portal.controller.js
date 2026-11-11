'use strict';

const crypto = require('crypto');
const config = require('../config');
const { badRequest, unauthorized, notFound, conflict } = require('../utils/errors');

// In-memory cache & fallback store
const users = [];
const seatLocks = new Map(); // key: `${scheduleId}|${seatId}` -> { userId, expiresAt }
const portalBookings = [];
let currentStore = null;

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
    return payload.exp > Date.now() ? payload : null;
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

// 2D Cars dataset
const CARS = [
  {
    car_id: 'car-1',
    model: 'Toyota Corolla GLi',
    type: 'Sedan (AC)',
    seats: 4,
    daily_rate: 5500,
    image_2d_url: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=600&q=80',
    features: ['Chilled AC', 'Fuel Efficient', 'Spacious Trunk', 'Experienced Chauffeur'],
    available: true,
  },
  {
    car_id: 'car-2',
    model: 'Honda Civic Oriel',
    type: 'Executive Sedan',
    seats: 4,
    daily_rate: 8500,
    image_2d_url: 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?auto=format&fit=crop&w=600&q=80',
    features: ['Sunroof', 'Leather Interior', 'Smooth Highway Ride', 'Bluetooth Audio'],
    available: true,
  },
  {
    car_id: 'car-3',
    model: 'Toyota Fortuner 4x4',
    type: 'SUV / 4WD',
    seats: 7,
    daily_rate: 16500,
    image_2d_url: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=600&q=80',
    features: ['All-Terrain 4WD', '7 Passenger Seating', 'Dual AC', 'Mountain Ready'],
    available: true,
  },
  {
    car_id: 'car-4',
    model: 'Toyota Hiace Grand Cabin',
    type: 'Passenger Van',
    seats: 14,
    daily_rate: 14000,
    image_2d_url: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80',
    features: ['High Roof Comfort', '14 Seats', 'Family & Group Tours', 'Large Luggage Boot'],
    available: true,
  },
  {
    car_id: 'car-5',
    model: 'Suzuki Alto VXR',
    type: 'Economy Hatchback',
    seats: 4,
    daily_rate: 3500,
    image_2d_url: 'https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?auto=format&fit=crop&w=600&q=80',
    features: ['Economical Choice', 'City Driving', 'Chilled AC', 'Light Travel'],
    available: true,
  },
];

// Popular routes
const POPULAR_ROUTES = [
  { id: 'r1', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Sleeper', layout: '2x1', price: 4000, operator: 'Al Munir', departure_time: '07:30 AM', image: '/assets/images/al-munir.jpg' },
  { id: 'r2', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Sleeper', layout: '2x1', price: 4000, operator: 'Al Munir', departure_time: '04:30 PM', image: '/assets/images/al-munir.jpg' },
  { id: 'r3', from: 'Quetta', to: 'Karachi', via: 'Khuzdar', category: 'Seater', layout: '2x2', price: 3000, operator: 'Shandar Daiwoo', departure_time: '07:30 AM', image: '/assets/images/shandar-daiwoo.jpg' },
  { id: 'r4', from: 'Karachi', to: 'Quetta', via: 'Khuzdar', category: 'Seater', layout: '2x2', price: 2000, operator: 'Shandar Daiwoo', departure_time: '04:30 PM', image: '/assets/images/shandar-daiwoo.jpg' },
  { id: 'r5', from: 'Quetta', to: 'Lahore', via: 'Multan', category: 'Sleeper', layout: '2x1', price: 5500, operator: 'Faisal Movers', departure_time: '06:00 PM', image: '/assets/images/al-munir.jpg' },
  { id: 'r6', from: 'Lahore', to: 'Islamabad', via: 'Motorway M-2', category: 'Seater', layout: '2x2', price: 1800, operator: 'Daewoo Express', departure_time: '09:00 AM', image: '/assets/images/shandar-daiwoo.jpg' },
  { id: 'r7', from: 'Islamabad', to: 'Lahore', via: 'Motorway M-2', category: 'Seater', layout: '2x1', price: 2200, operator: 'Daewoo Express', departure_time: '03:00 PM', image: '/assets/images/shandar-daiwoo.jpg' },
  { id: 'r8', from: 'Karachi', to: 'Islamabad', via: 'Sukkur · Multan', category: 'Sleeper', layout: '2x1', price: 7500, operator: 'Faisal Movers', departure_time: '05:00 PM', image: '/assets/images/al-munir.jpg' },
];

// Schedules template pool
const SCHEDULES = [
  {
    schedule_id: 'sch-101',
    operator: 'Al Munir Executive',
    bus_name: 'Al Munir Royal Sleeper',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'Luxury AC Sleeper',
    from_city: 'Quetta',
    to_city: 'Karachi',
    from_terminal: 'Saryab Road Terminal, Quetta',
    to_terminal: 'Cantt Station Terminal, Karachi',
    departure_time: '07:30 AM',
    arrival_time: '06:30 PM',
    ticket_price: 4500,
    seats_available: 16,
  },
  {
    schedule_id: 'sch-102',
    operator: 'Al Munir Executive',
    bus_name: 'Al Munir Night Sleeper',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'VIP AC Sleeper',
    from_city: 'Quetta',
    to_city: 'Karachi',
    from_terminal: 'Zarghoon Road Terminal, Quetta',
    to_terminal: 'Sohrab Goth Terminal, Karachi',
    departure_time: '04:30 PM',
    arrival_time: '04:00 AM',
    ticket_price: 5000,
    seats_available: 12,
  },
  {
    schedule_id: 'sch-103',
    operator: 'Shandar Daiwoo',
    bus_name: 'Shandar Business 2x2',
    category: 'Seater',
    seat_layout: '2x2',
    bus_type: 'Super Executive AC',
    from_city: 'Quetta',
    to_city: 'Karachi',
    from_terminal: 'Saryab Road Terminal, Quetta',
    to_terminal: 'Saddar Terminal, Karachi',
    departure_time: '08:00 AM',
    arrival_time: '07:00 PM',
    ticket_price: 3200,
    seats_available: 24,
  },
  {
    schedule_id: 'sch-104',
    operator: 'Shandar Daiwoo',
    bus_name: 'Shandar Prime 2x1',
    category: 'Seater',
    seat_layout: '2x1',
    bus_type: 'Business Class 2/1',
    from_city: 'Karachi',
    to_city: 'Quetta',
    from_terminal: 'Sohrab Goth Terminal, Karachi',
    to_terminal: 'Zarghoon Road Terminal, Quetta',
    departure_time: '07:30 AM',
    arrival_time: '06:30 PM',
    ticket_price: 3500,
    seats_available: 18,
  },
  {
    schedule_id: 'sch-105',
    operator: 'Faisal Movers',
    bus_name: 'FM Business Sleeper',
    category: 'Sleeper',
    seat_layout: '2x1',
    bus_type: 'Titanium Sleeper',
    from_city: 'Quetta',
    to_city: 'Lahore',
    from_terminal: 'Zarghoon Road Terminal, Quetta',
    to_terminal: 'Thokar Niaz Baig Terminal, Lahore',
    departure_time: '06:00 PM',
    arrival_time: '11:00 AM',
    ticket_price: 5800,
    seats_available: 14,
  },
  {
    schedule_id: 'sch-106',
    operator: 'Daewoo Express',
    bus_name: 'Daewoo Gold 2x2',
    category: 'Seater',
    seat_layout: '2x2',
    bus_type: 'Gold Class AC',
    from_city: 'Lahore',
    to_city: 'Islamabad',
    from_terminal: 'Kalma Chowk Terminal, Lahore',
    to_terminal: 'Faizabad Terminal, Islamabad',
    departure_time: '09:00 AM',
    arrival_time: '01:30 PM',
    ticket_price: 1850,
    seats_available: 28,
  },
  {
    schedule_id: 'sch-107',
    operator: 'Daewoo Express',
    bus_name: 'Daewoo Premium 2x1',
    category: 'Seater',
    seat_layout: '2x1',
    bus_type: 'Executive Plus 2/1',
    from_city: 'Islamabad',
    to_city: 'Lahore',
    from_terminal: 'Faizabad Terminal, Islamabad',
    to_terminal: 'Thokar Niaz Baig, Lahore',
    departure_time: '03:00 PM',
    arrival_time: '07:30 PM',
    ticket_price: 2200,
    seats_available: 20,
  },
  {
    schedule_id: 'sch-108',
    operator: 'Faisal Movers',
    bus_name: 'FM Super Luxury 2x2',
    category: 'Seater',
    seat_layout: '2x2',
    bus_type: 'Executive Standard',
    from_city: 'Karachi',
    to_city: 'Islamabad',
    from_terminal: 'MA Jinnah Road Terminal, Karachi',
    to_terminal: 'Faizabad Terminal, Islamabad',
    departure_time: '05:00 PM',
    arrival_time: '02:00 PM',
    ticket_price: 6500,
    seats_available: 22,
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

// Seed sample demo booking
portalBookings.push({
  id: 'ET-729401',
  booking_ref: 'ET-729401',
  booking_type: 'bus',
  type: 'bus',
  status: 'Confirmed',
  booking_status: 'Confirmed',
  total_amount: 9000,
  created_at: new Date(Date.now() - 3600000 * 5).toISOString(),
  createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  ticketNumber: 'TKT-2026-88192',
  ticket_number: 'TKT-2026-88192',
  ticket_status: 'Active',
  minutes_to_departure: 720,
  userId: demoUser.id,
  user_id: demoUser.id,
  email: demoUser.email,
  from: 'Quetta',
  to: 'Karachi',
  seats: ['2A-L', '2B-L'],
  passengers: [
    { name: 'Ahmed Khan', cnic: '12345-1234567-1', phone: '0300-1234567' },
    { name: 'Hamza Khan', cnic: '12345-1234567-2', phone: '0300-1234567' },
  ],
  amount: { base: 9000, serviceFee: 0, total: 9000 },
  items: [
    { passenger_name: 'Ahmed Khan', seat_number: '2A-L', seat_type: 'Lower Berth', source_city: 'Quetta', destination_city: 'Karachi', departure_time: '07:30 AM', price: 4500 },
    { passenger_name: 'Hamza Khan', seat_number: '2B-L', seat_type: 'Lower Berth', source_city: 'Quetta', destination_city: 'Karachi', departure_time: '07:30 AM', price: 4500 },
  ],
});

// Generates the seats layout dynamically according to category and layout rules
async function buildSeatMap(schedule, currentUserId) {
  const seats = [];
  const now = Date.now();
  const isSleeper = schedule.category === 'Sleeper';
  const is2x1 = schedule.seat_layout === '2x1';

  // Read locks from store or map
  let activeLocks = [];
  if (currentStore && currentStore.getSeatLocks) {
    try {
      activeLocks = await currentStore.getSeatLocks(schedule.schedule_id);
    } catch {
      activeLocks = [];
    }
  }

  // Also read already booked seats from store bookings
  const bookedSeatSet = new Set();
  try {
    if (currentStore && currentStore.listBookings) {
      const allBookings = await currentStore.listBookings();
      for (const b of allBookings) {
        if (b.status === 'Confirmed' && Array.isArray(b.seats)) {
          // Check if booking matches this schedule or operator
          if (b.operatorId === schedule.operator || b.operatorName === schedule.operator || b.from === schedule.from_city) {
            b.seats.forEach((s) => bookedSeatSet.add(String(s)));
          }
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
    const { from, to, category, layout } = ctx.query;
    let list = SCHEDULES;

    if (from) {
      list = list.filter((s) => s.from_city.toLowerCase() === from.toLowerCase());
    }
    if (to) {
      list = list.filter((s) => s.to_city.toLowerCase() === to.toLowerCase());
    }
    if (category && category !== 'Any') {
      list = list.filter((s) => s.category.toLowerCase() === category.toLowerCase());
    }
    if (layout && layout !== 'Any') {
      list = list.filter((s) => s.seat_layout.toLowerCase() === layout.toLowerCase());
    }

    if (list.length === 0 && (from || to)) {
      const src = from || 'Quetta';
      const dst = to || 'Karachi';
      list = [
        {
          schedule_id: `sch-${Date.now().toString().slice(-4)}`,
          operator: 'Al Munir Executive',
          bus_name: `${src} to ${dst} Express`,
          category: category && category !== 'Any' ? category : 'Sleeper',
          seat_layout: layout && layout !== 'Any' ? layout : '2x1',
          bus_type: 'Royal Super AC',
          from_city: src,
          to_city: dst,
          from_terminal: `${src} Main Terminal`,
          to_terminal: `${dst} Central Terminal`,
          departure_time: '08:00 AM',
          arrival_time: '07:00 PM',
          ticket_price: 4500,
          seats_available: 18,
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
    return CARS.map((car) => ({
      ...car,
      rental_start: start || null,
      rental_end: end || null,
    }));
  },

  // GET /api/trips/:scheduleId/seats
  async tripSeats(ctx) {
    const scheduleId = ctx.params.scheduleId;
    let schedule = SCHEDULES.find((s) => s.schedule_id === scheduleId);
    if (!schedule) {
      schedule = {
        schedule_id: scheduleId,
        operator: 'Al Munir Executive',
        bus_name: 'Luxury Executive',
        category: 'Sleeper',
        seat_layout: '2x1',
        bus_type: 'Super Executive Sleeper',
        ticket_price: 4500,
      };
    }
    const authUser = getAuthUser(ctx);
    return await buildSeatMap(schedule, authUser ? authUser.id : null);
  },

  // POST /api/trips/:scheduleId/seats/:seatId/lock
  async lockSeat(ctx) {
    const authUser = getAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Please sign in to select seats');
    }
    const { scheduleId, seatId } = ctx.params;
    const lockKey = `${scheduleId}|${seatId}`;
    const now = Date.now();
    const existing = seatLocks.get(lockKey);

    if (existing && existing.expiresAt > now && existing.userId !== authUser.id) {
      throw conflict('This seat is currently held by another passenger. Please choose another seat.');
    }

    const expiresAt = now + 10 * 60 * 1000; // 10 minutes
    seatLocks.set(lockKey, { userId: authUser.id, expiresAt });

    if (currentStore && currentStore.lockSeat) {
      try {
        await currentStore.lockSeat({ lockKey, scheduleId, seatId, userId: authUser.id, expiresAt });
      } catch {
        // ignore
      }
    }

    return {
      success: true,
      seatId,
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
    const lockKey = `${scheduleId}|${seatId}`;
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

    return { success: true, seatId, message: 'Seat lock released' };
  },

  // POST /api/bookings/bus
  async bookBus(ctx) {
    const { scheduleId, passengers, paymentMethod, transactionId } = ctx.body || {};
    if (!scheduleId) throw badRequest('scheduleId is required');
    if (!Array.isArray(passengers) || passengers.length === 0) {
      throw badRequest('Please provide at least one passenger');
    }
    if (passengers.length > 6) {
      throw badRequest('Maximum 6 seats allowed per booking');
    }

    const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      if (!p.name || p.name.trim().length < 2) {
        throw badRequest(`Passenger ${i + 1} name must be at least 2 characters`);
      }
      if (!p.cnic || !cnicRegex.test(p.cnic.trim())) {
        throw badRequest(`Passenger ${i + 1} CNIC is invalid. Required format: 12345-1234567-1`);
      }
    }

    const chosenPayment = paymentMethod || 'EasyPaisa';
    const schedule = SCHEDULES.find((s) => s.schedule_id === scheduleId) || SCHEDULES[0];
    const unitPrice = schedule.ticket_price || 4000;
    const totalAmount = unitPrice * passengers.length;

    const bookingRef = `ET-${crypto.randomInt(100000, 999999)}`;
    const ticketNumber = `TKT-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
    const authUser = getAuthUser(ctx);
    const nowIso = new Date().toISOString();

    const bookingRecord = {
      id: bookingRef,
      booking_ref: bookingRef,
      ticketNumber,
      ticket_number: ticketNumber,
      type: 'bus',
      booking_type: 'bus',
      status: 'Confirmed',
      booking_status: 'Confirmed',
      operatorId: schedule.operator || 'Al Munir',
      operatorName: schedule.operator || 'Al Munir Executive',
      from: schedule.from_city,
      from_city: schedule.from_city,
      to: schedule.to_city,
      to_city: schedule.to_city,
      via: schedule.via || 'Khuzdar',
      date: nowIso.slice(0, 10),
      travel_date: nowIso.slice(0, 10),
      time: schedule.departure_time,
      departure_time: schedule.departure_time,
      classLabel: `${schedule.category} · ${schedule.seat_layout}`,
      currentCity: schedule.from_city,
      current_city: schedule.from_city,
      pickup: null,
      seats: passengers.map((p) => p.seatId),
      passengers: passengers.map((p) => ({
        name: p.name.trim(),
        cnic: p.cnic.trim(),
        phone: p.phone || (authUser ? authUser.phone : '0300-1234567'),
        email: p.email || (authUser ? authUser.email : 'guest@easetraveling.pk'),
      })),
      paymentMethod: chosenPayment,
      payment_method: chosenPayment,
      transactionId: transactionId || null,
      transaction_id: transactionId || null,
      amount: { base: totalAmount, serviceFee: 0, total: totalAmount },
      base_amount: totalAmount,
      service_fee: 0,
      total_amount: totalAmount,
      userId: authUser ? authUser.id : null,
      user_id: authUser ? authUser.id : null,
      email: authUser ? authUser.email : (passengers[0].email || 'guest@easetraveling.pk'),
      user_email: authUser ? authUser.email : (passengers[0].email || 'guest@easetraveling.pk'),
      createdAt: nowIso,
      created_at: nowIso,
      ticket_status: 'Active',
      minutes_to_departure: 720,
      items: passengers.map((p) => ({
        passenger_name: p.name.trim(),
        cnic: p.cnic.trim(),
        seat_number: p.seatId,
        seat_type: p.seatId.includes('-U') ? 'Upper Berth' : (p.seatId.includes('-L') ? 'Lower Berth' : 'Seater'),
        source_city: schedule.from_city,
        destination_city: schedule.to_city,
        departure_time: schedule.departure_time,
        price: unitPrice,
      })),
    };

    // Save directly into the database
    if (currentStore && currentStore.createBooking) {
      const slotKey = `bus_${schedule.schedule_id}_${bookingRecord.date}`;
      try {
        await currentStore.createBooking({ booking: bookingRecord, slotKey });
      } catch (err) {
        if (err && err.status === 409) throw err;
      }
    }

    portalBookings.unshift(bookingRecord);

    // Release locks for this user
    passengers.forEach((p) => {
      const lockKey = `${scheduleId}|${p.seatId}`;
      seatLocks.delete(lockKey);
      if (currentStore && currentStore.unlockSeat) {
        currentStore.unlockSeat(lockKey, authUser ? authUser.id : null).catch(() => {});
      }
    });

    return {
      status: 201,
      body: {
        bookingRef,
        ticketNumber,
        totalAmount,
        seats: passengers.map((p) => p.seatId),
        departureTime: schedule.departure_time,
        sourceCity: schedule.from_city,
        destinationCity: schedule.to_city,
      },
    };
  },

  // POST /api/cars/book
  async bookCar(ctx) {
    const { carId, startDate, endDate, paymentMethod, transactionId } = ctx.body || {};
    if (!carId) throw badRequest('carId is required');
    if (!startDate || !endDate) throw badRequest('startDate and endDate are required');

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw badRequest('Invalid date range');
    }
    const diffMs = end.getTime() - start.getTime();
    const days = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

    const car = CARS.find((c) => c.car_id === carId);
    if (!car) throw notFound('Car not found');

    const totalAmount = days * car.daily_rate;
    const bookingRef = `CAR-${crypto.randomInt(100000, 999999)}`;
    const authUser = getAuthUser(ctx);
    const nowIso = new Date().toISOString();

    const bookingRecord = {
      id: bookingRef,
      booking_ref: bookingRef,
      ticketNumber: bookingRef,
      ticket_number: bookingRef,
      type: 'car',
      booking_type: 'car',
      status: 'Confirmed',
      booking_status: 'Confirmed',
      operatorId: 'car-rental-2d',
      operatorName: 'EaseTraveling 2D Car Rental',
      from: 'Quetta',
      from_city: 'Quetta',
      to: 'Karachi',
      to_city: 'Karachi',
      via: null,
      date: startDate,
      travel_date: startDate,
      time: '09:00 AM',
      departure_time: '09:00 AM',
      classLabel: car.model,
      currentCity: 'Quetta',
      current_city: 'Quetta',
      pickup: null,
      seats: [car.model],
      passengers: [
        {
          name: authUser ? authUser.name : 'Valued Customer',
          cnic: authUser ? authUser.cnic : '00000-0000000-0',
          phone: authUser ? authUser.phone : '0300-1234567',
        },
      ],
      paymentMethod: paymentMethod || 'Cash',
      payment_method: paymentMethod || 'Cash',
      transactionId: transactionId || null,
      transaction_id: transactionId || null,
      amount: { base: totalAmount, serviceFee: 0, total: totalAmount },
      base_amount: totalAmount,
      service_fee: 0,
      total_amount: totalAmount,
      userId: authUser ? authUser.id : null,
      user_id: authUser ? authUser.id : null,
      email: authUser ? authUser.email : 'guest@easetraveling.pk',
      user_email: authUser ? authUser.email : 'guest@easetraveling.pk',
      createdAt: nowIso,
      created_at: nowIso,
      ticket_status: 'Active',
      minutes_to_departure: 1440,
      items: [
        {
          passenger_name: authUser ? authUser.name : 'Valued Customer',
          car_model: car.model,
          rental_start_date: startDate,
          rental_end_date: endDate,
          price: totalAmount,
        },
      ],
    };

    if (currentStore && currentStore.createBooking) {
      const slotKey = `car_${carId}_${startDate}`;
      try {
        await currentStore.createBooking({ booking: bookingRecord, slotKey });
      } catch {
        // ignore
      }
    }

    portalBookings.unshift(bookingRecord);

    return {
      status: 201,
      body: {
        bookingRef,
        days,
        totalAmount,
        carModel: car.model,
        startDate,
        endDate,
        paymentMethod: paymentMethod || 'Cash',
      },
    };
  },

  // GET /api/bookings/find?reference=&email=
  async findBookings(ctx) {
    const { reference, email } = ctx.query;
    if (!reference && !email) {
      throw badRequest('Please enter a booking reference, ticket number, or email');
    }

    const refClean = String(reference || '').trim().toUpperCase();
    const emailClean = String(email || '').trim().toLowerCase();

    // Query database store
    let storeBookings = [];
    if (currentStore && currentStore.listBookings) {
      try {
        storeBookings = await currentStore.listBookings();
      } catch {
        storeBookings = [];
      }
    }

    // Merge storeBookings and portalBookings
    const seen = new Set();
    const all = [...portalBookings, ...storeBookings].filter((b) => {
      const key = b.id || b.booking_ref || b.ticket_number;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const matches = all.filter((b) => {
      const bRef = String(b.booking_ref || b.id || '').toUpperCase();
      const bTicket = String(b.ticket_number || b.ticketNumber || '').toUpperCase();
      const bEmail = String(b.email || b.user_email || '').toLowerCase();
      const matchRef = refClean && (bRef === refClean || bTicket === refClean);
      const matchEmail = emailClean && bEmail === emailClean;
      return matchRef || matchEmail;
    });

    if (matches.length === 0) {
      throw notFound('No booking found matching your details. Please verify your reference or email.');
    }

    return matches;
  },

  // GET /api/bookings/mine
  async mineBookings(ctx) {
    const authUser = getAuthUser(ctx);
    if (!authUser) {
      throw unauthorized('Please sign in to view your bookings');
    }

    let storeBookings = [];
    if (currentStore && currentStore.listBookings) {
      try {
        storeBookings = await currentStore.listBookings();
      } catch {
        storeBookings = [];
      }
    }

    const seen = new Set();
    const all = [...portalBookings, ...storeBookings].filter((b) => {
      const key = b.id || b.booking_ref || b.ticket_number;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const userEmail = (authUser.email || '').toLowerCase();
    return all.filter((b) => {
      const bUserId = b.user_id || b.userId;
      const bEmail = (b.email || b.user_email || '').toLowerCase();
      return bUserId === authUser.id || (userEmail && bEmail === userEmail);
    });
  },

  // POST /api/bookings/cancel
  async cancelTicket(ctx) {
    const { ticketNumber, reason } = ctx.body || {};
    if (!ticketNumber) throw badRequest('ticketNumber is required');

    let booking = portalBookings.find((b) => (b.ticket_number === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber));
    if (!booking && currentStore && currentStore.listBookings) {
      const all = await currentStore.listBookings();
      booking = all.find((b) => b.ticket_number === ticketNumber || b.booking_ref === ticketNumber || b.id === ticketNumber);
    }

    if (!booking) throw notFound('Booking not found');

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
      id: `usr-${crypto.randomUUID()}`,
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

    if (!user) throw unauthorized('Incorrect email or password');

    const [salt, hash] = user.passwordHash.split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      throw unauthorized('Incorrect email or password');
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

  SCHEDULES,
  CARS,
  POPULAR_ROUTES,
};

function createPortalController(storeInstance) {
  if (storeInstance) {
    controller.setStore(storeInstance);
  }
  return controller;
}

Object.assign(createPortalController, controller);
module.exports = createPortalController;
