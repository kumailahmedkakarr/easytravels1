'use strict';

const CAR_FARES = Object.freeze({
  khuzdar: Object.freeze({ route: 'Quetta ⇄ Khuzdar', frontSeat: 8500, backSeat: 7500, completeCar: 30000 }),
  sukkur: Object.freeze({ route: 'Quetta ⇄ Sukkur', frontSeat: 11000, backSeat: 10000, completeCar: 40000 }),
});

const BOOKING_STATUSES = Object.freeze([
  'Pending',
  'Payment Pending',
  'Pending Verification',
  'Confirmed',
  'Rejected',
  'Cancelled',
  'Completed',
]);

const PAYMENT_ACCOUNTS = Object.freeze({
  easypaisa: Object.freeze({ label: 'EasyPaisa', accountNumber: '03363739610' }),
  bank_alfalah: Object.freeze({ label: 'Bank Alfalah', accountNumber: '00601004849348' }),
});

/**
 * Computes exact PKR fare for a 2D car booking on Khuzdar or Sukkur routes.
 * Seat 1 is the Front Seat; seats 2, 3, 4 are Back Seats. Complete Car (or 4 seats) uses bundle price.
 */
function calculateCarFare({ route = 'Khuzdar', seats = [], isCompleteCar = false } = {}) {
  const isSukkur = String(route).toLowerCase().includes('sukkur');
  const table = isSukkur ? CAR_FARES.sukkur : CAR_FARES.khuzdar;

  const uniqueSeats = [...new Set((Array.isArray(seats) ? seats : []).map(Number).filter((s) => Number.isInteger(s) && s >= 1 && s <= 4))];

  if (isCompleteCar || uniqueSeats.length === 4) {
    return {
      route: table.route,
      seats: [1, 2, 3, 4],
      isCompleteCar: true,
      totalPkr: table.completeCar,
    };
  }

  if (uniqueSeats.length === 0) {
    return {
      route: table.route,
      seats: [],
      isCompleteCar: false,
      totalPkr: 0,
    };
  }

  let totalPkr = 0;
  for (const s of uniqueSeats) {
    totalPkr += s === 1 ? table.frontSeat : table.backSeat;
  }

  return {
    route: table.route,
    seats: uniqueSeats.sort((a, b) => a - b),
    isCompleteCar: false,
    totalPkr,
  };
}

function isValidBookingStatus(status) {
  return BOOKING_STATUSES.includes(status);
}

function hasSeatCollision(requestedSeats = [], reservedSeats = []) {
  const taken = new Set(reservedSeats.map(String));
  return requestedSeats.some((s) => taken.has(String(s)));
}

module.exports = {
  CAR_FARES,
  BOOKING_STATUSES,
  PAYMENT_ACCOUNTS,
  calculateCarFare,
  isValidBookingStatus,
  hasSeatCollision,
};
