'use strict';

/**
 * Canonical default catalog seed & seat layout geometry builder shared across
 * memory-store, sql-store, portal.controller, and admin.service.
 */
const catalog = require('./catalog');

const DEFAULT_BUS_TYPES = [
  {
    id: 'bt-sleeper',
    name: 'Sleeper',
    defaultLayoutType: '2x1',
    defaultRows: 6,
    defaultCols: 3,
    description: 'Luxury double-deck lower/upper sleeper berths with privacy curtains',
    isSystem: 1,
    status: 'Active',
  },
  {
    id: 'bt-business',
    name: 'Business Class',
    defaultLayoutType: '2x2',
    defaultRows: 8,
    defaultCols: 4,
    description: 'Spacious reclining executive highway seating with leg rests',
    isSystem: 1,
    status: 'Active',
  },
  {
    id: 'bt-standard',
    name: 'Standard',
    defaultLayoutType: '2x2',
    defaultRows: 10,
    defaultCols: 4,
    description: 'Comfortable standard air-conditioned highway coach',
    isSystem: 1,
    status: 'Active',
  },
  {
    id: 'bt-executive',
    name: 'Executive',
    defaultLayoutType: '2x1',
    defaultRows: 8,
    defaultCols: 3,
    description: '2x1 wide leather VIP seats for long intercity routes',
    isSystem: 1,
    status: 'Active',
  },
];

const DEFAULT_COMPANIES = [
  {
    id: 'comp-1',
    name: 'Al Munir',
    type: 'Bus Service',
    phone: '081-2839201',
    email: 'info@almunir.pk',
    cityHeadquarters: 'Quetta',
    address: 'Saryab Road Near Custom Mor, Quetta',
    logoUrl: '/assets/images/companies/al-munir.webp',
    status: 'Active',
    description: 'Luxury Royal Sleeper & VIP Executive Coaches connecting Quetta and Karachi with LED TV, AC, charging ports & meal service.',
  },
  {
    id: 'comp-2',
    name: 'Shandar Daiwoo',
    type: 'Bus Service',
    phone: '081-2849900',
    email: 'support@shandardaiwoo.pk',
    cityHeadquarters: 'Quetta',
    address: 'Opposite Bus Terminal Saryab Road, Quetta',
    logoUrl: '/assets/images/companies/shandar-daiwoo.webp',
    status: 'Active',
    description: 'Premium Business Class 2/1 and 2/2 intercity highway service connecting Quetta, Khuzdar, and Karachi.',
  },
  {
    id: 'comp-3',
    name: 'Faisal Movers',
    type: 'Bus Service',
    phone: '042-111224488',
    email: 'info@faisalmovers.com',
    cityHeadquarters: 'Lahore',
    address: 'Thokar Niaz Baig Interchange, Lahore',
    logoUrl: '/assets/images/buses/business-bus.webp',
    status: 'Active',
    description: 'Titanium Sleeper & Super Luxury nationwide intercity coach network.',
  },
  {
    id: 'comp-4',
    name: 'Daewoo Express',
    type: 'Bus Service',
    phone: '051-111007008',
    email: 'info@daewoo.com.pk',
    cityHeadquarters: 'Lahore',
    address: 'Kalma Chowk Ferozepur Road, Lahore',
    logoUrl: '/assets/images/buses/sleeper-bus.webp',
    status: 'Active',
    description: 'Gold Class and Executive Plus motorway express network.',
  },
  {
    id: 'comp-5',
    name: 'AZ Movers',
    type: '2D Car Rental',
    phone: '0300-9988771',
    email: 'rentals@azmovers.pk',
    cityHeadquarters: 'Quetta',
    address: 'Zarghoon Road Station, Quetta',
    logoUrl: '/assets/images/cars/corolla-gli.webp',
    status: 'Active',
    description: 'Safe Journey Together - 2D intercity car pooling & chauffeur rentals.',
  },
  {
    id: 'comp-6',
    name: 'PAKISTAN 2D',
    type: '2D Car Rental',
    phone: '0321-4455667',
    email: 'contact@pakistan2d.pk',
    cityHeadquarters: 'Karachi',
    address: 'Saddar Auto Stand, Karachi',
    logoUrl: '/assets/images/cars/corolla-grande.webp',
    status: 'Active',
    description: 'Comfortable Rides, Better Journeys between major cities.',
  },
  {
    id: 'comp-7',
    name: 'ASIA 2D',
    type: '2D Car Rental',
    phone: '0333-1122334',
    email: 'info@asia2d.pk',
    cityHeadquarters: 'Islamabad',
    address: 'Faizabad Stand, Islamabad',
    logoUrl: '/assets/images/cars/toyota-fielder.webp',
    status: 'Active',
    description: 'Travel Different - Reliable point-to-point Toyota sedans & wagons.',
  },
];

