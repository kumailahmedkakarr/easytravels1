'use strict';

const crypto = require('crypto');

/** Booking reference like ET-482913 (checked for uniqueness by the caller). */
const bookingRef = () => `ET-${crypto.randomInt(100000, 1000000)}`;
const uid = () => crypto.randomUUID();
const shortUid = (prefix = '') => {
  const hex = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return prefix ? `${prefix}-${hex}` : hex;
};

module.exports = { bookingRef, uid, shortUid };
