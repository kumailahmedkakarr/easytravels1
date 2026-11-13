'use strict';

/** Thrown by the database layer when a UNIQUE / PRIMARY KEY rule is broken. */
class DuplicateKeyError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'DuplicateKeyError';
    this.code = meta.code || '23505';
    this.constraint = meta.constraint || null;
    this.table = meta.table || null;
    this.column = meta.column || null;
  }
}

/** Thrown on PostgreSQL serialization / deadlock conflicts (40001 / 40P01) safe for bounded retry. */
class SerializationFailureError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'SerializationFailureError';
    this.code = meta.code || '40001';
    this.constraint = meta.constraint || null;
    this.table = meta.table || null;
    this.column = meta.column || null;
  }
}

/** Thrown when input violates NOT NULL, CHECK, FK, or string-length database constraints. */
class DatabaseConstraintError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'DatabaseConstraintError';
    this.code = meta.code || '23514';
    this.constraint = meta.constraint || null;
    this.table = meta.table || null;
    this.column = meta.column || null;
  }
}

/** Thrown when the database connection or pool fails transiently. */
class DatabaseUnavailableError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.code = meta.code || '08006';
  }
}

module.exports = {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
};