const DEFAULT_TERMINALS = [
  { id: 'term-1', companyId: 'comp-1', company: 'Al Munir', city: 'Quetta', name: 'Saryab Road Terminal', address: 'Saryab Road Near Custom Mor, Quetta', phone: '081-2839201', status: 'Active' },
  { id: 'term-2', companyId: 'comp-1', company: 'Al Munir', city: 'Quetta', name: 'Zarghoon Road Terminal', address: 'Zarghoon Road Railway Station Gate, Quetta', phone: '081-2824100', status: 'Active' },
  { id: 'term-3', companyId: 'comp-1', company: 'Al Munir', city: 'Karachi', name: 'Cantt Station Terminal', address: 'Cantt Station Bus Stand, Karachi', phone: '021-35682211', status: 'Active' },
  { id: 'term-4', companyId: 'comp-1', company: 'Al Munir', city: 'Karachi', name: 'Sohrab Goth Terminal', address: 'Super Highway Sohrab Goth, Karachi', phone: '021-36839210', status: 'Active' },
  { id: 'term-5', companyId: 'comp-2', company: 'Shandar Daiwoo', city: 'Quetta', name: 'Saryab Road Terminal', address: 'Opposite Bus Terminal Saryab, Quetta', phone: '081-2849900', status: 'Active' },
  { id: 'term-6', companyId: 'comp-2', company: 'Shandar Daiwoo', city: 'Karachi', name: 'Saddar Terminal', address: 'Preedy Street Saddar, Karachi', phone: '021-32789901', status: 'Active' },
  { id: 'term-7', companyId: 'comp-2', company: 'Shandar Daiwoo', city: 'Karachi', name: 'Sohrab Goth Terminal', address: 'Super Highway Sohrab Goth, Karachi', phone: '021-36839215', status: 'Active' },
  { id: 'term-8', companyId: 'comp-3', company: 'Faisal Movers', city: 'Lahore', name: 'Thokar Niaz Baig Terminal', address: 'Thokar Niaz Baig Interchange, Lahore', phone: '042-111224488', status: 'Active' },
  { id: 'term-9', companyId: 'comp-3', company: 'Faisal Movers', city: 'Quetta', name: 'Zarghoon Road Terminal', address: 'Zarghoon Road, Quetta', phone: '081-2824105', status: 'Active' },
  { id: 'term-10', companyId: 'comp-4', company: 'Daewoo Express', city: 'Islamabad', name: 'Faizabad Terminal', address: 'Faizabad Bus Terminal, IJP Road, Islamabad', phone: '051-111007008', status: 'Active' },
  { id: 'term-11', companyId: 'comp-4', company: 'Daewoo Express', city: 'Lahore', name: 'Kalma Chowk Terminal', address: 'Ferozepur Road Kalma Chowk, Lahore', phone: '042-111007008', status: 'Active' },
];

