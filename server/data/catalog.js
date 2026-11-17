'use strict';

/**
 * Static catalogue (operators, routes, prices).
 * Bookings and users live in the database store.
 */

const DEPARTURE_TIMES = ['07:30 AM', '04:30 PM'];

// Seats baseline for testing/demo consistency
const BUS_BASELINE_BOOKED = ['A1', 'A2', 'B4', 'C2', 'D3'];
const BUS_SEAT_ROWS = ['A', 'B', 'C', 'D', 'E', 'F'];
const BUS_SEATS_PER_ROW = 4;

const BUS_FACILITIES = [
  { id: 'tv', name: 'LED TV', nameUr: 'ایل ای ڈی ٹی وی', icon: 'tv', desc: 'In-coach entertainment & passenger screen' },
  { id: 'ac', name: 'Air Conditioning (AC)', nameUr: 'ایئر کنڈیشننگ (AC)', icon: 'snowflake', desc: 'Climate controlled chilled environment' },
  { id: 'charging', name: 'Mobile Charging Ports', nameUr: 'موبائل چارجنگ پورٹس', icon: 'bolt', desc: 'USB and 220V charging ports at every seat' },
  { id: 'meal', name: 'Meal Service', nameUr: 'کھانے کی سروس', icon: 'utensils', desc: 'Complimentary highway meal and refreshments' },
  { id: 'luggage', name: 'Luggage Facility', nameUr: 'سامان کی سہولت', icon: 'suitcase', desc: 'Secure boot compartment up to 20kg free' },
];

const buses = [
  {
    id: 'bus-1',
    operator: 'Al Munir',
    type: 'Sleeper Bus',
    category: 'Sleeper',
    from: 'Quetta',
    to: 'Karachi',
    via: 'Khuzdar',
    times: DEPARTURE_TIMES,
    classes: [{ label: 'Sleeper (2x1)', price: 4500 }],
    image: '/assets/images/companies/al-munir.webp',
    facilities: BUS_FACILITIES,
  },
  {
    id: 'bus-2',
    operator: 'Al Munir',
    type: 'Sleeper Bus',
    category: 'Sleeper',
    from: 'Karachi',
    to: 'Quetta',
    via: 'Khuzdar',
    times: DEPARTURE_TIMES,
    classes: [{ label: 'Sleeper (2x1)', price: 4500 }],
    image: '/assets/images/companies/al-munir.webp',
    facilities: BUS_FACILITIES,
  },
  {
    id: 'bus-3',
    operator: 'Shandar Daiwoo',
    type: 'Business Class',
    category: 'Business Class',
    from: 'Quetta',
    to: 'Karachi',
    via: 'Khuzdar',
    times: DEPARTURE_TIMES,
    classes: [{ label: '2/1 Seat', price: 3500 }, { label: '2/2 Seat', price: 3000 }],
    image: '/assets/images/companies/shandar-daiwoo.webp',
    facilities: BUS_FACILITIES,
  },
  {
    id: 'bus-4',
    operator: 'Shandar Daiwoo',
    type: 'Business Class',
    category: 'Business Class',
    from: 'Karachi',
    to: 'Quetta',
    via: 'Khuzdar',
    times: DEPARTURE_TIMES,
    classes: [{ label: '2/1 Seat', price: 3500 }, { label: '2/2 Seat', price: 2000 }],
    image: '/assets/images/companies/shandar-daiwoo.webp',
    facilities: BUS_FACILITIES,
  },
];

const CAR_CITIES = ['Quetta', 'Khuzdar', 'Sukkur', 'Karachi', 'Lahore', 'Islamabad'];

const CITY_COORDS = {
  Quetta: { lat: 30.1798, lng: 66.975 },
  Khuzdar: { lat: 27.8, lng: 66.61 },
  Sukkur: { lat: 27.7052, lng: 68.8574 },
  Karachi: { lat: 24.8607, lng: 67.0011 },
  Lahore: { lat: 31.5204, lng: 74.3587 },
  Islamabad: { lat: 33.6844, lng: 73.0479 },
};

const CAR_SEAT_COUNT = 4;

// Dedicated car types and exact fare matrix according to specification
const CAR_TYPES = [
  { id: 'corolla-gli', name: 'Toyota Corolla GLi', seats: 4, luggageAllowance: '1 luggage item per passenger' },
  { id: 'corolla-grande', name: 'Toyota Corolla Grande', seats: 4, luggageAllowance: '1 luggage item per passenger' },
  { id: 'fielder', name: 'Toyota Fielder', seats: 4, luggageAllowance: '1 luggage item per passenger' },
];

