'use strict';

/**
 * Canonical RBAC Permission Registry & Helpers for EasyTravel Multi-Company Admin Portal.
 * Super Admin implicitly holds every permission across all companies.
 * Sub-Admins & Staff are restricted both by granted permission keys AND assigned companyIds.
 */

const PERMISSION_DEFINITIONS = [
  { key: 'view_companies', label: 'View Companies', group: 'Companies' },
  { key: 'manage_companies', label: 'Manage Companies (Add / Edit / Status)', group: 'Companies' },
  { key: 'view_buses', label: 'View Buses & Fleet', group: 'Fleet' },
  { key: 'add_buses', label: 'Add New Buses', group: 'Fleet' },
  { key: 'edit_buses', label: 'Edit Buses & Maintenance', group: 'Fleet' },
  { key: 'delete_buses', label: 'Delete / Archive Buses', group: 'Fleet' },
  { key: 'manage_seat_layouts', label: 'Manage Seat Layout Builder', group: 'Seats' },
  { key: 'manage_seat_availability', label: 'Lock / Reserve / Edit Seat Status', group: 'Seats' },
  { key: 'view_schedules', label: 'View Routes & Schedules', group: 'Operations' },
  { key: 'manage_schedules', label: 'Manage Routes & Schedules', group: 'Operations' },
  { key: 'view_bookings', label: 'View Bookings & Manifest', group: 'Bookings' },
  { key: 'approve_bookings', label: 'Confirm / Reject Bookings', group: 'Bookings' },
  { key: 'cancel_bookings', label: 'Cancel Bookings', group: 'Bookings' },
  { key: 'view_payments', label: 'View Payments & Receipts', group: 'Payments' },
  { key: 'verify_payments', label: 'Verify / Reject / Refund Payments', group: 'Payments' },
  { key: 'view_reports', label: 'View Revenue & Fleet Reports', group: 'Analytics' },
  { key: 'export_reports', label: 'Export CSV Reports', group: 'Analytics' },
  { key: 'manage_staff', label: 'Manage Company Staff & Sub-Admins', group: 'Security' },
  { key: 'view_audit_logs', label: 'View Audit & Security Logs', group: 'Security' },
  { key: 'manage_settings', label: 'Manage System Settings & Bus Types', group: 'System' },
];

const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((p) => p.key);

const DEFAULT_SUB_ADMIN_PERMISSIONS = [
  'view_companies',
  'view_buses',
  'add_buses',
  'edit_buses',
  'manage_seat_layouts',
  'manage_seat_availability',
  'view_schedules',
  'manage_schedules',
  'view_bookings',
  'approve_bookings',
  'cancel_bookings',
  'view_payments',
  'verify_payments',
  'view_reports',
  'export_reports',
  'view_audit_logs',
];

const DEFAULT_STAFF_PERMISSIONS = [
  'view_companies',
  'view_buses',
  'manage_seat_availability',
  'view_schedules',
  'view_bookings',
  'view_payments',
];

function isSuperAdmin(admin) {
  return Boolean(admin && String(admin.role || '').toLowerCase() === 'super_admin');
}

function defaultPermissionsForRole(role) {
  const r = String(role || 'sub_admin').toLowerCase();
  if (r === 'super_admin') return [...PERMISSION_KEYS];
  if (r === 'staff' || r === 'operator_staff') return [...DEFAULT_STAFF_PERMISSIONS];
  return [...DEFAULT_SUB_ADMIN_PERMISSIONS];
}

function normalizePermissionsMap(role, storedList = null) {
  const map = {};
  if (String(role || '').toLowerCase() === 'super_admin') {
    for (const key of PERMISSION_KEYS) map[key] = true;
    return map;
  }
  if (Array.isArray(storedList) && storedList.length > 0) {
    for (const key of PERMISSION_KEYS) map[key] = false;
    for (const row of storedList) {
      if (row && PERMISSION_KEYS.includes(row.permissionKey)) {
        map[row.permissionKey] = Boolean(Number(row.granted));
      }
    }
    return map;
  }
  const defaults = new Set(defaultPermissionsForRole(role));
  for (const key of PERMISSION_KEYS) {
    map[key] = defaults.has(key);
  }
  return map;
}

function hasPermission(admin, permissionKey) {
  if (!admin) return false;
  if (isSuperAdmin(admin)) return true;
  if (!permissionKey) return true;
  if (Array.isArray(admin.permissions)) {
    return admin.permissions.includes(permissionKey);
  }
  if (admin.permissions && typeof admin.permissions === 'object') {
    return Boolean(admin.permissions[permissionKey]);
  }
  return defaultPermissionsForRole(admin.role).includes(permissionKey);
}

function hasAnyPermission(admin, keys = []) {
  if (!admin) return false;
  if (isSuperAdmin(admin)) return true;
  return keys.some((k) => hasPermission(admin, k));
}

module.exports = {
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  DEFAULT_SUB_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  isSuperAdmin,
  defaultPermissionsForRole,
  normalizePermissionsMap,
  hasPermission,
  hasAnyPermission,
};