const DEFAULT_ROUTES = [
  {
    id: 'rt-qta-khi',
    companyId: 'comp-1',
    mode: 'bus',
    fromCity: 'Quetta',
    toCity: 'Karachi',
    via: 'Khuzdar',
    distanceKm: 690,
    estimatedDuration: '11h 00m',
    basePrice: 3500,
    status: 'Active',
    stops: [
      { id: 'rs-1', stopOrder: 1, cityName: 'Quetta', terminalName: 'Saryab Road Terminal', stopoverMinutes: 0, offsetMinutes: 0 },
      { id: 'rs-2', stopOrder: 2, cityName: 'Khuzdar', terminalName: 'Khuzdar Highway Bypass Stop', stopoverMinutes: 20, offsetMinutes: 270 },
      { id: 'rs-3', stopOrder: 3, cityName: 'Karachi', terminalName: 'Cantt Station Terminal', stopoverMinutes: 0, offsetMinutes: 660 },
    ],
  },
  {
    id: 'rt-khi-qta',
    companyId: 'comp-1',
    mode: 'bus',
    fromCity: 'Karachi',
    toCity: 'Quetta',
    via: 'Khuzdar',
    distanceKm: 690,
    estimatedDuration: '11h 00m',
    basePrice: 3500,
    status: 'Active',
    stops: [
      { id: 'rs-4', stopOrder: 1, cityName: 'Karachi', terminalName: 'Saddar / Cantt Terminal', stopoverMinutes: 0, offsetMinutes: 0 },
      { id: 'rs-5', stopOrder: 2, cityName: 'Khuzdar', terminalName: 'Khuzdar Highway Bypass Stop', stopoverMinutes: 20, offsetMinutes: 390 },
      { id: 'rs-6', stopOrder: 3, cityName: 'Quetta', terminalName: 'Saryab Road Terminal', stopoverMinutes: 0, offsetMinutes: 660 },
    ],
  },
];

/**
 * Generates normalized `bus_seats` rows from visual layout dimensions & arrangement.
 */
function buildSeatsFromLayout(layout, existingSeats = []) {
  const rowsCount = Math.min(18, Math.max(1, Number(layout.rowsCount || layout.rows_count) || 8));
  const arrangement = String(layout.arrangement || '2x2').trim();
  const inferredCols = arrangement === '2x1' ? 3 : (arrangement === '1x1' ? 2 : (Number(layout.colsCount || layout.cols_count) || 4));
  const colsCount = Math.min(6, Math.max(1, Number(layout.colsCount || layout.cols_count) || inferredCols));
  const hasUpperDeck = Boolean(Number(layout.hasUpperDeck !== undefined ? layout.hasUpperDeck : layout.has_upper_deck));
  const decks = hasUpperDeck ? ['lower', 'upper'] : ['main'];
  const existingMap = new Map(
    (Array.isArray(existingSeats) ? existingSeats : []).map((s) => [`${String(s.seatNumber || s.seat_number).toUpperCase()}|${s.deck || 'main'}`, s]),
  );

  const colLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const isSleeperType = /sleeper/i.test(String(layout.busType || layout.bus_type || '')) || hasUpperDeck;
  const aisleAfterCols = Array.isArray(layout.aisleAfterCols)
    ? layout.aisleAfterCols.map(Number)
    : (colsCount >= 3 ? [2] : [1]);

  const seats = [];
  for (let r = 1; r <= rowsCount; r++) {
    for (let c = 1; c <= colsCount; c++) {
      const colLetter = colLetters[c - 1] || `C${c}`;
      const isWindow = c === 1 || c === colsCount;
      const isAisle = aisleAfterCols.includes(c) || aisleAfterCols.includes(c - 1);
      const positionType = isWindow ? 'window' : (isAisle ? 'aisle' : 'middle');

      for (const deck of decks) {
        const suffix = deck === 'lower' ? '-L' : (deck === 'upper' ? '-U' : '');
        const seatNumber = `${r}${colLetter}${suffix}`;
        const prev = existingMap.get(`${seatNumber.toUpperCase()}|${deck}`);
        const defaultCategory = isSleeperType
          ? (deck === 'upper' ? 'Sleeper Upper' : 'Sleeper Lower')
          : (r <= 2 ? 'VIP' : (/business|executive/i.test(String(layout.busType || '')) ? 'Executive' : 'Standard'));
        seats.push({
          id: `${layout.id}:${seatNumber}:${deck}`,
          layoutId: layout.id,
          busId: layout.busId || null,
          seatNumber,
          rowNo: r,
          colNo: c,
          deck,
          category: (prev && prev.category) || defaultCategory,
          positionType: (prev && prev.positionType) || positionType,
          fareOverride: prev && prev.fareOverride != null ? Number(prev.fareOverride) : null,
          status: (prev && prev.status) || 'Available',
          lockReason: (prev && prev.lockReason) || null,
        });
      }
    }
  }
  return seats;
}

