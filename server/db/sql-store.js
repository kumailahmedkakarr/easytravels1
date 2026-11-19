'use strict';

/**
 * Store that talks to SQL databases (Supabase PostgreSQL in production, SQLite in tests, MySQL supported).
 * All SQL queries use `?` placeholders (translated to `$1, $2, ...` by postgres.js when needed)
 * and standard SQL operations so PostgreSQL, SQLite, and MySQL behave identically.
 */
const crypto = require('crypto');
const {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
  DatabaseSchemaError,
} = require('./errors');
const { HttpError, conflict, badRequest } = require('../utils/errors');
const { bookingRef, uid, shortUid } = require('../utils/ids');
const { phoneKey } = require('../utils/phone');
const { PERMISSION_KEYS, normalizePermissionsMap } = require('../utils/permissions');
const {
  DEFAULT_BUS_TYPES,
  DEFAULT_COMPANIES,
  DEFAULT_TERMINALS,
  DEFAULT_ROUTES,
  DEFAULT_SEAT_LAYOUTS,
  DEFAULT_BUSES,
  DEFAULT_SCHEDULES,
  DEFAULT_CARS,
  DEFAULT_SETTINGS,
  buildSeatsFromLayout,
} = require('../data/default-platform-seed');
const logger = require('../utils/logger');
const { invalidateCacheFor } = require('../utils/cache');