const CAR_ROUTE_FARES = {
  Khuzdar: {
    name: 'Quetta ⇄ Khuzdar',
    nameUr: 'کوئٹہ ⇄ خضدار',
    frontSeat: 8500,
    backSeat: 7500,
    completeCar: 30000,
  },
  Sukkur: {
    name: 'Quetta ⇄ Sukkur',
    nameUr: 'کوئٹہ ⇄ سکھر',
    frontSeat: 11000,
    backSeat: 10000,
    completeCar: 40000,
  },
};

const carOperators = [
  {
    id: 'corolla-gli',
    name: 'Toyota Corolla GLi',
    carType: 'Toyota Corolla GLi',
    seats: 4,
    pricePerSeat: 7500,
    popular: true,
    theme: 'blue',
  },
  {
    id: 'corolla-grande',
    name: 'Toyota Corolla Grande',
    carType: 'Toyota Corolla Grande',
    seats: 4,
    pricePerSeat: 7500,
    popular: true,
    theme: 'emerald',
  },
  {
    id: 'fielder',
    name: 'Toyota Fielder',
    carType: 'Toyota Fielder',
    seats: 4,
    pricePerSeat: 7500,
    popular: true,
    theme: 'indigo',
  },
  {
    id: 'az-movers',
    name: 'AZ Movers (Toyota Corolla)',
    carType: 'Toyota Corolla',
    tagline: 'Safe Journey Together',
    initials: 'AZ',
    pricePerSeat: 2000,
    seats: CAR_SEAT_COUNT,
    popular: true,
    theme: 'blue',
  },
  {
    id: 'pakistan-2d',
    name: 'PAKISTAN 2D (Toyota Corolla)',
    carType: 'Toyota Corolla',
    tagline: 'Comfortable Rides, Better Journeys',
    initials: 'PK',
    pricePerSeat: 1800,
    seats: CAR_SEAT_COUNT,
    popular: false,
    theme: 'emerald',
  },
  {
    id: 'asia-2d',
    name: 'ASIA 2D (Toyota Corolla)',
    carType: 'Toyota Corolla',
    tagline: 'Travel Different',
    initials: 'A',
    pricePerSeat: 1700,
    seats: CAR_SEAT_COUNT,
    popular: false,
    theme: 'indigo',
  },
];

const PAYMENT_METHODS = {
  bus: ['easypaisa', 'bank'],
  car: ['easypaisa', 'bank', 'cash'],
};

const PAYMENT_ACCOUNTS = {
  easypaisa: {
    name: 'EasyPaisa',
    accountNumber: '03363739610',
    title: 'Ease Traveling',
  },
  bank: {
    name: 'Bank Alfalah',
    accountNumber: '00601004849348',
    title: 'Ease Traveling Pakistan',
  },
};

/** Cheapest price per route, used for the "popular routes" cards on the home page. */
const routeCards = () => {
  const cards = new Map();
  buses.forEach((b) => {
    const key = `bus|${b.from}|${b.to}`;
    const price = Math.min(...b.classes.map((c) => c.price));
    const old = cards.get(key);
    cards.set(key, { mode: 'bus', from: b.from, to: b.to, via: b.via, fromPrice: old ? Math.min(old.fromPrice, price) : price });
  });
  const cheapest = 1700;
  CAR_CITIES.forEach((a) => CAR_CITIES.forEach((b) => {
    if (a !== b && (a === 'Quetta' || b === 'Quetta')) cards.set(`car|${a}|${b}`, { mode: 'car', from: a, to: b, via: null, fromPrice: cheapest });
  }));
  return [...cards.values()];
};

const busSeatIds = () => BUS_SEAT_ROWS.flatMap((r) =>
  Array.from({ length: BUS_SEATS_PER_ROW }, (_, i) => `${r}${i + 1}`));

module.exports = {
  buses,
  carOperators,
  CAR_CITIES,
  CITY_COORDS,
  CAR_SEAT_COUNT,
  CAR_TYPES,
  CAR_ROUTE_FARES,
  BUS_FACILITIES,
  BUS_BASELINE_BOOKED,
  BUS_SEAT_ROWS,
  PAYMENT_METHODS,
  PAYMENT_ACCOUNTS,
  routeCards,
  BUS_SEATS_PER_ROW,
  DEPARTURE_TIMES,
  busSeatIds,
};