const DEFAULT_SEAT_LAYOUTS = [
  {
    id: 'layout-bus-1',
    companyId: 'comp-1',
    busId: 'bus-1',
    name: 'Al Munir Royal Sleeper 2x1',
    busType: 'Sleeper',
    arrangement: '2x1',
    rowsCount: 6,
    colsCount: 3,
    aisleAfterCols: [2],
    driverPosition: 'left',
    doorPosition: 'left',
    hasUpperDeck: true,
    config: { frontLabel: "Driver's Cabin", seatPrefix: 'row' },
  },
  {
    id: 'layout-bus-2',
    companyId: 'comp-1',
    busId: 'bus-2',
    name: 'Al Munir Royal Sleeper Return 2x1',
    busType: 'Sleeper',
    arrangement: '2x1',
    rowsCount: 6,
    colsCount: 3,
    aisleAfterCols: [2],
    driverPosition: 'left',
    doorPosition: 'left',
    hasUpperDeck: true,
    config: { frontLabel: "Driver's Cabin", seatPrefix: 'row' },
  },
  {
    id: 'layout-bus-3',
    companyId: 'comp-2',
    busId: 'bus-3',
    name: 'Shandar Business Class 2x2',
    busType: 'Business Class',
    arrangement: '2x2',
    rowsCount: 8,
    colsCount: 4,
    aisleAfterCols: [2],
    driverPosition: 'left',
    doorPosition: 'left',
    hasUpperDeck: false,
    config: { frontLabel: "Driver's Cabin", seatPrefix: 'row' },
  },
  {
    id: 'layout-bus-4',
    companyId: 'comp-2',
    busId: 'bus-4',
    name: 'Shandar Business Class Return 2x2',
    busType: 'Business Class',
    arrangement: '2x2',
    rowsCount: 8,
    colsCount: 4,
    aisleAfterCols: [2],
    driverPosition: 'left',
    doorPosition: 'left',
    hasUpperDeck: false,
    config: { frontLabel: "Driver's Cabin", seatPrefix: 'row' },
  },
].map((l) => ({ ...l, seats: buildSeatsFromLayout(l) }));

const DEFAULT_BUSES = catalog.buses.map((b, idx) => {
  const isMunir = b.operator.toLowerCase().includes('munir');
  const layoutId = `layout-${b.id}`;
  const isSleeper = b.type.toLowerCase().includes('sleeper');
  return {
    ...b,
    companyId: isMunir ? 'comp-1' : 'comp-2',
    busName: `${b.operator} ${b.type} #${idx + 1}`,
    registrationNumber: isMunir ? `QTA-202${idx + 1}` : `KHI-404${idx + 1}`,
    model: isSleeper ? 'Yutong ZK6122H9 Sleeper' : 'Daewoo BH116 Luxury',
    totalSeats: isSleeper ? 36 : 32,
    seatLayoutId: layoutId,
    facilities: ['LED TV', 'Air Conditioning (AC)', 'Mobile Charging Ports', 'Meal Service', 'Luggage Facility'],
    description: isSleeper
      ? 'Full flat luxury sleeper berths with personal screens and charging ports.'
      : 'Executive reclining seats with dual-zone AC and highway refreshment service.',
    maintenanceStatus: 'Operational',
    status: 'Active',
  };
});