const clamp = (v, max) => (v == null ? null : String(v).trim().slice(0, max));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ticketRef = () => `TKT-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;
const safeJsonParse = (raw, fallback) => {
  if (raw == null || raw === '') return fallback;
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
};

function safeLogDbError(stage, err) {
  logger.error(`SQL store failure during ${stage}:`, {
    name: err && err.name ? err.name : 'Error',
    code: err && err.code ? err.code : null,
    constraint: err && err.constraint ? err.constraint : null,
    table: err && err.table ? err.table : null,
    column: err && err.column ? err.column : null,
  });
}

function sameSeatSet(a, b) {
  const s1 = [...(Array.isArray(a) ? a : [])].map((x) => String(x).trim().toUpperCase()).sort();
  const s2 = [...(Array.isArray(b) ? b : [])].map((x) => String(x).trim().toUpperCase()).sort();
  return s1.length > 0 && s1.length === s2.length && s1.every((v, i) => v === s2[i]);
}

function markIdempotentReplay(booking) {
  if (!booking) return booking;
  Object.defineProperty(booking, '_idempotentReplay', { value: true, enumerable: false, configurable: true });
  return booking;
}

const COLUMNS = `id, ticket_number, booking_type, status, operator_id, operator_name, company_id, bus_id, schedule_id, slot_key, idempotency_key,
  from_city, to_city, via, travel_date, dep_time, class_label, contact_name, contact_cnic, contact_phone, phone_key,
  current_city, pickup_lat, pickup_lng, seats, passengers, payment_method, transaction_id, base_amount, service_fee,
  total_amount, user_id, user_email, payment_verified, verified_at, verified_by, is_archived, created_at, cancelled_at`;
const ADMINS_COLS = 'id, name, email, password_hash, role, company, terminal, phone, status, created_at, updated_at';
const USERS_COLS = 'id, name, email, password_hash, phone, phone_key, cnic, current_address, status, created_at';
const SEAT_LOCK_COLS = 'lock_key, schedule_id, seat_id, user_id, expires_at';
const COMPANIES_COLS = 'id, name, type, phone, email, city_headquarters, address, logo_url, status, description, created_at, updated_at';
const TERMINALS_COLS = 'id, company_id, company, city, name, address, phone, status';
const BUS_TYPES_COLS = 'id, name, default_layout_type, default_rows, default_cols, description, is_system, status, created_at';
const ROUTES_COLS = 'id, company_id, mode, from_city, to_city, via, distance_km, estimated_duration, base_price, status, created_at';
const ROUTE_STOPS_COLS = 'id, route_id, stop_order, city_name, terminal_name, stopover_minutes, offset_minutes';
const BUSES_COLS = 'id, company_id, operator, bus_name, registration_number, model, type, total_seats, seat_layout_id, from_city, to_city, via, times, classes, facilities, description, image, maintenance_status, status, created_at, updated_at';
const SEAT_LAYOUTS_COLS = 'id, company_id, bus_id, name, bus_type, arrangement, rows_count, cols_count, aisle_after_cols, driver_position, door_position, has_upper_deck, config_json, created_at, updated_at';
const BUS_SEATS_COLS = 'id, layout_id, bus_id, seat_number, row_no, col_no, deck, category, position_type, fare_override, status, lock_reason, updated_by, updated_at';
const SCHEDULES_COLS = 'schedule_id, company_id, bus_id, seat_layout_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, category_fares, schedule_date, seats_available, status, created_at, updated_at';
const CARS_COLS = 'car_id, vehicle_id, model, type, seats, daily_rate, image_2d_url, features, fares, available, status';
const PAYMENTS_COLS = 'p.id, p.booking_id, p.company_id, p.method, p.transaction_ref, p.amount, p.currency, p.status, p.payment_status_note, p.verified_at, p.verified_by, p.created_at, p.updated_at';
const PAYMENT_SINGLE_COLS = 'id, booking_id, company_id, method, transaction_ref, amount, currency, status, payment_status_note, verified_at, verified_by, created_at, updated_at';
const OTP_COLS = 'id, booking_id, phone_key, otp_hash, otp_salt, expires_at, attempts, max_attempts, used_at, invalidated_at, created_at_ms, created_at, request_ip';
const AUDIT_COLS = 'id, event_type, actor_type, actor_id, company_id, entity_type, entity_id, booking_id, ip_address, details, created_at';

/** Database row -> object the website understands. */
function mapBooking(r) {
  if (!r) return null;
  const seats = safeJsonParse(r.seats, []);
  const passengers = safeJsonParse(r.passengers, []);
  const totalAmount = r.total_amount;
  const items = passengers.map((p, idx) => ({
    passenger_name: p.name,
    cnic: p.cnic,
    seat_number: seats[idx] !== undefined ? String(seats[idx]) : '-',
    seat_type: String(seats[idx] || '').includes('-U') ? 'Upper Berth' : (String(seats[idx] || '').includes('-L') ? 'Lower Berth' : 'Seater'),
    source_city: r.from_city,
    destination_city: r.to_city,
    departure_time: r.dep_time || '07:30 AM',
    price: Math.round(totalAmount / Math.max(1, seats.length)),
  }));

  return {
    id: r.id,
    booking_ref: r.id,
    ticketNumber: r.ticket_number || r.id,
    ticket_number: r.ticket_number || r.id,
    ticket_status: r.status,
    type: r.booking_type,
    booking_type: r.booking_type,
    status: r.status,
    booking_status: r.status,
    operatorId: r.operator_id,
    operatorName: r.operator_name,
    companyId: r.company_id || null,
    busId: r.bus_id || null,
    scheduleId: r.schedule_id || null,
    from: r.from_city,
    to: r.to_city,
    via: r.via,
    date: r.travel_date,
    travel_date: r.travel_date,
    time: r.dep_time,
    departure_time: r.dep_time,
    classLabel: r.class_label,
    currentCity: r.current_city,
    pickup: r.pickup_lat == null ? null : { lat: r.pickup_lat, lng: r.pickup_lng },
    seats,
    passengers,
    items,
    paymentMethod: r.payment_method,
    payment_method: r.payment_method,
    transactionId: r.transaction_id,
    transaction_id: r.transaction_id,
    contactPhone: r.contact_phone,
    contact_phone: r.contact_phone,
    amount: { base: r.base_amount, serviceFee: r.service_fee, total: r.total_amount },
    totalAmount: r.total_amount,
    total_amount: r.total_amount,
    userId: r.user_id,
    user_id: r.user_id,
    email: r.user_email || (passengers[0] && passengers[0].email) || 'guest@easetraveling.pk',
    paymentVerified: r.payment_verified === undefined ? (r.status === 'Confirmed' || r.status === 'Completed') : Boolean(Number(r.payment_verified)),
    payment_verified: r.payment_verified === undefined ? (r.status === 'Confirmed' || r.status === 'Completed') : Boolean(Number(r.payment_verified)),
    verifiedAt: r.verified_at || null,
    verifiedBy: r.verified_by || null,
    createdAt: r.created_at,
    created_at: r.created_at,
    cancelledAt: r.cancelled_at,
  };
}

const mapCompany = (r) => r && ({
  id: r.id,
  name: r.name,
  type: r.type,
  phone: r.phone || '',
  email: r.email || '',
  cityHeadquarters: r.city_headquarters || '',
  address: r.address || '',
  logoUrl: r.logo_url || '',
  status: r.status || 'Active',
  description: r.description || '',
  createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

const mapTerminal = (r) => r && ({
  id: r.id,
  companyId: r.company_id || null,
  company: r.company,
  city: r.city,
  name: r.name,
  address: r.address || '',
  phone: r.phone || '',
  status: r.status || 'Active',
});

const mapBusType = (r) => r && ({
  id: r.id,
  name: r.name,
  defaultLayoutType: r.default_layout_type || '2x2',
  defaultRows: Number(r.default_rows) || 8,
  defaultCols: Number(r.default_cols) || 4,
  description: r.description || '',
  isSystem: Number(r.is_system) === 1,
  status: r.status || 'Active',
  createdAt: r.created_at || null,
});

const mapBus = (r) => r && ({
  id: r.id,
  companyId: r.company_id || null,
  operator: r.operator,
  busName: r.bus_name || `${r.operator} ${r.type}`,
  registrationNumber: r.registration_number || '',
  model: r.model || '',
  type: r.type,
  totalSeats: Number(r.total_seats) || 32,
  seatLayoutId: r.seat_layout_id || null,
  from: r.from_city,
  to: r.to_city,
  via: r.via || 'Direct',
  times: safeJsonParse(r.times, ['07:30 AM', '04:30 PM']),
  classes: safeJsonParse(r.classes, [{ label: r.type, price: 4000 }]),
  facilities: safeJsonParse(r.facilities, []),
  description: r.description || '',
  image: r.image || '',
  maintenanceStatus: r.maintenance_status || 'Operational',
  status: r.status || 'Active',
  createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

const mapBusSeat = (r) => r && ({
  id: r.id,
  layoutId: r.layout_id,
  busId: r.bus_id || null,
  seatNumber: r.seat_number,
  rowNo: Number(r.row_no),
  colNo: Number(r.col_no),
  deck: r.deck || 'main',
  category: r.category || 'Standard',
  positionType: r.position_type || 'window',
  fareOverride: r.fare_override != null ? Number(r.fare_override) : null,
  status: r.status || 'Available',
  lockReason: r.lock_reason || null,
  updatedBy: r.updated_by || null,
  updatedAt: r.updated_at || null,
});

const mapSeatLayout = (r, seats = []) => r && ({
  id: r.id,
  companyId: r.company_id || null,
  busId: r.bus_id || null,
  name: r.name,
  busType: r.bus_type || 'Business Class',
  arrangement: r.arrangement || '2x2',
  rowsCount: Number(r.rows_count) || 8,
  colsCount: Number(r.cols_count) || 4,
  aisleAfterCols: safeJsonParse(r.aisle_after_cols, [2]),
  driverPosition: r.driver_position || 'left',
  doorPosition: r.door_position || 'left',
  hasUpperDeck: Boolean(Number(r.has_upper_deck)),
  config: safeJsonParse(r.config_json, {}),
  seats,
  createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

const mapSchedule = (r) => r && ({
  schedule_id: r.schedule_id,
  companyId: r.company_id || null,
  busId: r.bus_id || null,
  seatLayoutId: r.seat_layout_id || null,
  routeId: r.route_id || null,
  vehicleId: r.vehicle_id || null,
  operator: r.operator,
  bus_name: r.bus_name,
  category: r.category,
  seat_layout: r.seat_layout,
  bus_type: r.bus_type,
  from_city: r.from_city,
  to_city: r.to_city,
  via: r.via || 'Direct',
  from_terminal: r.from_terminal,
  to_terminal: r.to_terminal,
  departure_time: r.departure_time,
  arrival_time: r.arrival_time,
  ticket_price: Number(r.ticket_price) || 0,
  categoryFares: safeJsonParse(r.category_fares, {}),
  scheduleDate: r.schedule_date || 'daily',
  seats_available: Number(r.seats_available) || 0,
  status: r.status || 'Active',
  createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

const mapCar = (r) => r && ({
  car_id: r.car_id,
  vehicleId: r.vehicle_id || null,
  model: r.model,
  type: r.type,
  seats: Number(r.seats) || 4,
  daily_rate: Number(r.daily_rate) || 0,
  image_2d_url: r.image_2d_url || '/assets/images/cars/corolla-gli.webp',
  features: safeJsonParse(r.features, []),
  fares: safeJsonParse(r.fares, null),
  available: Boolean(Number(r.available)),
  status: r.status || 'Active',
});

const num = (v) => Number(v);

function createSqlStore(db) {
  const takenSeats = async (q, slotKey) => (await q.query('SELECT seat FROM booking_seats WHERE slot_key = ? AND is_active = 1', [slotKey])).map((r) => r.seat);
  const count = async (sql, params = []) => num((await db.query(sql, params))[0].n);

  let catalogSeedPromise = null;
  let catalogSeedDone = false;

  async function insertBatchIgnoreDuplicates(q, tableName, columns, rows, chunkSize = 30) {
    if (!rows.length) return;
    const placeholdersPerRow = `(${columns.map(() => '?').join(', ')})`;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const valuesSql = chunk.map(() => placeholdersPerRow).join(', ');
      const flatParams = [];
      for (const r of chunk) {
        for (const v of r) flatParams.push(v);
      }
      try {
        await q.execute(`INSERT INTO ${tableName} (${columns.join(', ')}) VALUES ${valuesSql}`, flatParams);
      } catch (err) {
        if (err instanceof DuplicateKeyError) {
          for (const r of chunk) {
            try {
              await q.execute(`INSERT INTO ${tableName} (${columns.join(', ')}) VALUES ${placeholdersPerRow}`, r);
            } catch (rowErr) {
              if (!(rowErr instanceof DuplicateKeyError)) throw rowErr;
            }
          }
        } else {
          throw err;
        }
      }
    }
  }

  async function runCatalogSeed() {
    if (catalogSeedDone) return;
    if (catalogSeedPromise) return catalogSeedPromise;

    const safeSeedQuery = async (tableName, sql) => {
      try {
        return await db.query(sql);
      } catch (err) {
        if (err instanceof DatabaseUnavailableError) throw err;
        safeLogDbError(`runCatalogSeed.select.${tableName}`, err);
        return null;
      }
    };

    const insertIgnoreDuplicate = async (sql, params) => {
      try {
        await db.execute(sql, params);
        return true;
      } catch (err) {
        if (err instanceof DuplicateKeyError) return false;
        throw err;
      }
    };

    catalogSeedPromise = (async () => {
      try {
        const nowIso = new Date().toISOString();

        const [
          btRows,
          compRows,
          termRows,
          routeRows,
          layoutRows,
          busRows,
          schedRows,
          carRows,
        ] = await Promise.all([
          safeSeedQuery('bus_types', 'SELECT id, name FROM bus_types'),
          safeSeedQuery('companies', 'SELECT id, name FROM companies'),
          safeSeedQuery('terminals', 'SELECT id, company, city, name FROM terminals'),
          safeSeedQuery('routes', 'SELECT id, mode, from_city, to_city FROM routes'),
          safeSeedQuery('bus_seat_layouts', 'SELECT id FROM bus_seat_layouts'),
          safeSeedQuery('buses', 'SELECT id FROM buses'),
          safeSeedQuery('schedules', 'SELECT schedule_id FROM schedules'),
          safeSeedQuery('cars', 'SELECT car_id FROM cars'),
        ]);

        if (Array.isArray(btRows)) {
          try {
            const btIds = new Set(btRows.map((r) => r.id));
            const btNames = new Set(btRows.map((r) => String(r.name || '').trim().toLowerCase()));
            for (const bt of DEFAULT_BUS_TYPES) {
              const k = bt.name.trim().toLowerCase();
              if (btIds.has(bt.id) || btNames.has(k)) continue;
              await insertIgnoreDuplicate(
                'INSERT INTO bus_types (id, name, default_layout_type, default_rows, default_cols, description, is_system, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [bt.id, bt.name, bt.defaultLayoutType, bt.defaultRows, bt.defaultCols, bt.description, bt.isSystem ? 1 : 0, bt.status, nowIso],
              );
              btIds.add(bt.id);
              btNames.add(k);
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.bus_types', err);
          }
        }

        const compIdByName = new Map((Array.isArray(compRows) ? compRows : []).map((r) => [String(r.name || '').trim().toLowerCase(), r.id]));
        if (Array.isArray(compRows)) {
          try {
            const compIds = new Set(compRows.map((r) => r.id));
            for (const c of DEFAULT_COMPANIES) {
              const k = c.name.trim().toLowerCase();
              if (compIds.has(c.id) || compIdByName.has(k)) continue;
              const ok = await insertIgnoreDuplicate(
                'INSERT INTO companies (id, name, type, phone, email, city_headquarters, address, logo_url, status, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [c.id, c.name, c.type, c.phone || null, c.email || null, c.cityHeadquarters, c.address || null, c.logoUrl || null, c.status, c.description || null, nowIso, nowIso],
              );
              if (ok) {
                compIds.add(c.id);
                compIdByName.set(k, c.id);
              }
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.companies', err);
          }
        }
        const resolveCompId = (defaultCompId, opName) => {
          const key = String(opName || '').trim().toLowerCase();
          if (key && compIdByName.has(key)) return compIdByName.get(key);
          return defaultCompId || null;
        };

        if (Array.isArray(termRows)) {
          try {
            const termIds = new Set(termRows.map((r) => r.id));
            const termKeys = new Set(
              termRows.map((r) => `${String(r.company || '').toLowerCase()}|${String(r.city || '').toLowerCase()}|${String(r.name || '').toLowerCase()}`),
            );
            for (const t of DEFAULT_TERMINALS) {
              const tk = `${t.company.toLowerCase()}|${t.city.toLowerCase()}|${t.name.toLowerCase()}`;
              if (termIds.has(t.id) || termKeys.has(tk)) continue;
              await insertIgnoreDuplicate(
                'INSERT INTO terminals (id, company_id, company, city, name, address, phone, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [t.id, resolveCompId(t.companyId, t.company), t.company, t.city, t.name, t.address || null, t.phone || null, t.status],
              );
              termIds.add(t.id);
              termKeys.add(tk);
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.terminals', err);
          }
        }

        const routeIdByCities = new Map(
          (Array.isArray(routeRows) ? routeRows : []).map((r) => [`${String(r.mode || 'bus').toLowerCase()}|${String(r.from_city || '').toLowerCase()}|${String(r.to_city || '').toLowerCase()}`, r.id]),
        );
        if (Array.isArray(routeRows)) {
          try {
            const routeIds = new Set(routeRows.map((r) => r.id));
            const stopRowsToInsert = [];
            for (const r of DEFAULT_ROUTES) {
              const rk = `${String(r.mode || 'bus').toLowerCase()}|${r.fromCity.toLowerCase()}|${r.toCity.toLowerCase()}`;
              if (routeIds.has(r.id) || routeIdByCities.has(rk)) continue;
              const compMatch = DEFAULT_COMPANIES.find((c) => c.id === r.companyId);
              const inserted = await insertIgnoreDuplicate(
                'INSERT INTO routes (id, company_id, mode, from_city, to_city, via, distance_km, estimated_duration, base_price, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [r.id, resolveCompId(r.companyId, compMatch && compMatch.name), r.mode, r.fromCity, r.toCity, r.via || null, r.distanceKm || null, r.estimatedDuration || null, r.basePrice || 0, r.status, nowIso],
              );
              if (inserted) {
                routeIds.add(r.id);
                routeIdByCities.set(rk, r.id);
                for (const st of r.stops || []) {
                  stopRowsToInsert.push([
                    st.id || shortUid('rs'), r.id, st.stopOrder, st.cityName, st.terminalName || null, st.stopoverMinutes || 0, st.offsetMinutes || 0,
                  ]);
                }
              }
            }
            if (stopRowsToInsert.length) {
              await insertBatchIgnoreDuplicates(
                db,
                'route_stops',
                ['id', 'route_id', 'stop_order', 'city_name', 'terminal_name', 'stopover_minutes', 'offset_minutes'],
                stopRowsToInsert,
              );
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.routes', err);
          }
        }

        if (Array.isArray(layoutRows)) {
          try {
            const layoutIds = new Set(layoutRows.map((r) => r.id));
            const seatRowsToInsert = [];
            for (const l of DEFAULT_SEAT_LAYOUTS) {
              if (layoutIds.has(l.id)) continue;
              const compMatch = DEFAULT_COMPANIES.find((c) => c.id === l.companyId);
              const inserted = await insertIgnoreDuplicate(
                `INSERT INTO bus_seat_layouts (id, company_id, bus_id, name, bus_type, arrangement, rows_count, cols_count, aisle_after_cols, driver_position, door_position, has_upper_deck, config_json, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  l.id, resolveCompId(l.companyId, compMatch && compMatch.name), l.busId || null, l.name, l.busType, l.arrangement,
                  l.rowsCount, l.colsCount, JSON.stringify(l.aisleAfterCols || [2]),
                  l.driverPosition || 'left', l.doorPosition || 'left', l.hasUpperDeck ? 1 : 0,
                  JSON.stringify(l.config || {}), nowIso, nowIso,
                ],
              );
              if (inserted) {
                layoutIds.add(l.id);
                for (const s of l.seats || []) {
                  seatRowsToInsert.push([
                    s.id, l.id, l.busId || null, s.seatNumber, s.rowNo, s.colNo, s.deck || 'main',
                    s.category || 'Standard', s.positionType || 'window', s.fareOverride ?? null,
                    s.status || 'Available', s.lockReason || null, 'system', nowIso,
                  ]);
                }
              }
            }
            if (seatRowsToInsert.length) {
              await insertBatchIgnoreDuplicates(
                db,
                'bus_seats',
                ['id', 'layout_id', 'bus_id', 'seat_number', 'row_no', 'col_no', 'deck', 'category', 'position_type', 'fare_override', 'status', 'lock_reason', 'updated_by', 'updated_at'],
                seatRowsToInsert,
              );
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.seat_layouts', err);
          }
        }

        if (Array.isArray(busRows)) {
          try {
            const busIds = new Set(busRows.map((r) => r.id));
            for (const b of DEFAULT_BUSES) {
              if (busIds.has(b.id)) continue;
              await insertIgnoreDuplicate(
                `INSERT INTO buses (id, company_id, operator, bus_name, registration_number, model, type, total_seats, seat_layout_id, from_city, to_city, via, times, classes, facilities, description, image, maintenance_status, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  b.id, resolveCompId(b.companyId, b.operator), b.operator, b.busName, b.registrationNumber, b.model, b.type,
                  b.totalSeats, b.seatLayoutId, b.from, b.to, b.via || null, JSON.stringify(b.times || []),
                  JSON.stringify(b.classes || []), JSON.stringify(b.facilities || []), b.description || null,
                  b.image || null, b.maintenanceStatus || 'Operational', b.status || 'Active', nowIso, nowIso,
                ],
              );
              busIds.add(b.id);
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.buses', err);
          }
        }

        if (Array.isArray(schedRows)) {
          try {
            const scheduleIds = new Set(schedRows.map((r) => r.schedule_id));
            for (const s of DEFAULT_SCHEDULES) {
              if (scheduleIds.has(s.schedule_id)) continue;
              const rk = `bus|${String(s.from_city || '').toLowerCase()}|${String(s.to_city || '').toLowerCase()}`;
              await insertIgnoreDuplicate(
                `INSERT INTO schedules (schedule_id, company_id, bus_id, seat_layout_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, category_fares, schedule_date, seats_available, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  s.schedule_id, resolveCompId(s.companyId, s.operator), s.busId || null, s.seatLayoutId || null,
                  routeIdByCities.get(rk) || s.routeId || null, s.vehicleId || null,
                  s.operator, s.bus_name, s.category, s.seat_layout, s.bus_type, s.from_city, s.to_city, s.via || null,
                  s.from_terminal, s.to_terminal, s.departure_time, s.arrival_time, s.ticket_price,
                  JSON.stringify(s.categoryFares || {}), s.scheduleDate || 'daily', s.seats_available, s.status || 'Active', nowIso, nowIso,
                ],
              );
              scheduleIds.add(s.schedule_id);
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.schedules', err);
          }
        }

        if (Array.isArray(carRows)) {
          try {
            const carIds = new Set(carRows.map((r) => r.car_id));
            for (const c of DEFAULT_CARS) {
              if (carIds.has(c.car_id)) continue;
              await insertIgnoreDuplicate(
                'INSERT INTO cars (car_id, vehicle_id, model, type, seats, daily_rate, image_2d_url, features, fares, available, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [c.car_id, c.vehicleId || null, c.model, c.type, c.seats, c.daily_rate, c.image_2d_url || null, JSON.stringify(c.features || []), JSON.stringify(c.fares || null), c.available !== false ? 1 : 0, c.status || 'Active'],
              );
              carIds.add(c.car_id);
            }
          } catch (err) {
            if (err instanceof DatabaseUnavailableError) throw err;
            safeLogDbError('runCatalogSeed.cars', err);
          }
        }

        catalogSeedDone = true;
      } catch (err) {
        safeLogDbError('ensureCatalogSeeded', err);
        if (err instanceof DatabaseUnavailableError) {
          throw err;
        }
        // Mark seeded for this worker lifetime so a restricted/legacy schema does not repeatedly crash reads
        catalogSeedDone = true;
      } finally {
        catalogSeedPromise = null;
      }
    })();

    return catalogSeedPromise;
  }

  async function resolveCompanyIdsForAdmin(adminId, legacyCompany) {
    const rows = await db.query('SELECT company_id FROM company_admins WHERE admin_id = ?', [adminId]);
    const ids = rows.map((r) => r.company_id).filter(Boolean);
    if (ids.length) return [...new Set(ids)];
    if (legacyCompany && legacyCompany !== 'All') {
      const companies = await db.query('SELECT id, name FROM companies');
      const lc = String(legacyCompany).toLowerCase();
      const match = companies.find((c) => c.id === legacyCompany || String(c.name).toLowerCase() === lc || String(c.name).toLowerCase().includes(lc));
      if (match) return [match.id];
    }
    return [];
  }

  async function insertBooking(q, b, slotKey) {
    const passengersList = Array.isArray(b.passengers) ? b.passengers : [];
    const lead = passengersList[0] || { name: 'Customer', cnic: '00000-0000000-0', phone: '0300-0000000' };
    const leadPhone = clamp(lead.phone || b.contactPhone || '0300-0000000', 30) || '0300-0000000';
    const seatsList = Array.isArray(b.seats) ? b.seats : [];
    const createdAt = clamp(b.createdAt || b.created_at || new Date().toISOString(), 30);
    const totalAmount = Math.round(Number((b.amount && b.amount.total) ?? b.total_amount ?? b.totalAmount ?? 0) || 0);
    const baseAmount = Math.round(Number((b.amount && b.amount.base) ?? b.base_amount ?? totalAmount) || 0);
    const serviceFee = Math.round(Number((b.amount && b.amount.serviceFee) ?? b.service_fee ?? 0) || 0);
    const isVerified = (b.paymentVerified !== undefined ? Boolean(b.paymentVerified) : (b.status === 'Confirmed' || b.status === 'Completed')) ? 1 : 0;

    await q.execute(
      `INSERT INTO bookings (${COLUMNS}) VALUES (${COLUMNS.split(',').map(() => '?').join(', ')})`,
      [
        clamp(b.id, 20),
        clamp(b.ticketNumber || b.ticket_number || b.id, 40),
        clamp(b.type || b.booking_type || 'bus', 10),
        clamp(b.status || b.booking_status || 'Pending Verification', 40),
        clamp(b.operatorId || 'op-default', 60),
        clamp(b.operatorName || 'EaseTraveling', 100),
        clamp(b.companyId || b.company_id || null, 64),
        clamp(b.busId || b.bus_id || null, 64),
        clamp(b.scheduleId || b.schedule_id || null, 64),
        clamp(slotKey || null, 150),
        clamp(b.idempotencyKey || b.idempotency_key || null, 80),
        clamp(b.from || b.from_city || 'Quetta', 60),
        clamp(b.to || b.to_city || 'Karachi', 60),
        clamp(b.via || null, 60),
        clamp(b.date || (createdAt ? createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)), 10),
        clamp(b.time || b.departure_time || null, 60),
        clamp(b.classLabel || null, 80),
        clamp(lead.name || 'Customer', 100),
        clamp(lead.cnic || '00000-0000000-0', 25),
        leadPhone,
        clamp(phoneKey(leadPhone), 25),
        clamp(b.currentCity || b.from || 'Quetta', 80),
        b.pickup ? b.pickup.lat : null,
        b.pickup ? b.pickup.lng : null,
        JSON.stringify(seatsList),
        JSON.stringify(passengersList),
        clamp(b.paymentMethod || b.payment_method || 'EasyPaisa', 40),
        clamp(b.transactionId || b.transaction_id || null, 80),
        baseAmount,
        serviceFee,
        totalAmount,
        clamp(b.userId || b.user_id || null, 64),
        clamp(b.email || b.user_email || (lead && lead.email) || null, 120),
        isVerified,
        clamp(b.verifiedAt || null, 30),
        clamp(b.verifiedBy || null, 120),
        0,
        createdAt,
        clamp(b.cancelledAt || b.cancelled_at || null, 30),
      ],
    );

    const perSeatFare = Math.round(totalAmount / Math.max(1, seatsList.length));
    for (let i = 0; i < seatsList.length; i++) {
      const seatStr = clamp(seatsList[i], 20);
      const activeSlotSeat = `${clamp(slotKey, 150)}|${seatStr}`;
      await q.execute(
        'INSERT INTO booking_seats (slot_key, seat, booking_id, is_active, active_slot_seat) VALUES (?, ?, ?, 1, ?)',
        [clamp(slotKey, 150), seatStr, clamp(b.id, 20), activeSlotSeat],
      );

      const p = passengersList[i] || lead;
      const pPhone = clamp((p && p.phone) || leadPhone, 25) || leadPhone;
      const seatType = seatStr.includes('-U') ? 'Upper Berth' : (seatStr.includes('-L') ? 'Lower Berth' : 'Seater');
      await q.execute(
        `INSERT INTO passengers (id, booking_id, passenger_index, full_name, cnic, phone, phone_key, email, seat_number, seat_type, fare_amount, is_lead, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uid(),
          clamp(b.id, 20),
          i,
          clamp((p && p.name) || lead.name || 'Customer', 100),
          clamp((p && p.cnic) || lead.cnic || '00000-0000000-0', 20),
          pPhone,
          clamp(phoneKey(pPhone), 20),
          clamp((p && p.email) || b.email || null, 120),
          seatStr,
          clamp(seatType, 30),
          perSeatFare,
          i === 0 ? 1 : 0,
          createdAt,
        ],
      );
    }

    const existingPayment = await q.query('SELECT id FROM payments WHERE booking_id = ? LIMIT 1', [clamp(b.id, 20)]);
    let resolvedProfileId = null;
    const uidVal = clamp(b.userId || b.user_id || null, 64);
    if (uidVal) {
      try {
        const prof = (await q.query('SELECT id FROM customer_profiles WHERE user_id = ? LIMIT 1', [uidVal]))[0];
        if (prof && prof.id) resolvedProfileId = prof.id;
      } catch {
        resolvedProfileId = null;
      }
    }
    if (existingPayment.length) {
      await q.execute(
        'UPDATE payments SET company_id = COALESCE(company_id, ?), customer_profile_id = COALESCE(customer_profile_id, ?) WHERE booking_id = ?',
        [clamp(b.companyId || b.company_id || null, 64), resolvedProfileId, clamp(b.id, 20)],
      );
    } else {
      const statusText = String(b.status || b.booking_status || 'Pending Verification');
      const payStatus = statusText === 'Rejected'
        ? 'Rejected'
        : (statusText === 'Cancelled'
          ? 'Cancelled'
          : ((statusText === 'Confirmed' || statusText === 'Completed') && isVerified ? 'Verified' : 'Pending Verification'));
      await q.execute(
        `INSERT INTO payments (id, booking_id, company_id, customer_profile_id, method, transaction_ref, amount, currency, status, verified_at, verified_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          clamp(`pay-${b.id}`, 36),
          clamp(b.id, 20),
          clamp(b.companyId || b.company_id || null, 64),
          resolvedProfileId,
          clamp(b.paymentMethod || b.payment_method || 'EasyPaisa', 40) || 'EasyPaisa',
          clamp(b.transactionId || b.transaction_id || null, 80),
          totalAmount,
          'PKR',
          clamp(payStatus, 30),
          isVerified ? clamp(b.verifiedAt || createdAt, 30) : null,
          isVerified ? clamp(b.verifiedBy || null, 120) : null,
          createdAt,
          createdAt,
        ],
      );
    }
  }

  const store = {
    driver: db.driver || 'mysql',
    persistent: true,
    async init() {
      await db.init();
      if (db.driver === 'postgres' || db.driver === 'mysql') return;
      const alters = [
        'ALTER TABLE bookings ADD COLUMN company_id VARCHAR(36) NULL',
        'ALTER TABLE bookings ADD COLUMN bus_id VARCHAR(36) NULL',
        'ALTER TABLE bookings ADD COLUMN schedule_id VARCHAR(36) NULL',
        'ALTER TABLE bookings ADD COLUMN slot_key VARCHAR(150) NULL',
        'ALTER TABLE bookings ADD COLUMN idempotency_key VARCHAR(80) NULL',
        'ALTER TABLE bookings ADD COLUMN payment_verified INT NOT NULL DEFAULT 1',
        'ALTER TABLE bookings ADD COLUMN verified_at VARCHAR(30) NULL',
        'ALTER TABLE bookings ADD COLUMN verified_by VARCHAR(120) NULL',
        'ALTER TABLE bookings ADD COLUMN is_archived INT NOT NULL DEFAULT 0',
        'ALTER TABLE bookings ADD COLUMN archived_at VARCHAR(30) NULL',
        'ALTER TABLE booking_seats ADD COLUMN is_active INT NOT NULL DEFAULT 1',
        'ALTER TABLE booking_seats ADD COLUMN released_at VARCHAR(30) NULL',
        'ALTER TABLE booking_seats ADD COLUMN active_slot_seat VARCHAR(180) NULL',
        'ALTER TABLE users ADD COLUMN phone_key VARCHAR(25) NULL',
        "ALTER TABLE admins ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'Active'",
        'ALTER TABLE admins ADD COLUMN updated_at VARCHAR(30) NULL',
        'ALTER TABLE payments ADD COLUMN company_id VARCHAR(36) NULL',
        'ALTER TABLE payments ADD COLUMN payment_status_note TEXT NULL',
        'ALTER TABLE security_audit_logs ADD COLUMN company_id VARCHAR(36) NULL',
        'ALTER TABLE security_audit_logs ADD COLUMN entity_type VARCHAR(40) NULL',
        'ALTER TABLE security_audit_logs ADD COLUMN entity_id VARCHAR(64) NULL',
      ];
      for (const sql of alters) {
        try { await db.execute(sql); } catch { /* already exists */ }
      }
    },
    close: () => db.close(),
    ensureCatalogSeeded: runCatalogSeed,
    async ping() {
      const driver = db.driver || 'mysql';
      const extra = driver === 'postgres' ? { pgbouncer: Boolean(db.isPooled), directUrlConfigured: Boolean(db.directConfigured) } : {};
      const started = Date.now();
      let timer;
      try {
        await Promise.race([
          db.query('SELECT 1 AS ok'),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error('Database ping timed out'), { code: 'ETIMEDOUT' })), 4500);
            if (typeof timer.unref === 'function') timer.unref();
          }),
        ]);
        return { driver, connected: true, persistent: true, latencyMs: Date.now() - started, ...extra };
      } catch (err) {
        return {
          driver,
          connected: false,
          persistent: true,
          latencyMs: Date.now() - started,
          errorCode: (err && err.code) || 'DB_ERROR',
          ...extra,
        };
      } finally {
        clearTimeout(timer);
      }
    },

    // ---------- admins & RBAC ----------
    async listAdmins() {
      await runCatalogSeed();
      try {
        const [rows, companyRows, caRows, permRows] = await Promise.all([
          db.query("SELECT id, name, email, role, company, terminal, phone, status, created_at FROM admins WHERE COALESCE(status, 'Active') <> 'Archived'"),
          db.query('SELECT id, name FROM companies'),
          db.query('SELECT admin_id, company_id FROM company_admins'),
          db.query('SELECT admin_id, permission_key, granted FROM admin_permissions'),
        ]);
        const compNameById = new Map(companyRows.map((c) => [c.id, c.name]));

        return rows.map((r) => {
          let companyIds = caRows.filter((ca) => ca.admin_id === r.id).map((ca) => ca.company_id);
          if (!companyIds.length && r.company && r.company !== 'All') {
            const lc = String(r.company).toLowerCase();
            const m = companyRows.find((c) => c.id === r.company || String(c.name).toLowerCase() === lc || String(c.name).toLowerCase().includes(lc));
            if (m) companyIds = [m.id];
          }
          const companyNames = companyIds.map((cid) => compNameById.get(cid)).filter(Boolean);
          const storedPerms = permRows.filter((p) => p.admin_id === r.id).map((p) => ({ permissionKey: p.permission_key, granted: p.granted }));
          return {
            id: r.id,
            name: r.name,
            email: r.email,
            role: r.role || 'sub_admin',
            company: r.company || 'All',
            terminal: r.terminal || 'All',
            phone: r.phone || '',
            status: r.status || 'Active',
            companyIds: [...new Set(companyIds)],
            companyNames: companyNames.length ? companyNames : (r.company && r.company !== 'All' ? [r.company] : []),
            permissions: normalizePermissionsMap(r.role, storedPerms),
            createdAt: r.created_at || null,
          };
        });
      } catch (err) {
        safeLogDbError('listAdmins', err);
        throw err;
      }
    },
    async findAdminById(id) {
      try {
        const r = (await db.query(`SELECT ${ADMINS_COLS} FROM admins WHERE id = ? AND COALESCE(status, 'Active') <> 'Archived'`, [id]))[0];
        return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'super_admin', company: r.company || 'All', terminal: r.terminal || 'All', phone: r.phone || '', status: r.status || 'Active' };
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          const r = (await db.query('SELECT id, name, email, password_hash, role, status FROM admins WHERE id = ?', [id]))[0];
          return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'super_admin', company: 'All', terminal: 'All', phone: '', status: r.status || 'Active' };
        }
        throw err;
      }
    },
    async findAdminByEmail(email) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) return null;
      try {
        const r = (await db.query(`SELECT ${ADMINS_COLS} FROM admins WHERE LOWER(email) = ? AND COALESCE(status, 'Active') <> 'Archived'`, [cleanEmail]))[0];
        return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'super_admin', company: r.company || 'All', terminal: r.terminal || 'All', phone: r.phone || '', status: r.status || 'Active' };
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          const r = (await db.query('SELECT id, name, email, password_hash, role, status FROM admins WHERE LOWER(email) = ?', [cleanEmail]))[0];
          return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'super_admin', company: 'All', terminal: 'All', phone: '', status: r.status || 'Active' };
        }
        throw err;
      }
    },
    async createAdmin(a) {
      const nowIso = a.createdAt || new Date().toISOString();
      await db.execute(
        'INSERT INTO admins (id, name, email, password_hash, role, company, terminal, phone, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [a.id, a.name, a.email, a.passwordHash, a.role || 'super_admin', a.company || 'All', a.terminal || 'All', a.phone || null, a.status || 'Active', nowIso, a.updatedAt || nowIso],
      );
      if (Array.isArray(a.companyIds) && a.companyIds.length) {
        await this.setAdminCompanies(a.id, a.companyIds, a.role || 'sub_admin');
      } else if (a.company && a.company !== 'All' && a.role !== 'super_admin') {
        const ids = await resolveCompanyIdsForAdmin(a.id, a.company);
        if (ids.length) await this.setAdminCompanies(a.id, ids, a.role || 'sub_admin');
      }
      return a;
    },
    async updateAdmin(id, updateData = {}) {
      const sets = [];
      const params = [];
      if (updateData.name) { sets.push('name = ?'); params.push(updateData.name); }
      if (updateData.email) { sets.push('email = ?'); params.push(updateData.email); }
      if (updateData.passwordHash) { sets.push('password_hash = ?'); params.push(updateData.passwordHash); }
      if (updateData.role) { sets.push('role = ?'); params.push(updateData.role); }
      if (updateData.company) { sets.push('company = ?'); params.push(updateData.company); }
      if (updateData.terminal) { sets.push('terminal = ?'); params.push(updateData.terminal); }
      if (updateData.status) { sets.push('status = ?'); params.push(updateData.status); }
      if (updateData.phone !== undefined) { sets.push('phone = ?'); params.push(updateData.phone || null); }
      sets.push('updated_at = ?');
      params.push(new Date().toISOString(), id);
      await db.execute(`UPDATE admins SET ${sets.join(', ')} WHERE id = ?`, params);
      return true;
    },
    async deleteAdmin(id) {
      const res = await db.execute(
        "UPDATE admins SET status = 'Archived', updated_at = ? WHERE id = ? AND COALESCE(status, 'Active') <> 'Archived'",
        [new Date().toISOString(), id],
      );
      return Boolean(res.affectedRows);
    },
    setAdminPassword: (id, hash) => db.execute('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?', [hash, new Date().toISOString(), id]),

    async getAdminAccessProfile(admin) {
      if (!admin) return { companyIds: [], companyNames: [], permissions: {} };
      if (String(admin.role || '').toLowerCase() === 'super_admin') {
        return {
          companyIds: [],
          companyNames: [],
          permissions: normalizePermissionsMap('super_admin', []),
        };
      }
      try {
        const companyIds = await resolveCompanyIdsForAdmin(admin.id, admin.company);
        const companies = companyIds.length ? await db.query('SELECT id, name FROM companies') : [];
        const byId = new Map(companies.map((c) => [c.id, c.name]));
        const companyNames = companyIds.map((cid) => byId.get(cid)).filter(Boolean);
        if (!companyNames.length && admin.company && admin.company !== 'All') companyNames.push(admin.company);

        let storedPerms = [];
        try {
          const permRows = await db.query('SELECT permission_key, granted FROM admin_permissions WHERE admin_id = ?', [admin.id]);
          storedPerms = permRows.map((p) => ({ permissionKey: p.permission_key, granted: p.granted }));
        } catch (permErr) {
          if (permErr instanceof DatabaseUnavailableError) throw permErr;
          safeLogDbError('getAdminAccessProfile.permissions', permErr);
        }
        return {
          companyIds,
          companyNames,
          permissions: normalizePermissionsMap(admin.role, storedPerms),
        };
      } catch (err) {
        safeLogDbError('getAdminAccessProfile', err);
        if (err instanceof DatabaseUnavailableError) {
          throw err;
        }
        return {
          companyIds: [],
          companyNames: admin.company && admin.company !== 'All' ? [admin.company] : [],
          permissions: normalizePermissionsMap(admin.role, []),
        };
      }
    },

    async setAdminCompanies(adminId, companyIds = [], role = 'sub_admin') {
      await runCatalogSeed();
      const cleanIds = [...new Set((Array.isArray(companyIds) ? companyIds : []).map(String).filter(Boolean))];
      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM company_admins WHERE admin_id = ?', [adminId]);
        for (let i = 0; i < cleanIds.length; i++) {
          await tx.execute(
            'INSERT INTO company_admins (id, admin_id, company_id, role, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [shortUid('ca'), adminId, cleanIds[i], role || 'sub_admin', i === 0 ? 1 : 0, nowIso],
          );
        }
        if (cleanIds.length) {
          const rows = await tx.query('SELECT id, name FROM companies WHERE id = ?', [cleanIds[0]]);
          const compName = (rows[0] && rows[0].name) || cleanIds[0];
          await tx.execute('UPDATE admins SET company = ?, updated_at = ? WHERE id = ?', [compName, nowIso, adminId]);
        }
      });
      return cleanIds;
    },

    async setAdminPermissions(adminId, permissionMap = {}, updatedBy = 'super_admin') {
      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM admin_permissions WHERE admin_id = ?', [adminId]);
        for (const key of PERMISSION_KEYS) {
          await tx.execute(
            'INSERT INTO admin_permissions (id, admin_id, permission_key, granted, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [shortUid('perm'), adminId, key, permissionMap[key] ? 1 : 0, clamp(updatedBy, 120), nowIso],
          );
        }
      });
      return normalizePermissionsMap('sub_admin', PERMISSION_KEYS.map((k) => ({ permissionKey: k, granted: permissionMap[k] ? 1 : 0 })));
    },

    // ---------- users (customers & profile management) ----------
    async listUsers(limit = 500) {
      const rows = await db.query(
        `SELECT id, name, email, phone, cnic, current_address, status, created_at FROM users ORDER BY created_at DESC LIMIT ${Number(limit) || 500}`,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        cnic: r.cnic,
        currentAddress: r.current_address || '',
        status: r.status || 'Active',
        createdAt: r.created_at,
      }));
    },
    async countUsers() {
      try {
        return await count('SELECT COUNT(*) AS n FROM users');
      } catch (err) {
        if (err instanceof DatabaseUnavailableError || !(err instanceof DatabaseSchemaError)) throw err;
        safeLogDbError('countUsers', err);
        return 0;
      }
    },
    async findUserById(id) {
      const r = (await db.query(`SELECT ${USERS_COLS} FROM users WHERE id = ? LIMIT 1`, [id]))[0];
      if (!r) return null;
      let extra = null;
      try {
        extra = (await db.query(
          `SELECT u.session_version, cp.avatar_url, cp.city, cp.gender, cp.date_of_birth, cp.emergency_contact,
                  cp.notify_booking_email, cp.notify_booking_sms, cp.notify_promo_updates, cp.email_verified, cp.pending_email
           FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = ? LIMIT 1`,
          [r.id],
        ))[0] || null;
      } catch {
        extra = null;
      }
      return {
        id: r.id,
        name: r.name,
        email: r.email,
        passwordHash: r.password_hash,
        phone: r.phone,
        cnic: r.cnic,
        currentAddress: r.current_address || '',
        status: r.status || 'Active',
        createdAt: r.created_at,
        sessionVersion: extra && extra.session_version != null ? Number(extra.session_version) : 1,
        avatarUrl: (extra && extra.avatar_url) || '',
        city: (extra && extra.city) || '',
      };
    },
    async findUserByEmail(email) {
      const r = (await db.query(`SELECT ${USERS_COLS} FROM users WHERE LOWER(email) = ? LIMIT 1`, [String(email || '').trim().toLowerCase()]))[0];
      if (!r) return null;
      let extra = null;
      try {
        extra = (await db.query(
          'SELECT u.session_version, cp.avatar_url, cp.city FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = ? LIMIT 1',
          [r.id],
        ))[0] || null;
      } catch {
        extra = null;
      }
      return {
        id: r.id,
        name: r.name,
        email: r.email,
        passwordHash: r.password_hash,
        phone: r.phone,
        cnic: r.cnic,
        currentAddress: r.current_address || '',
        status: r.status || 'Active',
        createdAt: r.created_at,
        sessionVersion: extra && extra.session_version != null ? Number(extra.session_version) : 1,
        avatarUrl: (extra && extra.avatar_url) || '',
        city: (extra && extra.city) || '',
      };
    },
    async findUserByCnic(cnic) {
      const r = (await db.query(`SELECT ${USERS_COLS} FROM users WHERE cnic = ? LIMIT 1`, [String(cnic || '').trim()]))[0];
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, phone: r.phone, cnic: r.cnic, currentAddress: r.current_address || '', status: r.status || 'Active', createdAt: r.created_at, sessionVersion: 1 };
    },
    async findUserByPhone(phone) {
      const raw = String(phone || '').trim();
      const pk = phoneKey(raw);
      if (!raw && !pk) return null;
      const rows = await db.query(`SELECT ${USERS_COLS} FROM users WHERE phone_key = ? OR phone = ? LIMIT 1`, [pk || raw, raw]);
      let r = rows[0] || null;
      if (!r && pk) {
        const all = await db.query('SELECT id, name, email, password_hash, phone, cnic, current_address, status, created_at FROM users LIMIT 1000');
        r = all.find((u) => phoneKey(u.phone) === pk) || null;
      }
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, phone: r.phone, cnic: r.cnic, currentAddress: r.current_address || '', status: r.status || 'Active', createdAt: r.created_at, sessionVersion: 1 };
    },
    async createUser(u) {
      const nowIso = clamp(u.createdAt || new Date().toISOString(), 30);
      const pk = clamp(phoneKey(u.phone), 25) || clamp(u.phone, 25);
      const cleanEmail = clamp(String(u.email || '').trim().toLowerCase(), 120);
      const cleanCnic = clamp(u.cnic, 20);
      const cleanPhone = clamp(u.phone, 25);
      const cleanId = clamp(u.id, 64);

      try {
        await db.transaction(async (tx) => {
          const dupEmail = await tx.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
          if (dupEmail.length) throw conflict('An account with this email already exists. Please log in.');

          const dupPhone = await tx.query('SELECT id FROM users WHERE phone_key = ? OR phone = ? LIMIT 1', [pk, cleanPhone]);
          if (dupPhone.length) throw conflict('An account with this phone number already exists. Please log in.');

          await tx.execute(
            'INSERT INTO users (id, name, email, password_hash, phone, phone_key, cnic, current_address, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [cleanId, clamp(u.name, 100), cleanEmail, u.passwordHash, cleanPhone, pk, cleanCnic, u.currentAddress || null, u.status || 'Active', nowIso],
          );

          const existingProf = await tx.query('SELECT id FROM customer_profiles WHERE user_id = ? LIMIT 1', [cleanId]);
          if (!existingProf.length) {
            const profId = clamp(`prof-${cleanId}`, 64);
            try {
              await tx.execute(
                'INSERT INTO customer_profiles (id, user_id, full_name, email, phone, phone_key, cnic, current_address, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [profId, cleanId, clamp(u.name, 100), cleanEmail, cleanPhone, clamp(pk, 20), cleanCnic, u.currentAddress || null, 'Active', nowIso, nowIso],
              );
            } catch (profErr) {
              if (!(profErr instanceof DuplicateKeyError)) throw profErr;
            }
          }
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err instanceof DuplicateKeyError) {
          throw conflict('An account with this email or phone number already exists. Please log in.');
        }
        safeLogDbError('createUser', err);
        throw err;
      }
      const { passwordHash: _omit, ...rest } = u;
      return { ...rest, email: cleanEmail, status: u.status || 'Active', sessionVersion: 1, avatarUrl: '', createdAt: nowIso };
    },
    async getUserProfile(userId) {
      const u = (await db.query(`SELECT ${USERS_COLS} FROM users WHERE id = ? LIMIT 1`, [userId]))[0];
      if (!u) return null;
      let cp = null;
      let sessionVersion = 1;
      let userUpdatedAt = null;
      try {
        const uExt = (await db.query('SELECT session_version, updated_at FROM users WHERE id = ? LIMIT 1', [userId]))[0];
        if (uExt) {
          if (uExt.session_version != null) sessionVersion = Number(uExt.session_version) || 1;
          userUpdatedAt = uExt.updated_at || null;
        }
        cp = (await db.query(
          `SELECT id, user_id, full_name, email, phone, cnic, current_address, city, gender, date_of_birth,
                  emergency_contact, avatar_url, avatar_path, notify_booking_email, notify_booking_sms,
                  notify_promo_updates, email_verified, pending_email, pending_email_expires_at, status, deleted_at,
                  created_at, updated_at
           FROM customer_profiles WHERE user_id = ? LIMIT 1`,
          [userId],
        ))[0] || null;
      } catch {
        cp = (await db.query(
          'SELECT id, user_id, full_name, email, phone, cnic, current_address, status, created_at, updated_at FROM customer_profiles WHERE user_id = ? LIMIT 1',
          [userId],
        ).catch(() => []))[0] || null;
      }
      return {
        id: u.id,
        name: (cp && cp.full_name) || u.name,
        email: u.email,
        phone: u.phone,
        cnic: u.cnic,
        currentAddress: (cp && cp.current_address !== undefined && cp.current_address !== null) ? cp.current_address : (u.current_address || ''),
        city: (cp && cp.city) || '',
        gender: (cp && cp.gender) || '',
        dateOfBirth: (cp && cp.date_of_birth) || '',
        emergencyContact: (cp && cp.emergency_contact) || '',
        avatarUrl: (cp && cp.avatar_url) || '',
        avatarPath: (cp && cp.avatar_path) || '',
        notificationPreferences: {
          bookingEmail: cp && cp.notify_booking_email != null ? Number(cp.notify_booking_email) === 1 : true,
          bookingSms: cp && cp.notify_booking_sms != null ? Number(cp.notify_booking_sms) === 1 : true,
          promoUpdates: cp && cp.notify_promo_updates != null ? Number(cp.notify_promo_updates) === 1 : false,
        },
        emailVerified: cp && cp.email_verified != null ? Number(cp.email_verified) === 1 : true,
        pendingEmail: (cp && cp.pending_email) || null,
        pendingEmailExpiresAt: cp && cp.pending_email_expires_at ? Number(cp.pending_email_expires_at) : null,
        status: u.status || 'Active',
        sessionVersion,
        createdAt: u.created_at,
        updatedAt: (cp && cp.updated_at) || userUpdatedAt || u.created_at,
      };
    },
    async updateUserProfile(userId, patch) {
      const nowIso = new Date().toISOString().slice(0, 30);
      await db.transaction(async (tx) => {
        const existing = (await tx.query(`SELECT ${USERS_COLS} FROM users WHERE id = ? LIMIT 1`, [userId]))[0];
        if (!existing) throw new HttpError(404, 'Account not found');

        const nextName = patch.name !== undefined ? clamp(patch.name, 100) : existing.name;
        const nextPhone = patch.phone !== undefined ? clamp(patch.phone, 25) : existing.phone;
        const nextPk = clamp(phoneKey(nextPhone), 25) || clamp(nextPhone, 25);
        const nextAddress = patch.currentAddress !== undefined ? (patch.currentAddress ? clamp(patch.currentAddress, 400) : null) : existing.current_address;

        if (patch.phone !== undefined && nextPhone !== existing.phone) {
          const dupPhone = await tx.query(
            "SELECT id FROM users WHERE id <> ? AND (phone_key = ? OR phone = ?) AND COALESCE(status, 'Active') <> 'Archived' LIMIT 1",
            [userId, nextPk, nextPhone],
          );
          if (dupPhone.length) {
            throw conflict('Another account is already registered with this mobile number.');
          }
        }

        await tx.execute(
          'UPDATE users SET name = ?, phone = ?, phone_key = ?, current_address = ?, updated_at = ? WHERE id = ?',
          [nextName, nextPhone, nextPk, nextAddress, nowIso, userId],
        );

        const existingProf = (await tx.query('SELECT id FROM customer_profiles WHERE user_id = ? LIMIT 1', [userId]))[0];
        if (!existingProf) {
          await tx.execute(
            'INSERT INTO customer_profiles (id, user_id, full_name, email, phone, phone_key, cnic, current_address, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [clamp(`prof-${userId}`, 64), userId, nextName, existing.email, nextPhone, clamp(nextPk, 20), existing.cnic, nextAddress, existing.status || 'Active', existing.created_at || nowIso, nowIso],
          );
        }

        const prefs = patch.notificationPreferences || {};
        const sets = ['full_name = ?', 'phone = ?', 'phone_key = ?', 'current_address = ?', 'updated_at = ?'];
        const params = [nextName, nextPhone, clamp(nextPk, 20), nextAddress, nowIso];
        if (patch.city !== undefined) { sets.push('city = ?'); params.push(patch.city ? clamp(patch.city, 80) : null); }
        if (patch.gender !== undefined) { sets.push('gender = ?'); params.push(patch.gender ? clamp(patch.gender, 24) : null); }
        if (patch.dateOfBirth !== undefined) { sets.push('date_of_birth = ?'); params.push(patch.dateOfBirth ? clamp(patch.dateOfBirth, 10) : null); }
        if (patch.emergencyContact !== undefined) { sets.push('emergency_contact = ?'); params.push(patch.emergencyContact ? clamp(patch.emergencyContact, 30) : null); }
        if (prefs.bookingEmail !== undefined) { sets.push('notify_booking_email = ?'); params.push(prefs.bookingEmail ? 1 : 0); }
        if (prefs.bookingSms !== undefined) { sets.push('notify_booking_sms = ?'); params.push(prefs.bookingSms ? 1 : 0); }
        if (prefs.promoUpdates !== undefined) { sets.push('notify_promo_updates = ?'); params.push(prefs.promoUpdates ? 1 : 0); }
        params.push(userId);
        await tx.execute(`UPDATE customer_profiles SET ${sets.join(', ')} WHERE user_id = ?`, params);
      });
      return this.getUserProfile(userId);
    },
    async setPendingEmailChange(userId, { pendingEmail, codeHash, expiresAt }) {
      const nowIso = new Date().toISOString().slice(0, 30);
      await db.execute(
        'UPDATE customer_profiles SET pending_email = ?, pending_email_code_hash = ?, pending_email_expires_at = ?, updated_at = ? WHERE user_id = ?',
        [clamp(pendingEmail, 120), clamp(codeHash, 128), Number(expiresAt), nowIso, userId],
      );
      return true;
    },
    async getPendingEmailVerification(userId) {
      const row = (await db.query(
        'SELECT pending_email, pending_email_code_hash, pending_email_expires_at FROM customer_profiles WHERE user_id = ? LIMIT 1',
        [userId],
      ))[0];
      if (!row || !row.pending_email) return null;
      return {
        pendingEmail: row.pending_email,
        codeHash: row.pending_email_code_hash || '',
        expiresAt: Number(row.pending_email_expires_at) || 0,
      };
    },
    async confirmEmailChange(userId, newEmail) {
      const cleanEmail = clamp(String(newEmail || '').trim().toLowerCase(), 120);
      const nowIso = new Date().toISOString().slice(0, 30);
      await db.transaction(async (tx) => {
        const dup = await tx.query('SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1', [cleanEmail, userId]);
        if (dup.length) throw conflict('This email address is already registered to another account.');

        await tx.execute(
          'UPDATE users SET email = ?, session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE id = ?',
          [cleanEmail, nowIso, userId],
        );
        await tx.execute(
          'UPDATE customer_profiles SET email = ?, email_verified = 1, pending_email = NULL, pending_email_code_hash = NULL, pending_email_expires_at = NULL, updated_at = ? WHERE user_id = ?',
          [cleanEmail, nowIso, userId],
        );
        await tx.execute(
          'UPDATE bookings SET user_email = ? WHERE user_id = ?',
          [cleanEmail, userId],
        );
      });
      return this.getUserProfile(userId);
    },
    async updateUserPassword(userId, newPasswordHash) {
      const nowIso = new Date().toISOString().slice(0, 30);
      let nextVersion = 2;
      await db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE users SET password_hash = ?, session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE id = ?',
          [newPasswordHash, nowIso, userId],
        );
        const row = (await tx.query('SELECT session_version FROM users WHERE id = ? LIMIT 1', [userId]))[0];
        if (row && row.session_version != null) nextVersion = Number(row.session_version) || 2;
      });
      return { sessionVersion: nextVersion, updatedAt: nowIso };
    },
    async updateUserAvatar(userId, { avatarUrl = null, avatarPath = null }) {
      const nowIso = new Date().toISOString().slice(0, 30);
      await db.transaction(async (tx) => {
        const existingProf = (await tx.query('SELECT id FROM customer_profiles WHERE user_id = ? LIMIT 1', [userId]))[0];
        if (!existingProf) {
          const u = (await tx.query(`SELECT ${USERS_COLS} FROM users WHERE id = ? LIMIT 1`, [userId]))[0];
          if (!u) throw new HttpError(404, 'Account not found');
          const pk = clamp(phoneKey(u.phone), 20) || clamp(u.phone, 20);
          await tx.execute(
            'INSERT INTO customer_profiles (id, user_id, full_name, email, phone, phone_key, cnic, current_address, avatar_url, avatar_path, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [clamp(`prof-${userId}`, 64), userId, u.name, u.email, u.phone, pk, u.cnic, u.current_address || null, avatarUrl, avatarPath ? clamp(avatarPath, 255) : null, u.status || 'Active', u.created_at || nowIso, nowIso],
          );
          return;
        }
        await tx.execute(
          'UPDATE customer_profiles SET avatar_url = ?, avatar_path = ?, updated_at = ? WHERE user_id = ?',
          [avatarUrl, avatarPath ? clamp(avatarPath, 255) : null, nowIso, userId],
        );
      });
      return this.getUserProfile(userId);
    },
    async softDeleteUserAccount(userId) {
      const nowIso = new Date().toISOString().slice(0, 30);
      const token = shortUid('del').toLowerCase();
      const archivedEmail = clamp(`deleted-${token}@archived.easetraveling.pk`, 120);
      const archivedCnic = clamp(`DEL-${token.slice(0, 15)}`, 20);
      const archivedPhone = clamp(`000-${token.slice(0, 12)}`, 25);
      await db.transaction(async (tx) => {
        await tx.execute(
          "UPDATE users SET name = 'Deleted Account', email = ?, password_hash = '!deleted', phone = ?, phone_key = NULL, cnic = ?, current_address = NULL, status = 'Archived', session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE id = ?",
          [archivedEmail, archivedPhone, archivedCnic, nowIso, userId],
        );
        await tx.execute(
          "UPDATE customer_profiles SET full_name = 'Deleted Account', email = ?, phone = ?, phone_key = '0000000000', cnic = ?, current_address = NULL, city = NULL, gender = NULL, date_of_birth = NULL, emergency_contact = NULL, avatar_url = NULL, avatar_path = NULL, pending_email = NULL, pending_email_code_hash = NULL, pending_email_expires_at = NULL, status = 'Archived', deleted_at = ?, updated_at = ? WHERE user_id = ?",
          [archivedEmail, archivedPhone, archivedCnic, nowIso, nowIso, userId],
        );
      });
      return true;
    },

    // ---------- seat locks ----------
    async lockSeat({ lockKey, scheduleId, seatId, userId, expiresAt, slotKey = null }) {
      try {
        return await db.transaction(async (tx) => {
          const now = Date.now();
          if (slotKey) {
            const booked = await tx.query(
              'SELECT seat FROM booking_seats WHERE slot_key = ? AND UPPER(seat) = UPPER(?) AND is_active = 1 LIMIT 1',
              [slotKey, seatId],
            );
            if (booked.length) {
              throw conflict('This seat has already been booked for this departure.');
            }
          }
          const existing = (await tx.query('SELECT user_id, expires_at FROM seat_locks WHERE lock_key = ?', [lockKey]))[0];
          if (existing && Number(existing.expires_at) > now && String(existing.user_id) !== String(userId)) {
            return false;
          }
          await tx.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
          await tx.execute(
            'INSERT INTO seat_locks (lock_key, schedule_id, seat_id, user_id, expires_at) VALUES (?, ?, ?, ?, ?)',
            [lockKey, scheduleId, seatId, userId, expiresAt],
          );
          return true;
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err instanceof DuplicateKeyError || err instanceof SerializationFailureError) {
          return false;
        }
        safeLogDbError('lockSeat', err);
        throw err;
      }
    },
    async unlockSeat(lockKey, userId) {
      if (userId) await db.execute('DELETE FROM seat_locks WHERE lock_key = ? AND user_id = ?', [lockKey, userId]);
      else await db.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
      return true;
    },
    async getSeatLocks(scheduleId) {
      const now = Date.now();
      const rows = scheduleId
        ? await db.query(`SELECT ${SEAT_LOCK_COLS} FROM seat_locks WHERE schedule_id = ? AND expires_at > ?`, [scheduleId, now])
        : await db.query(`SELECT ${SEAT_LOCK_COLS} FROM seat_locks WHERE expires_at > ?`, [now]);
      return rows.map((r) => ({ lockKey: r.lock_key, scheduleId: r.schedule_id, seatId: r.seat_id, userId: r.user_id, expiresAt: Number(r.expires_at) }));
    },

    // ---------- Companies ----------
    async listCompanies() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${COMPANIES_COLS} FROM companies WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY name ASC, id ASC`)).map(mapCompany);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listCompanies.fallback', err);
          if (err.code === '42P01') return DEFAULT_COMPANIES.map((c) => ({ ...c, createdAt: null, updatedAt: null }));
          const rows = await db.query("SELECT id, name, type, phone, email, city_headquarters, status, description FROM companies WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY name ASC, id ASC");
          return rows.map(mapCompany);
        }
        throw err;
      }
    },
    async getCompany(id) {
      await runCatalogSeed();
      try {
        return mapCompany((await db.query(`SELECT ${COMPANIES_COLS} FROM companies WHERE id = ?`, [id]))[0]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError && err.code !== '42P01') {
          safeLogDbError('getCompany.fallback', err);
          return mapCompany((await db.query('SELECT id, name, type, phone, email, city_headquarters, status, description FROM companies WHERE id = ?', [id]))[0]);
        }
        throw err;
      }
    },
    async saveCompany(c) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      const existing = await db.query('SELECT id FROM companies WHERE id = ?', [c.id]);
      if (existing.length) {
        await db.execute(
          'UPDATE companies SET name = ?, type = ?, phone = ?, email = ?, city_headquarters = ?, address = ?, logo_url = ?, status = ?, description = ?, updated_at = ? WHERE id = ?',
          [c.name, c.type || 'Bus Service', c.phone || null, c.email || null, c.cityHeadquarters || 'Quetta', c.address || null, c.logoUrl || null, c.status || 'Active', c.description || null, nowIso, c.id],
        );
      } else {
        await db.execute(
          'INSERT INTO companies (id, name, type, phone, email, city_headquarters, address, logo_url, status, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [c.id, c.name, c.type || 'Bus Service', c.phone || null, c.email || null, c.cityHeadquarters || 'Quetta', c.address || null, c.logoUrl || null, c.status || 'Active', c.description || null, c.createdAt || nowIso, nowIso],
        );
      }
      invalidateCacheFor(store);
      return this.getCompany(c.id);
    },
    async countCompanyDependencies(id) {
      const comp = await this.getCompany(id);
      const cname = comp ? comp.name : '__none__';
      const [bookings, buses, schedules] = await Promise.all([
        count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0 AND (company_id = ? OR LOWER(operator_name) = LOWER(?))', [id, cname]),
        count("SELECT COUNT(*) AS n FROM buses WHERE COALESCE(status, 'Active') <> 'Archived' AND (company_id = ? OR LOWER(operator) = LOWER(?))", [id, cname]),
        count("SELECT COUNT(*) AS n FROM schedules WHERE COALESCE(status, 'Active') <> 'Archived' AND (company_id = ? OR LOWER(operator) = LOWER(?))", [id, cname]),
      ]);
      return { bookings, buses, schedules };
    },
    async deleteCompany(id) {
      let res;
      try {
        res = await db.execute('DELETE FROM companies WHERE id = ?', [id]);
      } catch (err) {
        if (err && err.code === '42501') {
          res = await db.execute("UPDATE companies SET status = 'Archived', updated_at = ? WHERE id = ?", [new Date().toISOString(), id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- Terminals ----------
    async listTerminals() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${TERMINALS_COLS} FROM terminals WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY company ASC, city ASC`)).map(mapTerminal);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listTerminals.fallback', err);
          if (err.code === '42P01') return DEFAULT_TERMINALS.map((t) => ({ ...t }));
          return (await db.query('SELECT id, company, city, name, address, phone, status FROM terminals ORDER BY company ASC, city ASC')).map(mapTerminal);
        }
        throw err;
      }
    },
    async getTerminal(id) {
      await runCatalogSeed();
      try {
        return mapTerminal((await db.query(`SELECT ${TERMINALS_COLS} FROM terminals WHERE id = ?`, [id]))[0]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError && err.code !== '42P01') {
          safeLogDbError('getTerminal.fallback', err);
          return mapTerminal((await db.query('SELECT id, company, city, name, address, phone, status FROM terminals WHERE id = ?', [id]))[0]);
        }
        throw err;
      }
    },
    async saveTerminal(t) {
      await runCatalogSeed();
      const existing = await db.query('SELECT id FROM terminals WHERE id = ?', [t.id]);
      if (existing.length) {
        await db.execute(
          'UPDATE terminals SET company_id = ?, company = ?, city = ?, name = ?, address = ?, phone = ?, status = ? WHERE id = ?',
          [t.companyId || null, t.company, t.city, t.name, t.address || null, t.phone || null, t.status || 'Active', t.id],
        );
      } else {
        await db.execute(
          'INSERT INTO terminals (id, company_id, company, city, name, address, phone, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [t.id, t.companyId || null, t.company, t.city, t.name, t.address || null, t.phone || null, t.status || 'Active'],
        );
      }
      invalidateCacheFor(store);
      return this.getTerminal(t.id);
    },
    async deleteTerminal(id) {
      let res;
      try {
        res = await db.execute('DELETE FROM terminals WHERE id = ?', [id]);
      } catch (err) {
        if (err && err.code === '42501') {
          res = await db.execute("UPDATE terminals SET status = 'Archived' WHERE id = ?", [id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- Bus Types ----------
    async listBusTypes() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${BUS_TYPES_COLS} FROM bus_types ORDER BY is_system DESC, name ASC`)).map(mapBusType);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listBusTypes.fallback', err);
          if (err.code === '42P01') return DEFAULT_BUS_TYPES.map((bt) => ({ ...bt, isSystem: Boolean(bt.isSystem), createdAt: null }));
          try {
            return (await db.query('SELECT id, name FROM bus_types ORDER BY name ASC')).map(mapBusType);
          } catch {
            return DEFAULT_BUS_TYPES.map((bt) => ({ ...bt, isSystem: Boolean(bt.isSystem), createdAt: null }));
          }
        }
        throw err;
      }
    },
    async saveBusType(bt) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      const existing = await db.query('SELECT id FROM bus_types WHERE id = ? OR LOWER(name) = LOWER(?)', [bt.id, bt.name]);
      if (existing.length) {
        const targetId = existing[0].id;
        await db.execute(
          'UPDATE bus_types SET name = ?, default_layout_type = ?, default_rows = ?, default_cols = ?, description = ?, status = ? WHERE id = ?',
          [bt.name, bt.defaultLayoutType || '2x2', Number(bt.defaultRows) || 8, Number(bt.defaultCols) || 4, bt.description || null, bt.status || 'Active', targetId],
        );
        invalidateCacheFor(store);
        return mapBusType((await db.query(`SELECT ${BUS_TYPES_COLS} FROM bus_types WHERE id = ?`, [targetId]))[0]);
      }
      await db.execute(
        'INSERT INTO bus_types (id, name, default_layout_type, default_rows, default_cols, description, is_system, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [bt.id, bt.name, bt.defaultLayoutType || '2x2', Number(bt.defaultRows) || 8, Number(bt.defaultCols) || 4, bt.description || null, bt.isSystem ? 1 : 0, bt.status || 'Active', bt.createdAt || nowIso],
      );
      invalidateCacheFor(store);
      return mapBusType((await db.query(`SELECT ${BUS_TYPES_COLS} FROM bus_types WHERE id = ?`, [bt.id]))[0]);
    },
    async deleteBusType(id) {
      const res = await db.execute('DELETE FROM bus_types WHERE id = ? AND is_system = 0', [id]);
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- Routes & Route Stops ----------
    async listRoutes() {
      await runCatalogSeed();
      let routes = [];
      let stops = [];
      try {
        routes = await db.query(`SELECT ${ROUTES_COLS} FROM routes WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY from_city ASC, to_city ASC`);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listRoutes.routesFallback', err);
          if (err.code === '42P01') return DEFAULT_ROUTES.map((r) => ({ ...r, createdAt: null }));
          routes = await db.query('SELECT id, mode, from_city, to_city, via, distance_km, base_price, status FROM routes ORDER BY from_city ASC, to_city ASC');
        } else {
          throw err;
        }
      }
      try {
        stops = await db.query(`SELECT ${ROUTE_STOPS_COLS} FROM route_stops ORDER BY route_id ASC, stop_order ASC`);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listRoutes.stopsFallback', err);
          stops = [];
        } else {
          throw err;
        }
      }
      const byRoute = new Map();
      for (const s of stops) {
        if (!byRoute.has(s.route_id)) byRoute.set(s.route_id, []);
        byRoute.get(s.route_id).push({
          id: s.id,
          stopOrder: Number(s.stop_order),
          cityName: s.city_name,
          terminalName: s.terminal_name || '',
          stopoverMinutes: Number(s.stopover_minutes) || 0,
          offsetMinutes: Number(s.offset_minutes) || 0,
        });
      }
      return routes.map((r) => ({
        id: r.id,
        companyId: r.company_id || null,
        mode: r.mode || 'bus',
        fromCity: r.from_city,
        toCity: r.to_city,
        via: r.via || '',
        distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
        estimatedDuration: r.estimated_duration || '',
        basePrice: Number(r.base_price) || 0,
        status: r.status || 'Active',
        stops: byRoute.get(r.id) || [],
        createdAt: r.created_at || null,
      }));
    },
    async getRoute(id) {
      const all = await this.listRoutes();
      return all.find((r) => r.id === id) || null;
    },
    async saveRoute(r) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        const existing = await tx.query('SELECT id FROM routes WHERE id = ?', [r.id]);
        if (existing.length) {
          await tx.execute(
            'UPDATE routes SET company_id = ?, mode = ?, from_city = ?, to_city = ?, via = ?, distance_km = ?, estimated_duration = ?, base_price = ?, status = ? WHERE id = ?',
            [r.companyId || null, r.mode || 'bus', r.fromCity, r.toCity, r.via || null, r.distanceKm ?? null, r.estimatedDuration || null, Number(r.basePrice) || 0, r.status || 'Active', r.id],
          );
        } else {
          await tx.execute(
            'INSERT INTO routes (id, company_id, mode, from_city, to_city, via, distance_km, estimated_duration, base_price, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [r.id, r.companyId || null, r.mode || 'bus', r.fromCity, r.toCity, r.via || null, r.distanceKm ?? null, r.estimatedDuration || null, Number(r.basePrice) || 0, r.status || 'Active', r.createdAt || nowIso],
          );
        }
        await tx.execute('DELETE FROM route_stops WHERE route_id = ?', [r.id]);
        const stops = Array.isArray(r.stops) ? r.stops : [];
        for (let i = 0; i < stops.length; i++) {
          const st = stops[i];
          await tx.execute(
            'INSERT INTO route_stops (id, route_id, stop_order, city_name, terminal_name, stopover_minutes, offset_minutes) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [st.id || shortUid('rs'), r.id, st.stopOrder || (i + 1), st.cityName, st.terminalName || null, Number(st.stopoverMinutes) || 0, Number(st.offsetMinutes) || 0],
          );
        }
      });
      invalidateCacheFor(store);
      return this.getRoute(r.id);
    },
    async deleteRoute(id) {
      try {
        await db.transaction(async (tx) => {
          await tx.execute('DELETE FROM route_stops WHERE route_id = ?', [id]);
          await tx.execute('DELETE FROM routes WHERE id = ?', [id]);
        });
      } catch (err) {
        if (err && err.code === '42501') {
          await db.execute("UPDATE routes SET status = 'Archived' WHERE id = ?", [id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return true;
    },

    // ---------- Buses ----------
    async listBuses() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${BUSES_COLS} FROM buses WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY operator ASC, id ASC`)).map(mapBus);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listBuses.fallback', err);
          if (err.code === '42P01') return DEFAULT_BUSES.map((b) => ({ ...b, createdAt: null, updatedAt: null }));
          return (await db.query("SELECT id, operator, type, from_city, to_city, via, times, classes, image, status FROM buses WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY operator ASC, id ASC")).map(mapBus);
        }
        throw err;
      }
    },
    async getBus(id) {
      await runCatalogSeed();
      try {
        return mapBus((await db.query(`SELECT ${BUSES_COLS} FROM buses WHERE id = ?`, [id]))[0]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError && err.code !== '42P01') {
          safeLogDbError('getBus.fallback', err);
          return mapBus((await db.query('SELECT id, operator, type, from_city, to_city, via, times, classes, image, status FROM buses WHERE id = ?', [id]))[0]);
        }
        throw err;
      }
    },
    async saveBus(b) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      const existing = await db.query('SELECT id FROM buses WHERE id = ?', [b.id]);
      if (existing.length) {
        await db.execute(
          `UPDATE buses SET company_id = ?, operator = ?, bus_name = ?, registration_number = ?, model = ?, type = ?, total_seats = ?, seat_layout_id = ?,
            from_city = ?, to_city = ?, via = ?, times = ?, classes = ?, facilities = ?, description = ?, image = ?, maintenance_status = ?, status = ?, updated_at = ?
           WHERE id = ?`,
          [
            b.companyId || null, b.operator, b.busName || b.operator, b.registrationNumber || null, b.model || null, b.type,
            Number(b.totalSeats) || 32, b.seatLayoutId || null, b.from, b.to, b.via || null,
            JSON.stringify(b.times || ['07:30 AM', '04:30 PM']), JSON.stringify(b.classes || []), JSON.stringify(b.facilities || []),
            b.description || null, b.image || null, b.maintenanceStatus || 'Operational', b.status || 'Active', nowIso, b.id,
          ],
        );
      } else {
        await db.execute(
          `INSERT INTO buses (id, company_id, operator, bus_name, registration_number, model, type, total_seats, seat_layout_id, from_city, to_city, via, times, classes, facilities, description, image, maintenance_status, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            b.id, b.companyId || null, b.operator, b.busName || b.operator, b.registrationNumber || null, b.model || null, b.type,
            Number(b.totalSeats) || 32, b.seatLayoutId || null, b.from, b.to, b.via || null,
            JSON.stringify(b.times || ['07:30 AM', '04:30 PM']), JSON.stringify(b.classes || []), JSON.stringify(b.facilities || []),
            b.description || null, b.image || null, b.maintenanceStatus || 'Operational', b.status || 'Active', b.createdAt || nowIso, nowIso,
          ],
        );
      }
      invalidateCacheFor(store);
      return this.getBus(b.id);
    },
    async countBusDependencies(id) {
      const schRows = await db.query('SELECT schedule_id FROM schedules WHERE bus_id = ?', [id]);
      const schIds = schRows.map((r) => r.schedule_id);
      let bookingCount = await count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0 AND bus_id = ?', [id]);
      if (schIds.length) {
        const placeholders = schIds.map(() => '?').join(', ');
        bookingCount += await count(
          `SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0 AND (bus_id IS NULL OR bus_id <> ?) AND schedule_id IN (${placeholders})`,
          [id, ...schIds],
        );
      }
      return { bookings: bookingCount, schedules: schIds.length };
    },
    async getBusBookingHistory(busId) {
      const schRows = await db.query('SELECT schedule_id FROM schedules WHERE bus_id = ?', [busId]);
      const schIds = schRows.map((r) => r.schedule_id);
      if (!schIds.length) {
        return (await db.query(`SELECT ${COLUMNS} FROM bookings WHERE is_archived = 0 AND bus_id = ? ORDER BY created_at DESC LIMIT 200`, [busId])).map(mapBooking);
      }
      const placeholders = schIds.map(() => '?').join(', ');
      return (await db.query(
        `SELECT ${COLUMNS} FROM bookings WHERE is_archived = 0 AND (bus_id = ? OR schedule_id IN (${placeholders})) ORDER BY created_at DESC LIMIT 200`,
        [busId, ...schIds],
      )).map(mapBooking);
    },
    async deleteBus(id) {
      let res;
      try {
        res = await db.execute('DELETE FROM buses WHERE id = ?', [id]);
      } catch (err) {
        if (err && err.code === '42501') {
          res = await db.execute("UPDATE buses SET status = 'Archived', updated_at = ? WHERE id = ?", [new Date().toISOString(), id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- Visual Seat Layouts & Per-Seat Config ----------
    async listSeatLayouts() {
      await runCatalogSeed();
      let layouts = [];
      let seatRows = [];
      try {
        [layouts, seatRows] = await Promise.all([
          db.query(`SELECT ${SEAT_LAYOUTS_COLS} FROM bus_seat_layouts ORDER BY created_at ASC, name ASC`),
          db.query(`SELECT ${BUS_SEATS_COLS} FROM bus_seats ORDER BY layout_id ASC, deck ASC, row_no ASC, col_no ASC`),
        ]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listSeatLayouts.fallback', err);
          if (err.code === '42P01') return DEFAULT_SEAT_LAYOUTS.map((l) => ({ ...l }));
          try {
            layouts = await db.query('SELECT id, company_id, bus_id, name, bus_type, arrangement, rows_count, cols_count, aisle_after_cols, has_upper_deck FROM bus_seat_layouts ORDER BY name ASC');
          } catch {
            return DEFAULT_SEAT_LAYOUTS.map((l) => ({ ...l }));
          }
          try {
            seatRows = await db.query('SELECT id, layout_id, bus_id, seat_number, row_no, col_no, deck, category, position_type, fare_override, status FROM bus_seats ORDER BY layout_id ASC, deck ASC, row_no ASC, col_no ASC');
          } catch {
            seatRows = [];
          }
        } else {
          throw err;
        }
      }
      const byLayout = new Map();
      for (const s of seatRows) {
        if (!byLayout.has(s.layout_id)) byLayout.set(s.layout_id, []);
        byLayout.get(s.layout_id).push(mapBusSeat(s));
      }
      return layouts.map((l) => mapSeatLayout(l, byLayout.get(l.id) || []));
    },
    async listSeatLayoutSummaries() {
      await runCatalogSeed();
      try {
        const rows = await db.query(
          `SELECT
             l.id, l.company_id, l.bus_id,
             COUNT(s.id) AS total_seats,
             SUM(CASE WHEN s.status = 'Available' THEN 1 ELSE 0 END) AS available_seats,
             SUM(CASE WHEN s.status IN ('Unavailable', 'Maintenance', 'Reserved', 'Booked') THEN 1 ELSE 0 END) AS blocked_seats
           FROM bus_seat_layouts l
           LEFT JOIN bus_seats s ON s.layout_id = l.id
           GROUP BY l.id, l.company_id, l.bus_id`,
        );
        return rows.map((r) => ({
          id: r.id,
          companyId: r.company_id || null,
          busId: r.bus_id || null,
          totalSeats: num(r.total_seats),
          availableSeats: num(r.available_seats),
          blockedSeats: num(r.blocked_seats),
        }));
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listSeatLayoutSummaries.fallback', err);
          return [];
        }
        throw err;
      }
    },
    async getSeatLayout(id) {
      await runCatalogSeed();
      try {
        const [layoutRows, seatRows] = await Promise.all([
          db.query(`SELECT ${SEAT_LAYOUTS_COLS} FROM bus_seat_layouts WHERE id = ?`, [id]),
          db.query(`SELECT ${BUS_SEATS_COLS} FROM bus_seats WHERE layout_id = ? ORDER BY deck ASC, row_no ASC, col_no ASC`, [id]),
        ]);
        if (!layoutRows[0]) return null;
        return mapSeatLayout(layoutRows[0], seatRows.map(mapBusSeat));
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('getSeatLayout.fallback', err);
          return DEFAULT_SEAT_LAYOUTS.find((l) => l.id === id) || null;
        }
        throw err;
      }
    },
    async getSeatLayoutByBusId(busId) {
      await runCatalogSeed();
      try {
        const bus = (await db.query('SELECT seat_layout_id FROM buses WHERE id = ?', [busId]))[0];
        if (bus && bus.seat_layout_id) {
          const byLink = await this.getSeatLayout(bus.seat_layout_id);
          if (byLink) return byLink;
        }
        const row = (await db.query('SELECT id FROM bus_seat_layouts WHERE bus_id = ? LIMIT 1', [busId]))[0];
        if (!row) return null;
        return this.getSeatLayout(row.id);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('getSeatLayoutByBusId.fallback', err);
          return DEFAULT_SEAT_LAYOUTS.find((l) => l.busId === busId) || null;
        }
        throw err;
      }
    },
    async countActiveSeatBookings({ busId = null, layoutId = null, seatNumbers = null } = {}) {
      let rows = [];
      if (busId) {
        rows = await db.query(
          `SELECT b.seats FROM bookings b
           LEFT JOIN schedules s ON b.schedule_id = s.schedule_id
           WHERE b.is_archived = 0 AND b.status NOT IN ('Cancelled', 'Rejected')
             AND (b.bus_id = ? OR s.bus_id = ?)`,
          [busId, busId],
        );
      } else if (layoutId) {
        rows = await db.query(
          `SELECT b.seats FROM bookings b
           LEFT JOIN schedules s ON b.schedule_id = s.schedule_id
           LEFT JOIN buses bu ON b.bus_id = bu.id OR s.bus_id = bu.id
           WHERE b.is_archived = 0 AND b.status NOT IN ('Cancelled', 'Rejected')
             AND (s.seat_layout_id = ? OR bu.seat_layout_id = ?)`,
          [layoutId, layoutId],
        );
      }
      if (!seatNumbers) return rows.length;
      const target = new Set(seatNumbers.map((s) => String(s).toUpperCase()));
      let hits = 0;
      for (const r of rows) {
        const sList = safeJsonParse(r.seats, []);
        if (sList.some((s) => target.has(String(s).toUpperCase()))) hits += 1;
      }
      return hits;
    },
    async saveSeatLayout(layout) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      const seats = Array.isArray(layout.seats) && layout.seats.length
        ? layout.seats
        : buildSeatsFromLayout(layout);

      await db.transaction(async (tx) => {
        const existing = await tx.query('SELECT id FROM bus_seat_layouts WHERE id = ?', [layout.id]);
        if (existing.length) {
          await tx.execute(
            `UPDATE bus_seat_layouts SET company_id = ?, bus_id = ?, name = ?, bus_type = ?, arrangement = ?, rows_count = ?, cols_count = ?,
              aisle_after_cols = ?, driver_position = ?, door_position = ?, has_upper_deck = ?, config_json = ?, updated_at = ?
             WHERE id = ?`,
            [
              layout.companyId || null, layout.busId || null, layout.name, layout.busType || 'Business Class',
              layout.arrangement || '2x2', Number(layout.rowsCount) || 8, Number(layout.colsCount) || 4,
              JSON.stringify(layout.aisleAfterCols || [2]), layout.driverPosition || 'left', layout.doorPosition || 'left',
              layout.hasUpperDeck ? 1 : 0, JSON.stringify(layout.config || {}), nowIso, layout.id,
            ],
          );
        } else {
          await tx.execute(
            `INSERT INTO bus_seat_layouts (id, company_id, bus_id, name, bus_type, arrangement, rows_count, cols_count, aisle_after_cols, driver_position, door_position, has_upper_deck, config_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              layout.id, layout.companyId || null, layout.busId || null, layout.name, layout.busType || 'Business Class',
              layout.arrangement || '2x2', Number(layout.rowsCount) || 8, Number(layout.colsCount) || 4,
              JSON.stringify(layout.aisleAfterCols || [2]), layout.driverPosition || 'left', layout.doorPosition || 'left',
              layout.hasUpperDeck ? 1 : 0, JSON.stringify(layout.config || {}), layout.createdAt || nowIso, nowIso,
            ],
          );
        }
        await tx.execute('DELETE FROM bus_seats WHERE layout_id = ?', [layout.id]);
        if (seats.length) {
          const seatRows = seats.map((s) => [
            s.id || `${layout.id}:${s.seatNumber}:${s.deck || 'main'}`,
            layout.id,
            layout.busId || null,
            s.seatNumber,
            Number(s.rowNo) || 1,
            Number(s.colNo) || 1,
            s.deck || 'main',
            s.category || 'Standard',
            s.positionType || 'window',
            s.fareOverride != null && s.fareOverride !== '' ? Number(s.fareOverride) : null,
            s.status || 'Available',
            s.lockReason || null,
            s.updatedBy || 'admin',
            nowIso,
          ]);
          const cols = ['id', 'layout_id', 'bus_id', 'seat_number', 'row_no', 'col_no', 'deck', 'category', 'position_type', 'fare_override', 'status', 'lock_reason', 'updated_by', 'updated_at'];
          const ph = `(${cols.map(() => '?').join(', ')})`;
          for (let i = 0; i < seatRows.length; i += 30) {
            const chunk = seatRows.slice(i, i + 30);
            const valuesSql = chunk.map(() => ph).join(', ');
            const params = [];
            for (const r of chunk) {
              for (const v of r) params.push(v);
            }
            await tx.execute(`INSERT INTO bus_seats (${cols.join(', ')}) VALUES ${valuesSql}`, params);
          }
        }
        if (layout.busId) {
          await tx.execute('UPDATE buses SET seat_layout_id = ?, total_seats = ?, updated_at = ? WHERE id = ?', [layout.id, seats.length, nowIso, layout.busId]);
        }
      });
      invalidateCacheFor(store);
      return this.getSeatLayout(layout.id);
    },
    async updateBusSeatStatus(layoutId, seatNumberOrId, updates = {}) {
      const nowIso = new Date().toISOString();
      const rows = await db.query(
        `SELECT ${BUS_SEATS_COLS} FROM bus_seats WHERE layout_id = ? AND (UPPER(id) = UPPER(?) OR UPPER(seat_number) = UPPER(?)) LIMIT 1`,
        [layoutId, seatNumberOrId, seatNumberOrId],
      );
      if (!rows[0]) return null;
      const seat = rows[0];
      await db.execute(
        'UPDATE bus_seats SET status = ?, category = ?, fare_override = ?, lock_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?',
        [
          updates.status || seat.status,
          updates.category || seat.category,
          updates.fareOverride !== undefined ? (updates.fareOverride != null && updates.fareOverride !== '' ? Number(updates.fareOverride) : null) : seat.fare_override,
          updates.lockReason !== undefined ? updates.lockReason : seat.lock_reason,
          updates.updatedBy || 'admin',
          nowIso,
          seat.id,
        ],
      );
      invalidateCacheFor(store);
      return mapBusSeat((await db.query(`SELECT ${BUS_SEATS_COLS} FROM bus_seats WHERE id = ?`, [seat.id]))[0]);
    },
    async deleteSeatLayout(id) {
      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM bus_seats WHERE layout_id = ?', [id]);
        await tx.execute('DELETE FROM bus_seat_layouts WHERE id = ?', [id]);
      });
      invalidateCacheFor(store);
      return true;
    },

    // ---------- Schedules ----------
    async listSchedules() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${SCHEDULES_COLS} FROM schedules WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY departure_time ASC, schedule_id ASC`)).map(mapSchedule);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listSchedules.fallback', err);
          if (err.code === '42P01') return DEFAULT_SCHEDULES.map((s) => ({ ...s, createdAt: null, updatedAt: null }));
          return (await db.query(
            "SELECT schedule_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available, status FROM schedules WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY departure_time ASC, schedule_id ASC",
          )).map(mapSchedule);
        }
        throw err;
      }
    },
    async getSchedule(id) {
      await runCatalogSeed();
      try {
        return mapSchedule((await db.query(`SELECT ${SCHEDULES_COLS} FROM schedules WHERE schedule_id = ?`, [id]))[0]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError && err.code !== '42P01') {
          safeLogDbError('getSchedule.fallback', err);
          return mapSchedule((await db.query(
            'SELECT schedule_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available, status FROM schedules WHERE schedule_id = ?',
            [id],
          ))[0]);
        }
        throw err;
      }
    },
    async saveSchedule(s) {
      await runCatalogSeed();
      const nowIso = new Date().toISOString();
      const existing = await db.query('SELECT schedule_id FROM schedules WHERE schedule_id = ?', [s.schedule_id]);
      if (existing.length) {
        await db.execute(
          `UPDATE schedules SET company_id = ?, bus_id = ?, seat_layout_id = ?, route_id = ?, vehicle_id = ?, operator = ?, bus_name = ?, category = ?,
            seat_layout = ?, bus_type = ?, from_city = ?, to_city = ?, via = ?, from_terminal = ?, to_terminal = ?, departure_time = ?,
            arrival_time = ?, ticket_price = ?, category_fares = ?, schedule_date = ?, seats_available = ?, status = ?, updated_at = ?
           WHERE schedule_id = ?`,
          [
            s.companyId || null, s.busId || null, s.seatLayoutId || null, s.routeId || null, s.vehicleId || null,
            s.operator, s.bus_name, s.category || 'Sleeper', s.seat_layout || '2x1', s.bus_type || s.category || 'Sleeper Bus',
            s.from_city, s.to_city, s.via || null, s.from_terminal, s.to_terminal, s.departure_time, s.arrival_time,
            Number(s.ticket_price) || 0, JSON.stringify(s.categoryFares || {}), s.scheduleDate || 'daily',
            Number(s.seats_available) || 32, s.status || 'Active', nowIso, s.schedule_id,
          ],
        );
      } else {
        await db.execute(
          `INSERT INTO schedules (schedule_id, company_id, bus_id, seat_layout_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, category_fares, schedule_date, seats_available, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.schedule_id, s.companyId || null, s.busId || null, s.seatLayoutId || null, s.routeId || null, s.vehicleId || null,
            s.operator, s.bus_name, s.category || 'Sleeper', s.seat_layout || '2x1', s.bus_type || s.category || 'Sleeper Bus',
            s.from_city, s.to_city, s.via || null, s.from_terminal, s.to_terminal, s.departure_time, s.arrival_time,
            Number(s.ticket_price) || 0, JSON.stringify(s.categoryFares || {}), s.scheduleDate || 'daily',
            Number(s.seats_available) || 32, s.status || 'Active', s.createdAt || nowIso, nowIso,
          ],
        );
      }
      invalidateCacheFor(store);
      return this.getSchedule(s.schedule_id);
    },
    async deleteSchedule(id) {
      let res;
      try {
        res = await db.execute('DELETE FROM schedules WHERE schedule_id = ?', [id]);
      } catch (err) {
        if (err && err.code === '42501') {
          res = await db.execute("UPDATE schedules SET status = 'Archived', updated_at = ? WHERE schedule_id = ?", [new Date().toISOString(), id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- Cars ----------
    async listCars() {
      await runCatalogSeed();
      try {
        return (await db.query(`SELECT ${CARS_COLS} FROM cars WHERE COALESCE(status, 'Active') <> 'Archived' ORDER BY car_id ASC`)).map(mapCar);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listCars.fallback', err);
          if (err.code === '42P01') return DEFAULT_CARS.map((c) => ({ ...c }));
          return (await db.query('SELECT car_id, model, type, seats, daily_rate, image_2d_url, features, available FROM cars ORDER BY car_id ASC')).map(mapCar);
        }
        throw err;
      }
    },
    async getCar(id) {
      await runCatalogSeed();
      try {
        return mapCar((await db.query(`SELECT ${CARS_COLS} FROM cars WHERE car_id = ?`, [id]))[0]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError && err.code !== '42P01') {
          safeLogDbError('getCar.fallback', err);
          return mapCar((await db.query('SELECT car_id, model, type, seats, daily_rate, image_2d_url, features, available FROM cars WHERE car_id = ?', [id]))[0]);
        }
        throw err;
      }
    },
    async saveCar(c) {
      await runCatalogSeed();
      const existing = await db.query('SELECT car_id FROM cars WHERE car_id = ?', [c.car_id]);
      if (existing.length) {
        await db.execute(
          'UPDATE cars SET vehicle_id = ?, model = ?, type = ?, seats = ?, daily_rate = ?, image_2d_url = ?, features = ?, fares = ?, available = ?, status = ? WHERE car_id = ?',
          [c.vehicleId || c.car_id, c.model, c.type, Number(c.seats) || 4, Number(c.daily_rate) || 5000, c.image_2d_url || null, JSON.stringify(c.features || []), JSON.stringify(c.fares || null), c.available !== false ? 1 : 0, c.status || 'Active', c.car_id],
        );
      } else {
        await db.execute(
          'INSERT INTO cars (car_id, vehicle_id, model, type, seats, daily_rate, image_2d_url, features, fares, available, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [c.car_id, c.vehicleId || c.car_id, c.model, c.type, Number(c.seats) || 4, Number(c.daily_rate) || 5000, c.image_2d_url || null, JSON.stringify(c.features || []), JSON.stringify(c.fares || null), c.available !== false ? 1 : 0, c.status || 'Active'],
        );
      }
      invalidateCacheFor(store);
      return this.getCar(c.car_id);
    },
    async deleteCar(id) {
      let res;
      try {
        res = await db.execute('DELETE FROM cars WHERE car_id = ?', [id]);
      } catch (err) {
        if (err && err.code === '42501') {
          res = await db.execute("UPDATE cars SET available = 0, status = 'Archived' WHERE car_id = ?", [id]);
        } else {
          throw err;
        }
      }
      invalidateCacheFor(store);
      return Boolean(res.affectedRows);
    },

    // ---------- bookings & payments ----------
    takenSeats: (slotKey) => takenSeats(db, slotKey),

    async createBooking({ booking, slotKey, baseline = [], scheduleId = null, requesterUserId = null, idempotencyKey = null }) {
      const cleanIdempKey = clamp(idempotencyKey || booking.idempotencyKey || booking.idempotency_key || null, 80) || null;
      const cleanTxId = clamp(booking.transactionId || booking.transaction_id || null, 80) || null;
      const lead = (Array.isArray(booking.passengers) && booking.passengers[0]) || {};
      const reqPhoneKey = phoneKey(booking.contactPhone || lead.phone || '');
      const requestedSeats = Array.isArray(booking.seats) ? booking.seats.map(String) : [];

      const findIdempotentReplay = async (q) => {
        if (cleanIdempKey) {
          const rows = await q.query(
            `SELECT ${COLUMNS} FROM bookings WHERE LOWER(TRIM(idempotency_key)) = LOWER(TRIM(?)) AND is_archived = 0 LIMIT 1`,
            [cleanIdempKey],
          );
          if (rows[0]) return markIdempotentReplay(mapBooking(rows[0]));
        }
        return null;
      };

      const checkTransactionConflictOrReplay = async (q) => {
        if (!cleanTxId) return null;
        const rows = await q.query(
          `SELECT ${COLUMNS} FROM bookings WHERE LOWER(TRIM(transaction_id)) = LOWER(TRIM(?)) AND status <> 'Rejected' AND is_archived = 0 LIMIT 1`,
          [cleanTxId],
        );
        if (!rows[0]) return null;
        const existing = mapBooking(rows[0]);
        const sameSlot = rows[0].slot_key
          ? rows[0].slot_key === slotKey
          : (existing.date === booking.date && existing.type === booking.type);
        const sameOwner = (reqPhoneKey && rows[0].phone_key === reqPhoneKey)
          || (booking.userId && existing.userId && String(booking.userId) === String(existing.userId));
        if (sameSlot && sameOwner && sameSeatSet(existing.seats, requestedSeats)) {
          return markIdempotentReplay(existing);
        }
        throw conflict('This transaction ID has already been used for another booking');
      };

      const maxAttempts = 3;
      let regenerateIds = false;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await db.transaction(async (tx) => {
            const idempHit = await findIdempotentReplay(tx);
            if (idempHit) return idempHit;

            const txHit = await checkTransactionConflictOrReplay(tx);
            if (txHit) return txHit;

            if (scheduleId && requestedSeats.length) {
              const now = Date.now();
              await tx.execute('DELETE FROM seat_locks WHERE expires_at <= ?', [now]);
              const locks = await tx.query('SELECT seat_id, user_id, expires_at FROM seat_locks WHERE schedule_id = ? AND expires_at > ?', [scheduleId, now]);
              const heldByOther = requestedSeats.filter((seat) => locks.some(
                (l) => String(l.seat_id).toUpperCase() === seat.toUpperCase()
                  && Number(l.expires_at) > now
                  && (!requesterUserId || String(l.user_id) !== String(requesterUserId)),
              ));
              if (heldByOther.length) {
                throw conflict('One or more selected seats are currently held by another passenger', { unavailable: heldByOther });
              }
            }

            // Reject seats marked Unavailable, Maintenance, or Admin-Reserved on the configured bus seat layout
            const layoutId = booking.seatLayoutId || null;
            if (layoutId && requestedSeats.length) {
              const blockedRows = await tx.query(
                "SELECT seat_number, status FROM bus_seats WHERE layout_id = ? AND status IN ('Unavailable', 'Maintenance', 'Reserved', 'Booked')",
                [layoutId],
              );
              const blockedSet = new Set(blockedRows.map((r) => String(r.seat_number).toUpperCase()));
              const blockedHit = requestedSeats.filter((s) => blockedSet.has(String(s).toUpperCase()));
              if (blockedHit.length) {
                throw conflict('One or more selected seats are currently blocked or unavailable', { unavailable: blockedHit });
              }
            }

            const taken = new Set([...baseline, ...(await takenSeats(tx, slotKey))].map((s) => String(s).trim().toUpperCase()));
            const clash = requestedSeats.filter((s) => taken.has(String(s).trim().toUpperCase()));
            if (clash.length) {
              throw conflict('Some seats were just booked by someone else', { unavailable: clash });
            }

            let id = (!regenerateIds && booking.id) ? String(booking.id) : null;
            if (!id) {
              do {
                id = bookingRef();
              } while ((await tx.query('SELECT id FROM bookings WHERE id = ?', [id])).length);
            }

            let tkt = (!regenerateIds && (booking.ticketNumber || booking.ticket_number))
              ? String(booking.ticketNumber || booking.ticket_number)
              : null;
            if (!tkt && (booking.type === 'bus' || !booking.id)) {
              do {
                tkt = ticketRef();
              } while (
                (await tx.query('SELECT id FROM bookings WHERE UPPER(TRIM(ticket_number)) = UPPER(TRIM(?)) AND is_archived = 0', [tkt])).length
                || (await tx.query('SELECT id FROM tickets WHERE UPPER(TRIM(ticket_number)) = UPPER(TRIM(?))', [tkt])).length
              );
            }

            const saved = {
              ...booking,
              id,
              booking_ref: id,
              ticketNumber: tkt || id,
              ticket_number: tkt || id,
              scheduleId: scheduleId || booking.scheduleId || null,
              idempotencyKey: cleanIdempKey,
            };
            await insertBooking(tx, saved, slotKey);
            if (scheduleId && requestedSeats.length) {
              for (const seat of requestedSeats) {
                const lk = `${scheduleId}|${String(seat).trim().toUpperCase()}`;
                if (requesterUserId) {
                  await tx.execute('DELETE FROM seat_locks WHERE lock_key = ? AND user_id = ?', [lk, requesterUserId]);
                } else {
                  await tx.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lk]);
                }
              }
            }
            return saved;
          });
        } catch (err) {
          if (err instanceof HttpError) throw err;

          if (err instanceof SerializationFailureError) {
            safeLogDbError(`createBooking.serialization(attempt=${attempt})`, err);
            if (attempt < maxAttempts) {
              await sleep(15 + crypto.randomInt(0, 30));
              continue;
            }
            throw conflict('These seats are being booked simultaneously. Please try again.');
          }

          if (err instanceof DuplicateKeyError) {
            const metaText = `${err.constraint || ''} ${err.message || ''}`.toLowerCase();
            if (metaText.includes('idempotency_key')) {
              const replay = await findIdempotentReplay(db);
              if (replay) return replay;
            }
            if (metaText.includes('transaction_id') || metaText.includes('transaction_ref')) {
              const replay = await checkTransactionConflictOrReplay(db);
              if (replay) return replay;
              throw conflict('This transaction ID has already been used for another booking');
            }
            const isSeatConflict = metaText.includes('booking_seats') || metaText.includes('uq_seats') || metaText.includes('slot_key');
            if (!isSeatConflict && (!booking.id || regenerateIds || metaText.includes('bookings_pkey') || metaText.includes('ticket_number')) && attempt < maxAttempts) {
              safeLogDbError(`createBooking.idCollision(attempt=${attempt})`, err);
              regenerateIds = true;
              continue;
            }
            throw conflict('Some seats were just booked by someone else', { unavailable: booking.seats });
          }

          if (err instanceof DatabaseConstraintError) {
            safeLogDbError('createBooking.constraint', err);
            throw badRequest('Invalid booking data. Please verify all required passenger and schedule fields.');
          }

          if (err instanceof DatabaseUnavailableError) {
            safeLogDbError('createBooking.unavailable', err);
            throw new HttpError(503, 'Database service is temporarily unavailable. Please try again shortly.');
          }

          safeLogDbError('createBooking.unexpected', err);
          throw err;
        }
      }

      throw conflict('Could not complete booking due to concurrent activity. Please try again.');
    },

    async getBooking(id) { return mapBooking((await db.query(`SELECT ${COLUMNS} FROM bookings WHERE id = ? AND is_archived = 0`, [id]))[0]); },

    async findBookingByRef(ref) {
      const clean = String(ref || '').trim();
      if (!clean) return null;
      return mapBooking((await db.query(`SELECT ${COLUMNS} FROM bookings WHERE UPPER(TRIM(id)) = UPPER(TRIM(?)) AND is_archived = 0 LIMIT 1`, [clean]))[0]);
    },

    async findBookingByTicketOrRef(refOrTicket) {
      const clean = String(refOrTicket || '').trim();
      if (!clean) return null;
      return mapBooking((await db.query(
        `SELECT ${COLUMNS} FROM bookings WHERE (UPPER(TRIM(id)) = UPPER(TRIM(?)) OR UPPER(TRIM(COALESCE(ticket_number, ''))) = UPPER(TRIM(?))) AND is_archived = 0 LIMIT 1`,
        [clean, clean],
      ))[0]);
    },

    async cancelBooking(id, whenIso) {
      return db.transaction(async (tx) => {
        const changed = await tx.execute(
          'UPDATE bookings SET status = ?, cancelled_at = ? WHERE id = ? AND status != ? AND is_archived = 0',
          ['Cancelled', whenIso, id, 'Cancelled'],
        );
        if (!changed.affectedRows) return null;
        await tx.execute(
          'UPDATE booking_seats SET is_active = 0, active_slot_seat = NULL, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
          [whenIso, id],
        );
        await tx.execute(
          "UPDATE payments SET status = ?, updated_at = ? WHERE booking_id = ? AND status NOT IN ('Verified', 'Refunded')",
          ['Cancelled', whenIso, id],
        );
        await tx.execute('UPDATE tickets SET status = ?, updated_at = ? WHERE booking_id = ?', ['Cancelled', whenIso, id]);
        return mapBooking((await tx.query(`SELECT ${COLUMNS} FROM bookings WHERE id = ? AND is_archived = 0`, [id]))[0]);
      });
    },

    async updateBookingStatus(id, status, whenIso, { adminEmail = null } = {}) {
      const nowIso = whenIso || new Date().toISOString();
      return db.transaction(async (tx) => {
        const changed = await tx.execute('UPDATE bookings SET status = ? WHERE id = ? AND is_archived = 0', [status, id]);
        if (!changed.affectedRows) return null;
        if (status === 'Confirmed') {
          await tx.execute('UPDATE bookings SET payment_verified = 1, verified_at = ?, verified_by = ? WHERE id = ?', [nowIso, adminEmail, id]);
          await tx.execute("UPDATE payments SET status = 'Verified', verified_at = ?, verified_by = ?, updated_at = ? WHERE booking_id = ?", [nowIso, adminEmail, nowIso, id]);
        } else if (status === 'Pending Verification' || status === 'Pending' || status === 'Payment Pending' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET payment_verified = 0 WHERE id = ?', [id]);
          await tx.execute('UPDATE payments SET status = ?, verified_at = NULL, verified_by = NULL, updated_at = ? WHERE booking_id = ?', [status, nowIso, id]);
        }
        if (status === 'Cancelled' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET cancelled_at = COALESCE(cancelled_at, ?) WHERE id = ?', [nowIso, id]);
          if (status === 'Cancelled') {
            await tx.execute("UPDATE payments SET status = ?, updated_at = ? WHERE booking_id = ? AND status NOT IN ('Verified', 'Refunded')", [status, nowIso, id]);
          }
          await tx.execute(
            'UPDATE booking_seats SET is_active = 0, active_slot_seat = NULL, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
            [nowIso, id],
          );
        }
        await tx.execute('UPDATE tickets SET status = ?, updated_at = ? WHERE booking_id = ?', [status, nowIso, id]);
        return mapBooking((await tx.query(`SELECT ${COLUMNS} FROM bookings WHERE id = ? AND is_archived = 0`, [id]))[0]);
      });
    },

    async listPayments(limit = 500) {
      const rows = await db.query(
        `SELECT ${PAYMENTS_COLS}, b.operator_name, b.company_id AS b_company_id, b.contact_name, b.contact_phone, b.from_city, b.to_city, b.travel_date, b.status AS booking_status, b.ticket_number
         FROM payments p
         INNER JOIN bookings b ON p.booking_id = b.id
         WHERE b.is_archived = 0
         ORDER BY p.created_at DESC LIMIT ${Number(limit) || 500}`,
      );
      return rows.map((r) => ({
        id: r.id,
        bookingId: r.booking_id,
        companyId: r.company_id || r.b_company_id || null,
        method: r.method,
        transactionRef: r.transaction_ref || null,
        amount: Number(r.amount) || 0,
        currency: r.currency || 'PKR',
        status: r.status,
        note: r.payment_status_note || null,
        verifiedAt: r.verified_at || null,
        verifiedBy: r.verified_by || null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        operatorName: r.operator_name,
        customerName: r.contact_name,
        customerPhone: r.contact_phone,
        from: r.from_city,
        to: r.to_city,
        travelDate: r.travel_date,
        bookingStatus: r.booking_status,
        ticketNumber: r.ticket_number || r.booking_id,
      }));
    },

    async updatePaymentStatus(bookingId, { paymentStatus, note = null, adminEmail = null }) {
      const nowIso = new Date().toISOString();
      return db.transaction(async (tx) => {
        const bRow = (await tx.query('SELECT id, status FROM bookings WHERE id = ? AND is_archived = 0', [bookingId]))[0];
        if (!bRow) return null;

        if (paymentStatus === 'Verified') {
          await tx.execute(
            'UPDATE payments SET status = ?, payment_status_note = COALESCE(?, payment_status_note), verified_at = ?, verified_by = ?, updated_at = ? WHERE booking_id = ?',
            ['Verified', note, nowIso, adminEmail, nowIso, bookingId],
          );
          const nextBookingStatus = (bRow.status === 'Pending Verification' || bRow.status === 'Pending' || bRow.status === 'Under Review') ? 'Confirmed' : bRow.status;
          await tx.execute(
            'UPDATE bookings SET status = ?, payment_verified = 1, verified_at = ?, verified_by = ? WHERE id = ?',
            [nextBookingStatus, nowIso, adminEmail, bookingId],
          );
        } else if (paymentStatus === 'Rejected' || paymentStatus === 'Refunded') {
          const nextBookingStatus = paymentStatus === 'Rejected' ? 'Rejected' : 'Cancelled';
          await tx.execute(
            'UPDATE payments SET status = ?, payment_status_note = COALESCE(?, payment_status_note), verified_at = NULL, verified_by = NULL, updated_at = ? WHERE booking_id = ?',
            [paymentStatus, note, nowIso, bookingId],
          );
          await tx.execute(
            'UPDATE bookings SET status = ?, payment_verified = 0, cancelled_at = COALESCE(cancelled_at, ?) WHERE id = ?',
            [nextBookingStatus, nowIso, bookingId],
          );
          await tx.execute(
            'UPDATE booking_seats SET is_active = 0, active_slot_seat = NULL, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
            [nowIso, bookingId],
          );
        } else {
          const nextBookingStatus = bRow.status === 'Confirmed' ? 'Pending Verification' : bRow.status;
          await tx.execute(
            'UPDATE payments SET status = ?, payment_status_note = COALESCE(?, payment_status_note), verified_at = NULL, verified_by = NULL, updated_at = ? WHERE booking_id = ?',
            [paymentStatus, note, nowIso, bookingId],
          );
          await tx.execute(
            'UPDATE bookings SET status = ?, payment_verified = 0 WHERE id = ?',
            [nextBookingStatus, bookingId],
          );
        }

        const updatedBooking = mapBooking((await tx.query(`SELECT ${COLUMNS} FROM bookings WHERE id = ?`, [bookingId]))[0]);
        if (updatedBooking && updatedBooking.status) {
          await tx.execute('UPDATE tickets SET status = ?, updated_at = ? WHERE booking_id = ?', [updatedBooking.status, nowIso, bookingId]);
        }
        const updatedPayment = (await tx.query(`SELECT ${PAYMENT_SINGLE_COLS} FROM payments WHERE booking_id = ?`, [bookingId]))[0];
        return {
          booking: updatedBooking,
          payment: updatedPayment,
          paymentStatus: (updatedPayment && updatedPayment.status) || paymentStatus,
          bookingStatus: (updatedBooking && updatedBooking.status) || null,
        };
      });
    },

    async updateBookingPhone(id, { phone, passengerIndex = 0 }) {
      return db.transaction(async (tx) => {
        const row = (await tx.query('SELECT id, passengers, contact_phone FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0];
        if (!row) return null;
        const passengers = safeJsonParse(row.passengers, []);
        const idx = Number(passengerIndex) || 0;
        if (passengers[idx]) passengers[idx].phone = phone;
        const leadPhone = idx === 0 ? phone : (row.contact_phone || (passengers[0] && passengers[0].phone) || phone);
        await tx.execute(
          'UPDATE bookings SET passengers = ?, contact_phone = ?, phone_key = ? WHERE id = ?',
          [JSON.stringify(passengers), leadPhone, phoneKey(leadPhone), id],
        );
        return mapBooking((await tx.query(`SELECT ${COLUMNS} FROM bookings WHERE id = ? AND is_archived = 0`, [id]))[0]);
      });
    },

    async deleteBooking(id) {
      const nowIso = new Date().toISOString();
      return db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE booking_seats SET is_active = 0, active_slot_seat = NULL, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
          [nowIso, id],
        );
        const res = await tx.execute(
          'UPDATE bookings SET is_archived = 1, archived_at = COALESCE(archived_at, ?) WHERE id = ? AND is_archived = 0',
          [nowIso, id],
        );
        return Boolean(res.affectedRows);
      });
    },

    async listBookings(limit = 200) {
      return (await db.query(`SELECT ${COLUMNS} FROM bookings WHERE is_archived = 0 ORDER BY created_at DESC LIMIT ${Number(limit) || 200}`)).map(mapBooking);
    },

    async listBookingsByUser({ userId = null, email = null, limit = 500 } = {}) {
      const cleanId = userId ? String(userId).trim() : null;
      const cleanEmail = email ? String(email).trim().toLowerCase() : null;
      if (!cleanId && !cleanEmail) return [];
      const clauses = [];
      const params = [];
      if (cleanId) {
        clauses.push('user_id = ?');
        params.push(cleanId);
      }
      if (cleanEmail) {
        clauses.push("(user_id IS NULL AND LOWER(COALESCE(user_email, '')) = ?)");
        params.push(cleanEmail);
      }
      const rows = await db.query(
        `SELECT ${COLUMNS} FROM bookings WHERE is_archived = 0 AND (${clauses.join(' OR ')}) ORDER BY created_at DESC LIMIT ${Number(limit) || 500}`,
        params,
      );
      return rows.map(mapBooking);
    },

    // ---------- ticket OTPs & security audit logs ----------
    async invalidateActiveOtps(bookingId, phoneKeyValue, whenIso) {
      if (phoneKeyValue) {
        await db.execute(
          'UPDATE ticket_otps SET invalidated_at = ? WHERE booking_id = ? AND phone_key = ? AND used_at IS NULL AND invalidated_at IS NULL',
          [whenIso, bookingId, phoneKeyValue],
        );
      } else {
        await db.execute(
          'UPDATE ticket_otps SET invalidated_at = ? WHERE booking_id = ? AND used_at IS NULL AND invalidated_at IS NULL',
          [whenIso, bookingId],
        );
      }
    },

    async createOtpChallenge(rec) {
      await db.execute(
        `INSERT INTO ticket_otps (id, booking_id, phone_key, otp_hash, otp_salt, expires_at, attempts, max_attempts, used_at, invalidated_at, created_at_ms, created_at, request_ip)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rec.id, rec.bookingId, rec.phoneKey, rec.otpHash, rec.otpSalt, rec.expiresAt,
          rec.attempts || 0, rec.maxAttempts || 5, rec.usedAt || null, rec.invalidatedAt || null,
          rec.createdAtMs, rec.createdAt, rec.requestIp || null,
        ],
      );
      return rec;
    },

    async getLatestOtpChallenge(bookingId, phoneKeyValue) {
      const rows = await db.query(
        `SELECT ${OTP_COLS} FROM ticket_otps WHERE booking_id = ? AND phone_key = ? ORDER BY created_at_ms DESC LIMIT 1`,
        [bookingId, phoneKeyValue],
      );
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id, bookingId: r.booking_id, phoneKey: r.phone_key, otpHash: r.otp_hash, otpSalt: r.otp_salt,
        expiresAt: Number(r.expires_at), attempts: Number(r.attempts), maxAttempts: Number(r.max_attempts),
        usedAt: r.used_at || null, invalidatedAt: r.invalidated_at || null,
        createdAtMs: Number(r.created_at_ms), createdAt: r.created_at, requestIp: r.request_ip || null,
      };
    },

    async countRecentOtpRequests(bookingId, sinceMs) {
      return count('SELECT COUNT(*) AS n FROM ticket_otps WHERE booking_id = ? AND created_at_ms >= ?', [bookingId, sinceMs]);
    },

    async incrementOtpAttempts(id, { invalidate = false, whenIso = null } = {}) {
      await db.execute('UPDATE ticket_otps SET attempts = attempts + 1 WHERE id = ?', [id]);
      if (invalidate) {
        await db.execute('UPDATE ticket_otps SET invalidated_at = ? WHERE id = ? AND invalidated_at IS NULL', [whenIso || new Date().toISOString(), id]);
      }
      return true;
    },

    async consumeOtpChallenge(id, whenIso) {
      const res = await db.execute(
        'UPDATE ticket_otps SET used_at = ? WHERE id = ? AND used_at IS NULL AND invalidated_at IS NULL',
        [whenIso, id],
      );
      return Number(res.affectedRows || 0) === 1;
    },

    async addAuditLog(entry) {
      await db.execute(
        'INSERT INTO security_audit_logs (id, event_type, actor_type, actor_id, company_id, entity_type, entity_id, booking_id, ip_address, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          entry.id,
          entry.eventType,
          entry.actorType,
          entry.actorId || null,
          entry.companyId || null,
          entry.entityType || null,
          entry.entityId || null,
          entry.bookingId || null,
          entry.ipAddress || null,
          entry.details ? JSON.stringify(entry.details) : null,
          entry.createdAt,
        ],
      );
      return entry;
    },

    async listAuditLogs(limit = 200) {
      const rows = await db.query(`SELECT ${AUDIT_COLS} FROM security_audit_logs ORDER BY created_at DESC LIMIT ${Number(limit) || 200}`);
      return rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        actorType: r.actor_type,
        actorId: r.actor_id,
        companyId: r.company_id || null,
        entityType: r.entity_type || null,
        entityId: r.entity_id || null,
        bookingId: r.booking_id,
        ipAddress: r.ip_address,
        details: r.details ? safeJsonParse(r.details, null) : null,
        createdAt: r.created_at,
      }));
    },
    async listUserAuditLogs(userId, email, limit = 25) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rows = await db.query(
        `SELECT ${AUDIT_COLS} FROM security_audit_logs
         WHERE actor_type = 'customer'
           AND (actor_id = ? OR LOWER(actor_id) = ? OR entity_id = ?)
         ORDER BY created_at DESC LIMIT ${Number(limit) || 25}`,
        [userId, cleanEmail, userId],
      );
      return rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        entityType: r.entity_type || null,
        details: r.details ? safeJsonParse(r.details, null) : null,
        createdAt: r.created_at,
      }));
    },

    countBookings: () => count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0'),

    async listBookingsStatsProjection(limit = 2000) {
      let rows;
      try {
        rows = await db.query(
          `SELECT id, status, operator_name, company_id, bus_id, travel_date, total_amount, seats, created_at
           FROM bookings WHERE is_archived = 0 ORDER BY created_at DESC LIMIT ${Number(limit) || 2000}`,
        );
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('listBookingsStatsProjection.fallback', err);
          rows = await db.query(
            `SELECT id, status, operator_name, travel_date, total_amount, seats, created_at
             FROM bookings ORDER BY created_at DESC LIMIT ${Number(limit) || 2000}`,
          );
        } else {
          throw err;
        }
      }
      return rows.map((r) => ({
        id: r.id,
        status: r.status,
        operatorName: r.operator_name,
        companyId: r.company_id || null,
        busId: r.bus_id || null,
        date: r.travel_date ? String(r.travel_date).slice(0, 10) : null,
        totalAmount: num(r.total_amount),
        amount: { total: num(r.total_amount) },
        seats: safeJsonParse(r.seats, []),
        createdAt: r.created_at ? String(r.created_at) : null,
      }));
    },

    async stats({ todayUtc, todayPk, days }) {
      const textType = db.driver === 'mysql' ? 'CHAR' : 'TEXT';
      const createdDayExpr = `SUBSTR(CAST(created_at AS ${textType}), 1, 10)`;
      const travelDayExpr = `SUBSTR(CAST(travel_date AS ${textType}), 1, 10)`;
      let aggRows;
      let dailyRows;
      try {
        [aggRows, dailyRows] = await Promise.all([
          db.query(
            `SELECT
               COALESCE(SUM(CASE WHEN status IN ('Confirmed', 'Completed') THEN total_amount ELSE 0 END), 0) AS total_revenue,
               SUM(CASE WHEN ${createdDayExpr} = ? THEN 1 ELSE 0 END) AS bookings_today,
               SUM(CASE WHEN status IN ('Confirmed', 'Completed') AND ${travelDayExpr} < ? THEN 1 ELSE 0 END) AS completed_trips,
               SUM(CASE WHEN status IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END) AS cancelled_bookings,
               COUNT(*) AS total_bookings
             FROM bookings
             WHERE is_archived = 0`,
            [todayUtc, todayPk],
          ),
          db.query(
            `SELECT ${createdDayExpr} AS d, COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS revenue FROM bookings WHERE status IN ('Confirmed', 'Completed') AND is_archived = 0 AND ${createdDayExpr} >= ? GROUP BY ${createdDayExpr}`,
            [days[0]],
          ),
        ]);
      } catch (err) {
        if (err instanceof DatabaseSchemaError) {
          safeLogDbError('stats.fallback', err);
          return {
            totalRevenue: 0,
            bookingsToday: 0,
            completedTrips: 0,
            cancelledBookings: 0,
            totalBookings: 0,
            daily: days.map((d) => ({ date: d, bookings: 0, revenue: 0 })),
          };
        }
        throw err;
      }
      const agg = aggRows[0] || {};
      const byDay = new Map(dailyRows.map((r) => [r.d, r]));
      return {
        totalRevenue: num(agg.total_revenue),
        bookingsToday: num(agg.bookings_today),
        completedTrips: num(agg.completed_trips),
        cancelledBookings: num(agg.cancelled_bookings),
        totalBookings: num(agg.total_bookings),
        daily: days.map((d) => ({ date: d, bookings: byDay.has(d) ? num(byDay.get(d).n) : 0, revenue: byDay.has(d) ? num(byDay.get(d).revenue) : 0 })),
      };
    },

    // ---------- messages ----------
    addMessage: (m) => db.execute('INSERT INTO messages (id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?)', [m.id, m.name, m.email, m.message, m.createdAt]),
    async listMessages() {
      return (await db.query('SELECT id, name, email, message, created_at FROM messages ORDER BY created_at DESC LIMIT 200'))
        .map((r) => ({ id: r.id, name: r.name, email: r.email, message: r.message, createdAt: r.created_at }));
    },

    // ---------- settings ----------
    async getSettings() {
      const rows = await db.query("SELECT setting_value FROM settings WHERE setting_key = 'platform_settings' LIMIT 1");
      if (!rows[0]) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...safeJsonParse(rows[0].setting_value, {}) };
    },
    async saveSettings(patch = {}) {
      const current = await this.getSettings();
      const merged = { ...current, ...patch };
      const nowIso = new Date().toISOString();
      const existing = await db.query("SELECT setting_key FROM settings WHERE setting_key = 'platform_settings'");
      if (existing.length) {
        await db.execute("UPDATE settings SET setting_value = ?, updated_at = ? WHERE setting_key = 'platform_settings'", [JSON.stringify(merged), nowIso]);
      } else {
        await db.execute("INSERT INTO settings (setting_key, setting_value, updated_at) VALUES ('platform_settings', ?, ?)", [JSON.stringify(merged), nowIso]);
      }
      invalidateCacheFor(store);
      return merged;
    },

    // ---------- Database Verification Health Check (Admin-Only) ----------
    async verifyDatabaseHealth() {
      const started = Date.now();
      const driver = db.driver || 'mysql';
      const requiredTables = [
        'admins',
        'users',
        'customer_profiles',
        'companies',
        'company_admins',
        'admin_permissions',
        'terminals',
        'routes',
        'route_stops',
        'bus_types',
        'bus_seat_layouts',
        'bus_seats',
        'buses',
        'schedules',
        'cars',
        'bookings',
        'passengers',
        'booking_seats',
        'seat_locks',
        'payments',
        'tickets',
        'ticket_otps',
        'security_audit_logs',
        'messages',
        'settings',
      ];

      let databaseName = db.databaseName || null;
      try {
        if (driver === 'mysql') {
          const r = (await db.query('SELECT DATABASE() AS db_name'))[0];
          if (r && (r.db_name || r.DATABASE)) databaseName = r.db_name || r.DATABASE;
        } else if (driver === 'postgres') {
          const r = (await db.query('SELECT current_database() AS db_name'))[0];
          if (r && r.db_name) databaseName = r.db_name;
        } else {
          databaseName = databaseName || 'sqlite';
        }
      } catch {
        // ignore name probe error, check tables below
      }

      const tableCounts = {};
      const missingTables = [];
      let readOk = false;

      for (const tbl of requiredTables) {
        try {
          const r = (await db.query(`SELECT COUNT(*) AS n FROM ${tbl}`))[0];
          tableCounts[tbl] = num(r && r.n);
          readOk = true;
        } catch {
          missingTables.push(tbl);
        }
      }

      let writeOk = false;
      const probeKey = `_health_probe_${crypto.randomBytes(6).toString('hex')}`;
      const nowIso = new Date().toISOString();
      try {
        await db.transaction(async (tx) => {
          await tx.execute(
            'INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)',
            [probeKey, JSON.stringify({ probe: true, at: nowIso }), nowIso],
          );
          const check = await tx.query('SELECT setting_key FROM settings WHERE setting_key = ?', [probeKey]);
          writeOk = Boolean(check.length === 1);
          await tx.execute('DELETE FROM settings WHERE setting_key = ?', [probeKey]);
        });
      } catch (err) {
        safeLogDbError('verifyDatabaseHealth.writeProbe', err);
        writeOk = false;
      }

      return {
        connected: readOk && missingTables.length === 0,
        driver,
        databaseName,
        requiredTables,
        missingTables,
        tableCounts,
        readOk,
        writeOk,
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      };
    },
  };
  return store;
}

module.exports = { createSqlStore };
