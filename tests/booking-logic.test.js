'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  CAR_FARES,
  BOOKING_STATUSES,
  PAYMENT_ACCOUNTS,
  calculateCarFare,
  isValidBookingStatus,
  hasSeatCollision,
} = require('../server/utils/pricing');

describe('EasyTravel pure pricing & booking logic', () => {
  test('Khuzdar route exact fares: Front 8,500, Back 7,500, Complete Car 30,000', () => {
    assert.equal(calculateCarFare({ route: 'Quetta - Khuzdar', seats: [1] }).totalPkr, 8500);
    assert.equal(calculateCarFare({ route: 'Quetta - Khuzdar', seats: [2] }).totalPkr, 7500);
    assert.equal(calculateCarFare({ route: 'Quetta - Khuzdar', seats: [1, 3] }).totalPkr, 16000);
    assert.equal(calculateCarFare({ route: 'Quetta - Khuzdar', seats: [1, 2, 3, 4] }).totalPkr, 30000);
    assert.equal(calculateCarFare({ route: 'Quetta - Khuzdar', isCompleteCar: true }).totalPkr, 30000);
  });

  test('Sukkur route exact fares: Front 11,000, Back 10,000, Complete Car 40,000', () => {
    assert.equal(calculateCarFare({ route: 'Quetta - Sukkur', seats: [1] }).totalPkr, 11000);
    assert.equal(calculateCarFare({ route: 'Quetta - Sukkur', seats: [4] }).totalPkr, 10000);
    assert.equal(calculateCarFare({ route: 'Quetta - Sukkur', seats: [1, 2] }).totalPkr, 21000);
    assert.equal(calculateCarFare({ route: 'Quetta - Sukkur', seats: [1, 2, 3, 4] }).totalPkr, 40000);
    assert.equal(calculateCarFare({ route: 'Quetta - Sukkur', isCompleteCar: true }).totalPkr, 40000);
  });

  test('deduplicates seats and ignores invalid seat numbers', () => {
    const res = calculateCarFare({ route: 'Khuzdar', seats: [1, 1, 9, -1] });
    assert.deepEqual(res.seats, [1]);
    assert.equal(res.totalPkr, CAR_FARES.khuzdar.frontSeat);
  });

  test('validates all 7 booking statuses including Pending Verification and Rejected', () => {
    assert.equal(BOOKING_STATUSES.length, 7);
    assert.equal(isValidBookingStatus('Pending Verification'), true);
    assert.equal(isValidBookingStatus('Confirmed'), true);
    assert.equal(isValidBookingStatus('Rejected'), true);
    assert.equal(isValidBookingStatus('Auto Paid'), false);
  });

  test('detects reserved seat collisions across string and numeric seat IDs', () => {
    assert.equal(hasSeatCollision([1, 3], [2, 3]), true);
    assert.equal(hasSeatCollision(['A1', 'A2'], ['B1', 'A2']), true);
    assert.equal(hasSeatCollision([2, 4], [1, 3]), false);
  });

  test('exposes EasyPaisa 03363739610 and Bank Alfalah 00601004849348 accounts', () => {
    assert.equal(PAYMENT_ACCOUNTS.easypaisa.accountNumber, '03363739610');
    assert.equal(PAYMENT_ACCOUNTS.bank_alfalah.accountNumber, '00601004849348');
  });
});