const DEFAULT_SCHEDULES = [
  {
    schedule_id: 'sch-101',
    companyId: 'comp-1',
    busId: 'bus-1',
    seatLayoutId: 'layout-bus-1',
    routeId: 'rt-qta-khi',
    operator: 'Al Munir',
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
    categoryFares: { 'Sleeper Lower': 4500, 'Sleeper Upper': 4500 },
    scheduleDate: 'daily',
    seats_available: 36,
    status: 'Active',
  },
  {
    schedule_id: 'sch-102',
    companyId: 'comp-1',
    busId: 'bus-1',
    seatLayoutId: 'layout-bus-1',
    routeId: 'rt-qta-khi',
    operator: 'Al Munir',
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
    categoryFares: { 'Sleeper Lower': 4500, 'Sleeper Upper': 4500 },
    scheduleDate: 'daily',
    seats_available: 36,
    status: 'Active',
  },
  {
    schedule_id: 'sch-103',
    companyId: 'comp-2',
    busId: 'bus-3',
    seatLayoutId: 'layout-bus-3',
    routeId: 'rt-qta-khi',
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
    categoryFares: { Standard: 3500, Executive: 3500, VIP: 3500 },
    scheduleDate: 'daily',
    seats_available: 32,
    status: 'Active',
  },
  {
    schedule_id: 'sch-104',
    companyId: 'comp-2',
    busId: 'bus-3',
    seatLayoutId: 'layout-bus-3',
    routeId: 'rt-qta-khi',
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
    categoryFares: { Standard: 3500, Executive: 3500, VIP: 3500 },
    scheduleDate: 'daily',
    seats_available: 32,
    status: 'Active',
  },
  {
    schedule_id: 'sch-105',
    companyId: 'comp-1',
    busId: 'bus-2',
    seatLayoutId: 'layout-bus-2',
    routeId: 'rt-khi-qta',
    operator: 'Al Munir',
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
    categoryFares: { 'Sleeper Lower': 4500, 'Sleeper Upper': 4500 },
    scheduleDate: 'daily',
    seats_available: 36,
    status: 'Active',
  },
  {
    schedule_id: 'sch-106',
    companyId: 'comp-2',
    busId: 'bus-4',
    seatLayoutId: 'layout-bus-4',
    routeId: 'rt-khi-qta',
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
    categoryFares: { Standard: 3500, Executive: 3500, VIP: 3500 },
    scheduleDate: 'daily',
    seats_available: 32,
    status: 'Active',
  },
];

const DEFAULT_CARS = [
  {
    car_id: 'car-1',
    model: 'Toyota Corolla GLi',
    type: 'Sedan (AC)',
    seats: 4,
    daily_rate: 7500,
    image_2d_url: '/assets/images/cars/corolla-gli.webp',
    features: ['Chilled AC', '4 Passengers', 'Spacious Trunk', 'Verified Highway Chauffeur', '1 Luggage Item / Passenger'],
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    available: true,
    status: 'Active',
  },
  {
    car_id: 'car-2',
    model: 'Toyota Corolla Grande',
    type: 'Executive Sedan',
    seats: 4,
    daily_rate: 7500,
    image_2d_url: '/assets/images/cars/corolla-grande.webp',
    features: ['Sunroof', 'Leather Upholstery', 'Smooth Motorway Ride', 'Chilled Dual AC', '1 Luggage Item / Passenger'],
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    available: true,
    status: 'Active',
  },
  {
    car_id: 'car-3',
    model: 'Toyota Fielder',
    type: 'Estate / Wagon',
    seats: 4,
    daily_rate: 7500,
    image_2d_url: '/assets/images/cars/toyota-fielder.webp',
    features: ['Extra Luggage Boot', 'Fuel Efficient', 'Chilled AC', 'Ideal for Family & Business', '1 Luggage Item / Passenger'],
    fares: {
      khuzdar: { route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 },
      sukkur: { route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 },
    },
    available: true,
    status: 'Active',
  },
];

const DEFAULT_SETTINGS = {
  platformName: 'EasyTravel Pakistan',
  supportPhone: '+92 336 3739610',
  supportEmail: 'support@easetraveling.pk',
  seatLockTtlMinutes: 10,
  maxSeatsPerBooking: 6,
  cancellationFeePercent: 10,
  easypaisaTitle: 'Ease Traveling',
  easypaisaNumber: '03363739610',
  bankName: 'Bank Alfalah',
  bankTitle: 'Ease Traveling Pakistan',
  bankAccountNumber: '00601004849348',
};

module.exports = {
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
};
