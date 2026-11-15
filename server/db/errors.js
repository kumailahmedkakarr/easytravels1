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
    this.table = meta.table || null;
    this.column = meta.column || null;
  }
}

/** Thrown when a required table or column is missing (e.g. unapplied Supabase SQL migration). */
class DatabaseSchemaError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'DatabaseSchemaError';
    this.code = meta.code || '42P01';
    this.table = meta.table || null;
    this.column = meta.column || null;
    this.constraint = meta.constraint || null;
  }
}

module.exports = {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
  DatabaseSchemaError,
};
