// Operations Console · Multi-Company Transport Management & RBAC System
// EasyTravel Platform

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `PKR ${Number(n || 0).toLocaleString()}`;
const ADMIN_ME = 'et.admin.me';

const TABS = [
  { id: 'Dashboard', label: 'Dashboard', icon: 'fa-chart-line', perms: null },
  { id: 'Companies', label: 'Companies', icon: 'fa-building', perms: ['view_companies', 'manage_companies'] },
  { id: 'Buses', label: 'Buses Fleet', icon: 'fa-bus', perms: ['view_buses', 'add_buses', 'edit_buses'] },
  { id: 'Seat Layouts', label: 'Seat Builder', icon: 'fa-couch', perms: ['manage_seat_layouts', 'manage_seat_availability', 'view_buses'] },
  { id: 'Routes', label: 'Routes & Stops', icon: 'fa-route', perms: ['view_schedules', 'manage_schedules'] },
  { id: 'Schedules', label: 'Schedules', icon: 'fa-calendar-days', perms: ['view_schedules', 'manage_schedules'] },
  { id: 'Terminals', label: 'Terminals', icon: 'fa-location-dot', perms: ['view_companies', 'view_schedules', 'manage_companies', 'manage_schedules'] },
  { id: 'Bookings', label: 'Bookings', icon: 'fa-ticket', perms: ['view_bookings'] },
  { id: 'Users', label: 'Registered Users', icon: 'fa-users', perms: ['view_bookings', 'manage_staff'] },
  { id: 'Manifest', label: 'Manifest', icon: 'fa-clipboard-list', perms: ['view_bookings'] },
  { id: 'Payments', label: 'Payments', icon: 'fa-money-check-dollar', perms: ['view_payments'] },
  { id: 'Reports', label: 'Reports', icon: 'fa-chart-pie', perms: ['view_reports'] },
  { id: 'Sub-Admins', label: 'Sub-Admins & Staff', icon: 'fa-users-gear', perms: ['manage_staff'] },
  { id: 'Permissions', label: 'Access Matrix', icon: 'fa-key', superOnly: true },
  { id: 'Security Logs', label: 'Audit Logs', icon: 'fa-shield-halved', perms: ['view_audit_logs'] },
  { id: 'Cars', label: '2D Cars', icon: 'fa-car', perms: ['manage_settings'] },
  { id: 'Messages', label: 'Messages', icon: 'fa-envelope', perms: null },
  { id: 'Settings', label: 'Settings & Types', icon: 'fa-sliders', superOnly: true },
];

const FACILITY_CHOICES = [
  'LED TV',
  'Air Conditioning (AC)',
  'Mobile Charging Ports',
  'Meal Service',
  'Luggage Facility',
  'High-Speed Wi-Fi',
];

const SEAT_STATUS_OPTIONS = [
  'Available',
  'Booked',
  'Temporarily Locked',
  'Reserved',
  'Unavailable',
  'Maintenance',
];

const SEAT_CATEGORIES = ['Standard', 'Executive', 'VIP', 'Sleeper Lower', 'Sleeper Upper', 'Front'];

let tab = 'Dashboard';
let currentAdmin = null;
let bookings = [];
let bookingsPage = 1;
const BOOKINGS_PAGE_SIZE = 25;
const filters = { q: '', status: '', type: '', companyId: '', from: '', to: '' };
const payFilters = { companyId: '', status: '', method: '' };
const reportFilters = { companyId: '', dateFrom: '', dateTo: '', paymentStatus: '' };
let manifestDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

// Cached operational data
let cachedCompanies = [];
let cachedTerminals = [];
let cachedBusTypes = [];
let cachedBuses = [];
let cachedLayouts = [];
let cachedRoutes = [];
let selectedLayoutId = null;
let selectedLayoutDraft = null;
let activeBuilderDeck = 'main';
let activeSeatSelection = null;

try { sessionStorage.removeItem('et.admin.token'); } catch { /* ignore */ }
const getStoredAdmin = () => { try { return JSON.parse(sessionStorage.getItem(ADMIN_ME) || 'null'); } catch { return null; } };
const setStoredAdmin = (a) => { try { a ? sessionStorage.setItem(ADMIN_ME, JSON.stringify(a)) : sessionStorage.removeItem(ADMIN_ME); } catch { /* ignore */ } };

function isSuper() {
  return Boolean(currentAdmin && String(currentAdmin.role || '').toLowerCase() === 'super_admin');
}

function hasPerm(key) {
  if (!currentAdmin) return false;
  if (isSuper()) return true;
  if (!key) return true;
  return Boolean(currentAdmin.permissions && currentAdmin.permissions[key]);
}

function canSeeTab(t) {
  if (!currentAdmin) return false;
  if (t.superOnly) return isSuper();
  if (!t.perms || !t.perms.length) return true;
  if (isSuper()) return true;
  return t.perms.some((k) => hasPerm(k));
}

function showToast(msg, isError = false) {
  const toast = $('toast');
  toast.innerHTML = `<i class="fa-solid ${isError ? 'fa-circle-exclamation text-rose-400' : 'fa-circle-check text-emerald-400'}"></i> <span>${esc(msg)}</span>`;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3800);
}

const API_BASE = (() => {
  const p = window.location.pathname;
  if (p.includes('/easytravel/public/')) return '/easytravel/public/api';
  if (p.includes('/easytravel/')) return '/easytravel/api';
  return '/api';
})();

let adminCacheAt = {};
const adminInflight = {};
const ADMIN_CACHE_TTL_MS = 25000;

function resetAdminCaches(keys = null) {
  if (!keys) {
    adminCacheAt = {};
    return;
  }
  keys.forEach((k) => { delete adminCacheAt[k]; });
}

async function verifySessionAlive() {
  try {
    const res = await fetch(`${API_BASE}/admin/me`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    return res.status !== 401;
  } catch {
    return true;
  }
}

async function call(method, path, body) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/admin/login' && path !== '/admin/logout') {
    if (path === '/admin/me') {
      const err = new Error(data.error || 'Please sign in again');
      err.status = 401;
      throw err;
    }
    const stillValid = await verifySessionAlive();
    if (!stillValid) {
      signOut();
      const err = new Error('Your session has expired. Please sign in again.');
      err.status = 401;
      throw err;
    }
  }
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.details = data.details || null;
    throw err;
  }
  if (String(method || 'GET').toUpperCase() !== 'GET') {
    resetAdminCaches();
  }
  return data;
}

function signOut() {
  try { sessionStorage.removeItem('et.admin.token'); } catch { /* ignore */ }
  setStoredAdmin(null);
  currentAdmin = null;
  resetAdminCaches();
  $('panel').classList.add('hidden');
  $('login').classList.remove('hidden');
}

// Sidebar responsive drawer handlers
function toggleSidebar(open) {
  const sb = $('sidebar');
  const ov = $('sidebar-overlay');
  if (!sb || !ov) return;
  if (open) {
    sb.classList.remove('-translate-x-full');
    ov.classList.remove('hidden');
  } else {
    sb.classList.add('-translate-x-full');
    ov.classList.add('hidden');
  }
}

$('sidebar-toggle')?.addEventListener('click', () => toggleSidebar(true));
$('sidebar-close')?.addEventListener('click', () => toggleSidebar(false));
$('sidebar-overlay')?.addEventListener('click', () => toggleSidebar(false));

// Modal handling with configurable width
function openModal(title, html, maxWidthClass = 'max-w-lg') {
  const box = $('modal-box');
  box.className = `bg-white rounded-2xl shadow-2xl w-full ${maxWidthClass} overflow-hidden border border-slate-200 my-8 transition-all`;
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  $('modal-container').classList.remove('hidden');
}

function closeModal() {
  $('modal-container').classList.add('hidden');
  $('modal-body').innerHTML = '';
}

function confirmAction(title, message, confirmLabel = 'Confirm', danger = true) {
  return new Promise((resolve) => {
    openModal(
      title,
      `<p class="text-sm text-slate-700 leading-relaxed mb-5">${esc(message)}</p>
       <div class="flex justify-end gap-2">
         <button type="button" id="cf-cancel" class="btn-ghost">Cancel</button>
         <button type="button" id="cf-ok" class="${danger ? 'btn-danger' : 'btn'}">${esc(confirmLabel)}</button>
       </div>`,
    );
    const done = (val) => {
      closeModal();
      resolve(val);
    };
    $('cf-cancel').addEventListener('click', () => done(false));
    $('cf-ok').addEventListener('click', () => done(true));
  });
}

$('modal-close').addEventListener('click', closeModal);
$('modal-container').addEventListener('click', (e) => {
  if (e.target === $('modal-container')) closeModal();
});

// Client-side image compression for company logos & bus photos (safe <= 80KB JPEG/PNG data URI)
function compressImageFile(file, maxDim = 360) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected'));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

// Password Show/Hide Toggle on Admin Login
$('toggle-admin-pw')?.addEventListener('click', () => {
  const pwInput = $('password');
  const toggleBtn = $('toggle-admin-pw');
  if (!pwInput || !toggleBtn) return;
  const showing = pwInput.type === 'text';
  pwInput.type = showing ? 'password' : 'text';
  toggleBtn.textContent = showing ? 'Show' : 'Hide';
  toggleBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
  toggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
});

// Authentication (HttpOnly session cookie)
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  const submitBtn = $('btn-admin-login');
  const defaultBtnHtml = submitBtn ? submitBtn.innerHTML : '';
  err.classList.add('hidden');
  err.textContent = '';

  const emailVal = String($('email').value || '').trim();
  const pwVal = String($('password').value || '');
  if (!emailVal || !pwVal) {
    err.textContent = 'Please enter both your administrator email and password.';
    err.classList.remove('hidden');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span>Signing in...</span>';
  }

  try {
    const res = await call('POST', '/admin/login', {
      email: emailVal,
      password: pwVal,
    });
    currentAdmin = res.admin;
    setStoredAdmin(currentAdmin);
    $('password').value = '';
    await start();
  } catch (ex) {
    const status = ex && ex.status;
    let msg = (ex && ex.message) || 'Sign in failed. Please check your credentials and try again.';
    if (status === 429) {
      msg = 'Too many login attempts. Please wait a minute before trying again.';
    } else if (status === 503) {
      msg = 'Database service is temporarily unavailable. Please try again in a few seconds.';
    } else if (!status && /failed to fetch|networkerror/i.test(msg)) {
      msg = 'Network error. Please check your connection and try again.';
    }
    err.textContent = msg;
    err.classList.remove('hidden');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = defaultBtnHtml;
    }
  }
});

$('logout').addEventListener('click', async () => {
  await call('POST', '/admin/logout').catch(() => {});
  signOut();
});

function paintTabs() {
  const visibleTabs = TABS.filter(canSeeTab);
  $('tabs').innerHTML = visibleTabs.map((t) => {
    const active = t.id === tab;
    return `<button data-tab="${esc(t.id)}" class="w-full px-3 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center gap-2.5 text-left ${
      active
        ? 'bg-[#D9A441] text-[#0B1F3A] font-extrabold shadow-xs'
        : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }"><i class="fa-solid ${t.icon} w-4 text-center ${active ? 'text-[#0B1F3A]' : 'text-[#D9A441]'}"></i><span>${esc(t.label)}</span></button>`;
  }).join('');
}

$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) {
    tab = b.dataset.tab;
    toggleSidebar(false);
    load();
  }
});

// Common UI Elements
const pill = (s) => {
  const val = String(s || '');
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  let icon = 'fa-circle-info';
  if (['Confirmed', 'Completed', 'Active', 'Verified', 'Operational', 'Available'].includes(val)) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    icon = 'fa-circle-check';
  } else if (['Pending', 'Payment Pending', 'Pending Verification', 'Under Review', 'Temporarily Locked', 'Held'].includes(val)) {
    cls = 'bg-amber-50 text-amber-800 border-amber-200';
    icon = 'fa-clock';
  } else if (['Rejected', 'Cancelled', 'Unavailable', 'Suspended', 'Maintenance', 'Inactive', 'Refunded'].includes(val)) {
    cls = 'bg-rose-50 text-rose-700 border-rose-200';
    icon = 'fa-ban';
  } else if (['Reserved', 'Booked'].includes(val)) {
    cls = 'bg-blue-50 text-[#123B70] border-blue-200';
    icon = 'fa-bookmark';
  }
  return `<span class="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded border text-[11px] whitespace-nowrap ${cls}"><i class="fa-solid ${icon} text-[10px]" aria-hidden="true"></i>${esc(val)}</span>`;
};

const roleBadge = (r) => {
  const s = String(r || '').toLowerCase() === 'super_admin';
  const isStaff = String(r || '').toLowerCase() === 'staff' || String(r || '').toLowerCase() === 'operator_staff';
  if (s) {
    return '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-[#071B3A] text-[#D6A638] border border-[#D6A638]/40">Super Admin</span>';
  }
  if (isStaff) {
    return '<span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-300">Company Staff</span>';
  }
  return '<span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-[#123B70] border border-blue-200">Sub-Admin</span>';
};

const companyLogoHtml = (comp, sizeCls = 'w-9 h-9') => {
  const name = (comp && comp.name) || 'ET';
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  if (comp && comp.logoUrl) {
    return `<div class="${sizeCls} rounded-lg bg-[#071B3A] border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
      <img loading="lazy" decoding="async" src="${esc(comp.logoUrl)}" alt="${esc(name)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
      <span style="display:none" class="w-full h-full items-center justify-center text-[11px] font-extrabold text-[#D6A638]">${esc(initials)}</span>
    </div>`;
  }
  return `<div class="${sizeCls} rounded-lg bg-[#071B3A] text-[#D6A638] font-extrabold text-[11px] flex items-center justify-center shrink-0 border border-[#D6A638]/40">${esc(initials)}</div>`;
};

const mapLink = (p) => (p ? `<a class="text-blue-600 underline font-semibold hover:text-blue-800" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}">Map</a>` : '-');

const table = (heads, rows, empty = 'Nothing to show yet.') => `
  <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table class="w-full text-xs text-left tabular-nums">
      <thead>
        <tr class="bg-slate-50 text-slate-500 uppercase border-b border-slate-200 font-bold text-[11px]">
          ${heads.map((h) => `<th class="p-3">${h}</th>`).join('')}
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 font-medium">
        ${rows.length ? rows.join('') : `<tr><td class="p-6 text-center text-slate-500" colspan="${heads.length}">${empty}</td></tr>`}
      </tbody>
    </table>
  </div>
`;

function updateHeader() {
  if (!currentAdmin) return;
  const superFlag = isSuper();
  const scopeText = superFlag
    ? 'All Transport Companies'
    : ((currentAdmin.companyNames && currentAdmin.companyNames.length)
      ? currentAdmin.companyNames.join(', ')
      : (currentAdmin.company || 'Assigned Company'));

  $('user-badge')?.classList.remove('hidden');
  if ($('badge-name')) $('badge-name').textContent = currentAdmin.name;
  if ($('badge-scope')) $('badge-scope').textContent = scopeText;
  if ($('sidebar-admin-name')) $('sidebar-admin-name').textContent = currentAdmin.name;
  if ($('sidebar-company-scope')) $('sidebar-company-scope').textContent = scopeText;
  if ($('sidebar-role-tag')) $('sidebar-role-tag').textContent = superFlag ? 'Super Admin' : 'Company Operations';
  if ($('role-badge-tag')) $('role-badge-tag').textContent = superFlag ? 'Full System Authority' : 'Company Scoped';
  if ($('role-banner-text')) {
    $('role-banner-text').textContent = superFlag
      ? 'Full platform governance across all registered transport companies, fleets, and RBAC policies.'
      : `Scoped to ${scopeText} · Terminal: ${currentAdmin.terminal || 'Assigned'}`;
  }
}

function fetchCachedKey(key, loader, force = false) {
  const now = Date.now();
  if (!force && adminCacheAt[key] && (now - adminCacheAt[key]) < ADMIN_CACHE_TTL_MS) {
    return Promise.resolve();
  }
  if (adminInflight[key]) return adminInflight[key];
  const pending = Promise.resolve()
    .then(() => loader())
    .then(() => { adminCacheAt[key] = Date.now(); })
    .finally(() => { delete adminInflight[key]; });
  adminInflight[key] = pending;
  return pending;
}

async function ensureAdminData(needs = {}, options = {}) {
  const force = Boolean(options.force);
  const required = new Set(options.required || []);
  const specs = [];

  if (needs.companies && (hasPerm('view_companies') || hasPerm('manage_companies'))) {
    specs.push(['companies', fetchCachedKey('companies', () => call('GET', '/admin/companies').then((r) => { cachedCompanies = r.companies || []; }), force)]);
  }
  if (needs.terminals && (hasPerm('view_companies') || hasPerm('view_schedules') || hasPerm('manage_schedules'))) {
    specs.push(['terminals', fetchCachedKey('terminals', () => call('GET', '/admin/terminals').then((r) => { cachedTerminals = r.terminals || []; }), force)]);
  }
  if (needs.busTypes) {
    specs.push(['busTypes', fetchCachedKey('busTypes', () => call('GET', '/admin/bus-types').then((r) => { cachedBusTypes = r.busTypes || []; }), force)]);
  }
  if (needs.buses && (hasPerm('view_buses') || hasPerm('add_buses') || hasPerm('edit_buses'))) {
    specs.push(['buses', fetchCachedKey('buses', () => call('GET', '/admin/buses').then((r) => { cachedBuses = r.buses || []; }), force)]);
  }
  if (needs.layouts && (hasPerm('manage_seat_layouts') || hasPerm('manage_seat_availability') || hasPerm('view_buses'))) {
    specs.push(['layouts', fetchCachedKey('layouts', () => call('GET', '/admin/seat-layouts').then((r) => { cachedLayouts = r.layouts || []; }), force)]);
  }
  if (needs.routes && (hasPerm('view_schedules') || hasPerm('manage_schedules'))) {
    specs.push(['routes', fetchCachedKey('routes', () => call('GET', '/admin/routes').then((r) => { cachedRoutes = r.routes || []; }), force)]);
  }

  const settled = await Promise.allSettled(specs.map(([, p]) => p));
  const errors = [];
  settled.forEach((res, idx) => {
    if (res.status === 'rejected') {
      const key = specs[idx][0];
      if (required.has(key)) throw res.reason;
      errors.push({ key, error: res.reason });
    }
  });
  return errors;
}

function widgetErrorHtml(message, btnId) {
  return `<div class="rounded-xl border border-rose-200 bg-rose-50/80 p-5 text-center space-y-2.5">
    <p class="text-xs font-bold text-rose-700">${esc(message || 'Unable to load this section right now.')}</p>
    <button type="button" id="${esc(btnId)}" class="btn-ghost !text-xs border-rose-300 text-rose-700 hover:bg-rose-100">
      <i class="fa-solid fa-rotate-right"></i>Retry Section
    </button>
  </div>`;
}

// ---------- Dashboard ----------
function chart(daily) {
  const max = Math.max(1, ...daily.map((d) => d.bookings));
  return `<div class="flex items-end gap-2 h-40 pt-3">${daily.map((d) => `<div class="flex-1 flex flex-col items-center justify-end h-full" title="${esc(d.date)}: ${d.bookings} bookings, ${money(d.revenue)}">
      <span class="text-[10px] font-bold text-slate-600 mb-1 tabular-nums">${d.bookings}</span>
      <div class="bar w-full" style="height:${Math.max(6, (d.bookings / max) * 100)}%"></div>
      <span class="text-[10px] text-slate-400 mt-1 font-semibold tabular-nums">${esc(d.date.slice(5))}</span></div>`).join('')}</div>`;
}

async function dashboard() {
  const [statsOutcome, bookingsOutcome] = await Promise.allSettled([
    call('GET', '/admin/stats'),
    hasPerm('view_bookings') ? call('GET', '/admin/bookings?limit=150') : Promise.resolve({ bookings: [] }),
  ]);

  const statsFailed = statsOutcome.status === 'rejected';
  const bookingsFailed = bookingsOutcome.status === 'rejected';
  const stats = !statsFailed ? (statsOutcome.value.stats || {}) : null;
  bookings = !bookingsFailed ? (bookingsOutcome.value.bookings || []) : [];

  const cards = stats ? [
    ['Verified Revenue', money(stats.totalRevenue), 'fa-coins', 'text-[#D6A638]', 'bg-amber-50'],
    ['Registered Users', stats.totalUsers || 0, 'fa-users', 'text-[#123B70]', 'bg-blue-50'],
    ['Total Bookings', stats.totalBookings || 0, 'fa-ticket', 'text-[#123B70]', 'bg-blue-50'],
    ['Confirmed Bookings', stats.confirmedBookings || 0, 'fa-circle-check', 'text-emerald-600', 'bg-emerald-50'],
    ['Pending Bookings', stats.pendingBookings ?? stats.pendingVerification ?? 0, 'fa-clock', 'text-amber-600', 'bg-amber-50'],
    ['Cancelled / Rejected', stats.cancelledBookings || 0, 'fa-ban', 'text-rose-600', 'bg-rose-50'],
    ['Companies (Active / Total)', `${stats.activeCompanies || 0} / ${stats.totalCompanies || 0}`, 'fa-building', 'text-[#071B3A]', 'bg-slate-100'],
    ['Total Routes', stats.totalRoutes || 0, 'fa-route', 'text-[#123B70]', 'bg-blue-50'],
    ['Available Buses', `${stats.activeBuses || 0} / ${stats.totalBuses || 0}`, 'fa-bus', 'text-emerald-600', 'bg-emerald-50'],
    ['Seats Avail / Occupied', `${stats.availableSeatsCount || 0} / ${stats.occupiedSeatsCount || 0}`, 'fa-couch', 'text-[#123B70]', 'bg-blue-50'],
  ] : [];

  const weekRev = stats ? (stats.daily || []).reduce((s, d) => s + (d.revenue || 0), 0) : 0;
  const compPerf = stats && Array.isArray(stats.companyPerformance) ? stats.companyPerformance : [];

  $('view').innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h3 class="text-sm font-extrabold text-[#071B3A]">Live Database Metrics</h3>
        <p class="text-xs text-slate-500">All figures queried directly from the persistent database</p>
      </div>
      <button type="button" id="btn-verify-db" class="btn-ghost text-xs"><i class="fa-solid fa-database text-[#123B70]"></i>Verify Database Health</button>
    </div>

    ${statsFailed ? `<div class="card p-5 mb-5">${widgetErrorHtml(statsOutcome.reason && statsOutcome.reason.message, 'btn-retry-stats')}</div>` : `
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-5">
        ${cards.map(([t, v, i, c, bg]) => `
          <div class="card p-4 flex flex-col justify-between">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-slate-500">${t}</span>
              <div class="w-7 h-7 rounded-lg ${bg} flex items-center justify-center shrink-0"><i class="fa-solid ${i} ${c} text-xs"></i></div>
            </div>
            <div class="text-lg font-extrabold text-[#071B3A] mt-2 tabular-nums">${v}</div>
          </div>`).join('')}
      </div>

      <div class="grid lg:grid-cols-[1fr_1.5fr] gap-4 mb-5">
        <div class="card p-5">
          <div class="flex justify-between items-start mb-3">
            <div>
              <h3 class="font-extrabold text-sm text-[#071B3A]">7-Day Booking Activity</h3>
              <p class="text-xs text-slate-500">Confirmed revenue &amp; daily volume</p>
            </div>
            <div class="text-right">
              <span class="text-[11px] text-slate-500 block">7-day Total</span>
              <b class="text-[#071B3A] tabular-nums">${money(weekRev)}</b>
            </div>
          </div>
          ${chart(stats.daily || [])}
        </div>

        <div class="card p-5">
          <div class="flex justify-between items-center mb-3">
            <div>
              <h3 class="font-extrabold text-sm text-[#071B3A]">Company Performance Summary</h3>
              <p class="text-xs text-slate-500">Fleet, bookings &amp; verified revenue per transport company</p>
            </div>
            ${canSeeTab(TABS.find((x) => x.id === 'Companies')) ? '<button data-tab="Companies" class="text-xs font-bold text-[#123B70] hover:underline">Manage Companies</button>' : ''}
          </div>
          ${table(
            ['Company', 'Status', 'Buses', 'Bookings', 'Confirmed', 'Pending', 'Verified Revenue'],
            compPerf.map((c) => `<tr>
              <td class="p-2.5 font-extrabold text-[#071B3A]">${esc(c.companyName)}</td>
              <td class="p-2.5">${pill(c.status)}</td>
              <td class="p-2.5 font-bold">${c.busesCount}</td>
              <td class="p-2.5">${c.totalBookings}</td>
              <td class="p-2.5 text-emerald-700 font-bold">${c.confirmedBookings}</td>
              <td class="p-2.5 text-amber-700 font-bold">${c.pendingBookings}</td>
              <td class="p-2.5 font-extrabold text-[#071B3A]">${money(c.confirmedRevenue)}</td>
            </tr>`),
            'No company performance records available.',
          )}
        </div>
      </div>
    `}

    ${hasPerm('view_bookings') ? `
      <div class="card p-5">
        <div class="flex justify-between items-center mb-3">
          <h3 class="font-extrabold text-sm text-[#071B3A]">Recent Bookings</h3>
          <button data-tab="Bookings" class="text-xs font-bold text-[#123B70] hover:underline">Open Full Queue</button>
        </div>
        ${bookingsFailed
          ? widgetErrorHtml(bookingsOutcome.reason && bookingsOutcome.reason.message, 'btn-retry-bookings')
          : table(BOOKING_HEADS, bookings.slice(0, 6).map((b) => bookingRow(b, false)), 'No bookings yet.')}
      </div>` : ''}
  `;

  $('btn-retry-stats')?.addEventListener('click', () => load());
  $('btn-retry-bookings')?.addEventListener('click', () => load());
  $('btn-verify-db')?.addEventListener('click', async () => {
    try {
      const { health } = await call('GET', '/admin/db-verify');
      const counts = health.tableCounts || {};
      openModal(
        'Database Verification Report',
        `<div class="space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div><span class="text-slate-500 block">Connection</span><strong class="${health.connected ? 'text-emerald-700' : 'text-rose-700'}">${health.connected ? 'Connected' : 'Error'}</strong></div>
            <div><span class="text-slate-500 block">Driver / Latency</span><strong>${esc(health.driver || 'unknown')} · ${health.latencyMs || 0}ms</strong></div>
            <div><span class="text-slate-500 block">Database Name</span><strong class="font-mono">${esc(health.databaseName || '-')}</strong></div>
            <div><span class="text-slate-500 block">Read / Write Probe</span><strong>${health.readOk ? 'Read OK' : 'Read Fail'} · ${health.writeOk ? 'Write OK' : 'Write Fail'}</strong></div>
          </div>
          ${health.missingTables && health.missingTables.length
            ? `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">Missing tables: ${esc(health.missingTables.join(', '))}</div>`
            : '<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">All required tables verified cleanly.</div>'}
          <div class="max-h-56 overflow-y-auto border border-slate-200 rounded-xl">
            <table class="w-full text-xs">
              <thead><tr class="bg-slate-50 text-slate-500 border-b"><th class="p-2 text-left">Table</th><th class="p-2 text-right">Rows</th></tr></thead>
              <tbody class="divide-y divide-slate-100">${Object.entries(counts).map(([tbl, n]) => `<tr><td class="p-2 font-mono">${esc(tbl)}</td><td class="p-2 text-right font-bold tabular-nums">${Number(n || 0)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>`,
        'max-w-lg',
      );
    } catch (ex) {
      showToast(ex.message || 'Database verification failed', true);
    }
  });
}

// ---------- Registered Users ----------
let userSearchQuery = '';
let usersPage = 1;
const USERS_PAGE_SIZE = 25;
let userSearchDebounce = null;
async function usersTab() {
  const res = await call('GET', `/admin/users?page=${usersPage}&limit=${USERS_PAGE_SIZE}&q=${encodeURIComponent(userSearchQuery)}`);
  const users = res.users || [];
  const pag = res.pagination || { page: usersPage, limit: USERS_PAGE_SIZE, total: users.length, totalPages: 1 };
  const totalPages = Math.max(1, Number(pag.totalPages) || 1);
  if (usersPage > totalPages) usersPage = totalPages;

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Registered Passenger Accounts</h2>
          <p class="text-xs text-slate-500">Showing ${users.length} of ${Number(pag.total || users.length)} persisted user account(s) (Page ${pag.page} of ${totalPages})</p>
        </div>
        <div class="flex items-center gap-2">
          <input id="usr-search" class="in !w-64" placeholder="Search name, email, phone, CNIC..." value="${esc(userSearchQuery)}">
          <button id="usr-search-btn" type="button" class="btn text-xs">Search</button>
        </div>
      </div>
      ${table(
        ['ID', 'Full Name', 'Email', 'Phone', 'CNIC', 'Address', 'Status', 'Registered'],
        users.map((u) => `<tr>
          <td class="p-3 font-mono text-[11px] text-slate-500">${esc(u.id)}</td>
          <td class="p-3 font-extrabold text-[#071B3A]">${esc(u.name)}</td>
          <td class="p-3 font-mono">${esc(u.email)}</td>
          <td class="p-3 font-mono">${esc(u.phone)}</td>
          <td class="p-3 font-mono">${esc(u.cnic || '-')}</td>
          <td class="p-3 max-w-xs truncate">${esc(u.currentAddress || '-')}</td>
          <td class="p-3">${pill(u.status || 'Active')}</td>
          <td class="p-3 text-slate-500 whitespace-nowrap">${esc((u.createdAt || '').slice(0, 16).replace('T', ' '))}</td>
        </tr>`),
        'No registered users found.',
      )}
      <div class="flex flex-wrap items-center justify-between gap-2 mt-4 no-print">
        <span class="text-xs font-semibold text-slate-500">Page ${pag.page} of ${totalPages}</span>
        <div class="flex items-center gap-2">
          <button id="usr-prev-btn" type="button" class="btn-ghost !py-1.5 !px-3 text-xs" ${pag.page <= 1 ? 'disabled' : ''}>Previous</button>
          <button id="usr-next-btn" type="button" class="btn-ghost !py-1.5 !px-3 text-xs" ${pag.page >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>
    </div>
  `;
  const runSearch = () => {
    userSearchQuery = ($('usr-search') && $('usr-search').value) || '';
    usersPage = 1;
    usersTab();
  };
  $('usr-search-btn')?.addEventListener('click', runSearch);
  $('usr-search')?.addEventListener('input', () => {
    clearTimeout(userSearchDebounce);
    userSearchDebounce = setTimeout(runSearch, 220);
  });
  $('usr-search')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(userSearchDebounce); runSearch(); }
  });
  $('usr-prev-btn')?.addEventListener('click', () => { if (usersPage > 1) { usersPage -= 1; usersTab(); } });
  $('usr-next-btn')?.addEventListener('click', () => { if (usersPage < totalPages) { usersPage += 1; usersTab(); } });
}

// ---------- Bookings ----------
function bookingRow(b, actions) {
  const lead = b.passengers && b.passengers[0] ? b.passengers[0] : { name: '-', cnic: '-', phone: '-' };
  const canApprove = hasPerm('approve_bookings') && ['Pending Verification', 'Payment Pending', 'Pending', 'Under Review', 'Rejected'].includes(b.status);
  const canReject = hasPerm('approve_bookings') && ['Pending Verification', 'Payment Pending', 'Pending', 'Under Review'].includes(b.status);
  const canCancel = hasPerm('cancel_bookings') && b.status === 'Confirmed';

  return `<tr class="align-top hover:bg-slate-50/60 transition">
    <td class="p-3 font-extrabold text-[#123B70] whitespace-nowrap">${esc(b.id)}<br><span class="text-[10px] font-semibold text-slate-400 uppercase">${b.type === 'bus' ? 'Bus' : '2D Car'}</span></td>
    <td class="p-3"><b>${esc(lead.name)}</b><br><span class="text-slate-500">CNIC ${esc(lead.cnic)}</span><br><span class="text-slate-500">${esc(lead.phone)}</span></td>
    <td class="p-3 whitespace-nowrap font-semibold">${esc(b.from)} &rarr; ${esc(b.to)}<br><span class="text-xs font-normal text-slate-500">${esc(b.operatorName)}</span></td>
    <td class="p-3 whitespace-nowrap">${esc(b.date)}${b.time ? `<br><span class="text-slate-500">${esc(b.time)}</span>` : ''}</td>
    <td class="p-3 font-mono font-bold">${esc((b.seats || []).join(', '))}</td>
    <td class="p-3">${esc(b.currentCity || '-')}<br>${mapLink(b.pickup)}</td>
    <td class="p-3 whitespace-nowrap font-bold text-[#071B3A]">${money(b.amount ? b.amount.total : 0)}<br><span class="font-normal text-[11px] text-slate-500 capitalize">${esc(b.paymentMethod || '')}</span>${b.transactionId ? `<br><span class="font-mono text-[10px] text-[#123B70] bg-blue-50 px-1.5 py-0.5 rounded inline-block mt-0.5">Ref: ${esc(b.transactionId)}</span>` : ''}</td>
    <td class="p-3">${pill(b.status)}</td>
    ${actions ? `<td class="p-3 whitespace-nowrap text-right">
      <div class="inline-flex flex-wrap gap-1 justify-end">
        ${canApprove ? `<button type="button" data-approve="${esc(b.id)}" class="btn-approve" title="Verify payment & Confirm booking"><i class="fa-solid fa-check"></i>Approve</button>` : ''}
        ${canReject ? `<button type="button" data-reject="${esc(b.id)}" class="btn-reject" title="Reject booking"><i class="fa-solid fa-xmark"></i>Reject</button>` : ''}
        ${canCancel ? `<button type="button" data-cancel="${esc(b.id)}" class="btn-danger !text-[11px] !py-1 !px-2.5">Cancel</button>` : ''}
        <button type="button" data-inspect="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2" title="Inspect details & manage phone"><i class="fa-solid fa-user-shield"></i>Inspect</button>
        ${hasPerm('cancel_bookings') ? `<button type="button" data-delete="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 text-rose-600 border-rose-200 hover:bg-rose-50" title="Archive booking"><i class="fa-solid fa-trash"></i></button>` : ''}
      </div>
    </td>` : ''}
  </tr>`;
}

const BOOKING_HEADS = ['ID', 'Passenger', 'Route / Company', 'Travel Date', 'Seats', 'Pickup', 'Payment & Total', 'Status'];

function filtered() {
  const q = filters.q.trim().toLowerCase();
  return bookings.filter((b) => {
    const passengers = b.passengers || [];
    const text = [b.id, b.ticketNumber, b.currentCity, b.operatorName, b.transactionId, ...passengers.flatMap((p) => [p.name, p.phone, p.cnic])].join(' ').toLowerCase();
    const compMatch = !filters.companyId || b.companyId === filters.companyId || (() => {
      const c = cachedCompanies.find((x) => x.id === filters.companyId);
      return c && String(b.operatorName || '').toLowerCase().includes(c.name.toLowerCase());
    })();
    return (!q || text.includes(q))
      && compMatch
      && (!filters.status || b.status === filters.status)
      && (!filters.type || b.type === filters.type)
      && (!filters.from || b.date >= filters.from)
      && (!filters.to || b.date <= filters.to);
  });
}

function paintBookingRows() {
  const list = filtered();
  const totalPages = Math.max(1, Math.ceil(list.length / BOOKINGS_PAGE_SIZE));
  if (bookingsPage > totalPages) bookingsPage = totalPages;
  if (bookingsPage < 1) bookingsPage = 1;
  const start = (bookingsPage - 1) * BOOKINGS_PAGE_SIZE;
  const slice = list.slice(start, start + BOOKINGS_PAGE_SIZE);

  $('b-count').textContent = `Showing ${slice.length} of ${list.length} filtered bookings (${bookings.length} total) · Page ${bookingsPage}/${totalPages}`;
  $('b-table').innerHTML = table([...BOOKING_HEADS, 'Actions'], slice.map((b) => bookingRow(b, true)), 'No bookings match these filters.');
  const pagEl = $('b-pagination');
  if (pagEl) {
    pagEl.innerHTML = `
      <span class="text-xs font-semibold text-slate-500">Page ${bookingsPage} of ${totalPages}</span>
      <div class="flex items-center gap-2">
        <button id="b-prev-btn" type="button" class="btn-ghost !py-1.5 !px-3 text-xs" ${bookingsPage <= 1 ? 'disabled' : ''}>Previous</button>
        <button id="b-next-btn" type="button" class="btn-ghost !py-1.5 !px-3 text-xs" ${bookingsPage >= totalPages ? 'disabled' : ''}>Next</button>
      </div>
    `;
    $('b-prev-btn')?.addEventListener('click', () => { if (bookingsPage > 1) { bookingsPage -= 1; paintBookingRows(); } });
    $('b-next-btn')?.addEventListener('click', () => { if (bookingsPage < totalPages) { bookingsPage += 1; paintBookingRows(); } });
  }
}

async function bookingsTab() {
  const [, bookingsRes] = await Promise.all([
    ensureAdminData({ companies: true }),
    call('GET', '/admin/bookings'),
  ]);
  bookings = bookingsRes.bookings || [];
  bookingsPage = 1;
  $('view').innerHTML = `<div class="card p-5">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="font-extrabold text-base text-[#071B3A]">Booking &amp; Payment Verification</h2>
        <p class="text-xs text-slate-500">Verify manual EasyPaisa / Bank Alfalah references before issuing downloadable tickets</p>
      </div>
      ${hasPerm('export_reports') ? '<button id="export" type="button" class="btn-ghost text-xs font-bold"><i class="fa-solid fa-file-csv text-emerald-600"></i>Export CSV</button>' : ''}
    </div>
    <div class="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5 mb-4 no-print">
      <input id="f-q" class="in lg:col-span-2" placeholder="Search passenger, CNIC, phone, ref..." value="${esc(filters.q)}">
      <select id="f-company" class="in">
        <option value="">All Companies</option>
        ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${filters.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      <select id="f-status" class="in">
        <option value="">All Statuses</option>
        <option value="Pending Verification" ${filters.status === 'Pending Verification' ? 'selected' : ''}>Pending Verification</option>
        <option value="Under Review" ${filters.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
        <option value="Confirmed" ${filters.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
        <option value="Rejected" ${filters.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
        <option value="Cancelled" ${filters.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
        <option value="Completed" ${filters.status === 'Completed' ? 'selected' : ''}>Completed</option>
      </select>
      <select id="f-type" class="in">
        <option value="">All Services</option>
        <option value="bus" ${filters.type === 'bus' ? 'selected' : ''}>Bus Service</option>
        <option value="car" ${filters.type === 'car' ? 'selected' : ''}>2D Car Service</option>
      </select>
      <input id="f-from" type="date" class="in" value="${filters.from}" title="Date from">
    </div>
    <div class="flex items-center justify-between mb-3 no-print">
      <span id="b-count" class="text-xs font-semibold text-slate-500"></span>
    </div>
    <div id="b-table"></div>
    <div id="b-pagination" class="flex flex-wrap items-center justify-between gap-2 mt-4 no-print"></div>
  </div>`;

  let bookingFilterDebounce = null;
  for (const [id, key] of [['f-q', 'q'], ['f-company', 'companyId'], ['f-status', 'status'], ['f-type', 'type'], ['f-from', 'from']]) {
    $(id).addEventListener('input', (e) => {
      filters[key] = e.target.value;
      bookingsPage = 1;
      if (id === 'f-q') {
        clearTimeout(bookingFilterDebounce);
        bookingFilterDebounce = setTimeout(paintBookingRows, 220);
      } else {
        paintBookingRows();
      }
    });
  }
  $('export')?.addEventListener('click', () => exportBookingCsv(filtered(), 'EasyTravel-Bookings'));
  paintBookingRows();
}

function exportBookingCsv(rowsList, filenamePrefix = 'EasyTravel-Report') {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Booking ID', 'Ticket #', 'Type', 'Status', 'Passenger Name', 'CNIC', 'Phone', 'From', 'To', 'Travel Date', 'Time', 'Company', 'Seats', 'Payment Method', 'Transaction Ref', 'Total (PKR)', 'Booked At'];
  const rows = rowsList.map((b) => {
    const p = (b.passengers && b.passengers[0]) || {};
    return [b.id, b.ticketNumber || b.id, b.type, b.status, p.name, p.cnic, p.phone, b.from, b.to, b.date, b.time || '', b.operatorName, (b.seats || []).join(' '), b.paymentMethod || '', b.transactionId || '', b.amount ? b.amount.total : 0, b.createdAt];
  });
  const csv = `\ufeff${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Global booking & navigation click delegation
$('view').addEventListener('click', async (e) => {
  const tabJump = e.target.closest('[data-tab]');
  if (tabJump) {
    tab = tabJump.dataset.tab;
    load();
    return;
  }

  const approveBtn = e.target.closest('[data-approve]');
  const rejectBtn = e.target.closest('[data-reject]');
  const cancelBtn = e.target.closest('[data-cancel]');
  const inspectBtn = e.target.closest('[data-inspect]');
  const deleteBtn = e.target.closest('[data-delete]');

  if (approveBtn) {
    const id = approveBtn.dataset.approve;
    try {
      await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/status`, { status: 'Confirmed' });
      showToast(`Booking ${id} verified and confirmed`);
      await load();
    } catch (ex) { showToast(ex.message, true); }
    return;
  }

  if (rejectBtn) {
    const id = rejectBtn.dataset.reject;
    if (!(await confirmAction('Reject Booking', `Reject booking ${id}? Reserved seats will be released.`, 'Reject Booking', true))) return;
    try {
      await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/status`, { status: 'Rejected' });
      showToast(`Booking ${id} marked Rejected`);
      await load();
    } catch (ex) { showToast(ex.message, true); }
    return;
  }

  if (cancelBtn) {
    const id = cancelBtn.dataset.cancel;
    if (!(await confirmAction('Cancel Booking', `Cancel booking ${id}? Seats will be released back to inventory.`, 'Cancel Booking', true))) return;
    try {
      await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/cancel`);
      showToast(`Booking ${id} cancelled`);
      await load();
    } catch (ex) { showToast(ex.message, true); }
    return;
  }

  if (inspectBtn) {
    const id = inspectBtn.dataset.inspect;
    const b = bookings.find((x) => x.id === id);
    if (!b) return;
    const passengers = b.passengers || [];
    const leadPhone = (passengers[0] && passengers[0].phone) || b.contactPhone || '';
    const isVerified = (b.status === 'Confirmed' || b.status === 'Completed') && b.paymentVerified !== false;

    openModal(
      `Inspect Booking · ${b.id}`,
      `<div class="space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div><span class="text-slate-500 block">Status</span>${pill(b.status)}</div>
          <div><span class="text-slate-500 block">Payment Verified</span><strong class="${isVerified ? 'text-emerald-700' : 'text-amber-700'}">${isVerified ? 'Yes (Ticket Unlocked)' : 'No (Download Locked)'}</strong></div>
          <div><span class="text-slate-500 block">Method</span><strong>${esc(b.paymentMethod || '-')}</strong></div>
          <div><span class="text-slate-500 block">Transaction Ref</span><strong class="font-mono">${esc(b.transactionId || '-')}</strong></div>
        </div>
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <h4 class="font-extrabold text-slate-800">Passengers</h4>
            <button type="button" id="btn-verify-pax-audit" class="btn-ghost !text-[11px] !py-1 !px-2.5 text-emerald-700 border-emerald-200">
              <i class="fa-solid fa-shield-check"></i>Log Passenger Verification
            </button>
          </div>
          ${table(
            ['#', 'Name', 'CNIC', 'Phone', 'Email'],
            passengers.map((p, idx) => `<tr>
              <td class="p-2 font-bold">${idx + 1}</td>
              <td class="p-2 font-bold">${esc(p.name)}</td>
              <td class="p-2 font-mono">${esc(p.cnic)}</td>
              <td class="p-2 font-mono">${esc(p.phone || '-')}</td>
              <td class="p-2 font-mono text-slate-500">${esc(p.email || b.email || '-')}</td>
            </tr>`),
            'No passengers.',
          )}
        </div>
        <form id="form-admin-phone" class="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
          <h4 class="font-extrabold text-slate-800">Update Registered Mobile Number</h4>
          <div class="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-bold text-slate-600 mb-1" for="adm-upd-phone">New Mobile Number *</label>
              <input id="adm-upd-phone" required class="in" value="${esc(leadPhone)}" placeholder="0300-1234567">
            </div>
            <div>
              <label class="block text-[11px] font-bold text-slate-600 mb-1" for="adm-upd-reason">Verification Reason *</label>
              <input id="adm-upd-reason" required class="in" placeholder="Counter CNIC check">
            </div>
          </div>
          <div class="flex justify-end pt-1">
            <button type="submit" class="btn text-xs">Update Phone &amp; Log</button>
          </div>
        </form>
      </div>`,
      'max-w-2xl',
    );

    $('btn-verify-pax-audit').addEventListener('click', async () => {
      try {
        await call('POST', `/admin/bookings/${encodeURIComponent(id)}/verify-passenger`, { note: 'Passenger CNIC verified by admin' });
        showToast(`Passenger verification logged for ${id}`);
      } catch (err) { showToast(err.message, true); }
    });

    $('form-admin-phone').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/phone`, {
          phone: $('adm-upd-phone').value.trim(),
          reason: $('adm-upd-reason').value.trim(),
        });
        closeModal();
        showToast(`Registered phone updated for ${id}`);
        await load();
      } catch (err) { showToast(err.message, true); }
    });
    return;
  }

  if (deleteBtn) {
    const id = deleteBtn.dataset.delete;
    if (!(await confirmAction('Archive Booking', `Archive booking ${id} and release its reserved seats?`, 'Archive Booking', true))) return;
    try {
      await call('DELETE', `/admin/bookings/${encodeURIComponent(id)}`);
      showToast(`Booking ${id} archived`);
      await load();
    } catch (ex) { showToast(ex.message, true); }
  }
});

// ---------- Manifest ----------
function manifestHtml() {
  const day = bookings.filter((b) => b.date === manifestDate && b.status === 'Confirmed');
  const groups = new Map();
  day.forEach((b) => {
    const key = `${b.type === 'bus' ? 'Bus' : '2D Car'} · ${b.operatorName} · ${b.from} -> ${b.to}${b.time ? ` · ${b.time}` : ''}`;
    if (!groups.has(key)) groups.set(key, []);
    (b.passengers || []).forEach((p, i) => groups.get(key).push({ seat: b.seats[i], name: p.name, cnic: p.cnic, phone: p.phone, city: b.currentCity, pickup: b.pickup, id: b.id }));
  });
  if (!groups.size) return '<p class="text-sm text-slate-500 py-10 text-center font-medium">No confirmed passengers for this date.</p>';
  return [...groups].map(([title, rows]) => `
    <div class="mb-6 border border-slate-200 rounded-xl overflow-hidden">
      <div class="bg-slate-50 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
        <h3 class="font-extrabold text-sm text-slate-800">${esc(title)}</h3>
        <span class="text-xs font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">${rows.length} passenger${rows.length > 1 ? 's' : ''}</span>
      </div>
      ${table(['Seat', 'Passenger Name', 'CNIC', 'Phone Number', 'City', 'Pickup', 'Booking ID'],
        rows.sort((a, b) => String(a.seat).localeCompare(String(b.seat), undefined, { numeric: true })).map((r) => `<tr>
          <td class="p-3 font-mono font-bold text-blue-600">${esc(r.seat)}</td>
          <td class="p-3 font-bold">${esc(r.name)}</td>
          <td class="p-3 font-mono">${esc(r.cnic)}</td>
          <td class="p-3">${esc(r.phone)}</td>
          <td class="p-3">${esc(r.city || '-')}</td>
          <td class="p-3">${mapLink(r.pickup)}</td>
          <td class="p-3 font-mono text-slate-500">${esc(r.id)}</td>
        </tr>`))}
    </div>`).join('');
}

async function manifestTab() {
  bookings = (await call('GET', '/admin/bookings')).bookings;
  $('view').innerHTML = `<div class="card p-5">
    <div class="flex flex-wrap items-end justify-between gap-3 mb-5 no-print">
      <div>
        <h2 class="font-extrabold text-base text-[#071B3A]">Trip &amp; Passenger Manifest</h2>
        <p class="text-xs text-slate-500">Printable counter departure list</p>
      </div>
      <div class="flex items-end gap-2.5">
        <div>
          <label class="block text-[11px] font-bold text-slate-600 mb-1" for="m-date">Travel Date</label>
          <input id="m-date" type="date" class="in" value="${manifestDate}">
        </div>
        <button id="m-print" class="btn text-xs"><i class="fa-solid fa-print"></i>Print Manifest</button>
      </div>
    </div>
    <div id="print-area">
      <div class="hidden print:block mb-4 pb-2 border-b">
        <h2 class="font-extrabold text-lg text-[#071B3A]">EasyTravel · Passenger Manifest</h2>
        <p class="text-xs text-slate-500">Date: ${esc(manifestDate)}</p>
      </div>
      <div id="m-body">${manifestHtml()}</div>
    </div>
  </div>`;
  $('m-date').addEventListener('input', (e) => { manifestDate = e.target.value; $('m-body').innerHTML = manifestHtml(); });
  $('m-print').addEventListener('click', () => window.print());
}

// ---------- Companies Module ----------
async function companiesTab() {
  const { companies } = await call('GET', '/admin/companies');
  cachedCompanies = companies;
  adminCacheAt.companies = Date.now();
  const canCreate = isSuper();
  const canEdit = hasPerm('manage_companies');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Transport Companies</h2>
          <p class="text-xs text-slate-500">Manage partner coach operators, branding logos, office addresses, and company status</p>
        </div>
        ${canCreate ? '<button id="btn-add-company" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add Transport Company</button>' : ''}
      </div>
      <div id="company-table">
        ${table(
          ['Company', 'Type', 'HQ & Office Address', 'Contact & Email', 'Status', 'Actions'],
          companies.map((c) => `<tr>
            <td class="p-3">
              <div class="flex items-center gap-3">
                ${companyLogoHtml(c, 'w-10 h-10')}
                <div>
                  <div class="font-extrabold text-[#071B3A]">${esc(c.name)}</div>
                  <div class="text-[11px] text-slate-500 max-w-xs truncate">${esc(c.description || '-')}</div>
                </div>
              </div>
            </td>
            <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700">${esc(c.type)}</span></td>
            <td class="p-3"><div class="font-semibold">${esc(c.cityHeadquarters || 'Quetta')}</div><div class="text-[11px] text-slate-500">${esc(c.address || '-')}</div></td>
            <td class="p-3 font-mono text-[11px]">${esc(c.phone || '-')}<br><span class="text-slate-500">${esc(c.email || '-')}</span></td>
            <td class="p-3">${pill(c.status || 'Active')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-report-company="${esc(c.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1" title="Company Revenue Report"><i class="fa-solid fa-chart-column"></i>Report</button>
              ${canEdit ? `<button data-toggle-company="${esc(c.id)}" data-next-status="${c.status === 'Active' ? 'Inactive' : 'Active'}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1">${c.status === 'Active' ? 'Deactivate' : 'Activate'}</button>` : ''}
              ${canEdit ? `<button data-edit-company="${esc(c.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
              ${canCreate ? `<button data-del-company="${esc(c.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : ''}
            </td>
          </tr>`),
          'No transport companies configured.',
        )}
      </div>
    </div>
  `;

  function openCompanyForm(existing = null) {
    openModal(
      existing ? `Edit Company · ${existing.name}` : 'Add Transport Company',
      `<form id="form-company" class="space-y-3">
        <div class="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div id="cp-logo-preview">${companyLogoHtml(existing || { name: 'ET', logoUrl: '' }, 'w-14 h-14')}</div>
          <div class="flex-1 space-y-1.5">
            <label class="block text-xs font-bold text-slate-600">Company Logo (Upload or URL)</label>
            <div class="flex gap-2">
              <input id="cp-logo-url" class="in" value="${esc((existing && existing.logoUrl) || '')}" placeholder="/assets/images/companies/al-munir.webp or https://...">
              <label class="btn-ghost text-xs whitespace-nowrap cursor-pointer">
                <i class="fa-solid fa-upload"></i>Upload
                <input id="cp-logo-file" type="file" accept="image/*" class="hidden">
              </label>
            </div>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Company Name *</label>
            <input id="cp-name" required class="in" value="${esc((existing && existing.name) || '')}" placeholder="e.g. Balochistan Express">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Service Type *</label>
            <select id="cp-type" class="in">
              <option value="Bus Service" ${existing?.type === 'Bus Service' ? 'selected' : ''}>Bus Service</option>
              <option value="2D Car Rental" ${existing?.type === '2D Car Rental' ? 'selected' : ''}>2D Car Rental</option>
              <option value="Bus & Car Service" ${existing?.type === 'Bus & Car Service' ? 'selected' : ''}>Bus &amp; Car Service</option>
            </select>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Headquarters City *</label>
            <input id="cp-city" required class="in" value="${esc((existing && existing.cityHeadquarters) || 'Quetta')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Status</label>
            <select id="cp-status" class="in">
              <option value="Active" ${(!existing || existing.status === 'Active') ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${existing?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              <option value="Suspended" ${existing?.status === 'Suspended' ? 'selected' : ''}>Suspended</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Office Address</label>
          <input id="cp-address" class="in" value="${esc((existing && existing.address) || '')}" placeholder="Terminal office street address">
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Contact Number</label>
            <input id="cp-phone" class="in" value="${esc((existing && existing.phone) || '')}" placeholder="081-2839000">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Email</label>
            <input id="cp-email" type="email" class="in" value="${esc((existing && existing.email) || '')}" placeholder="info@company.pk">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Company Description</label>
          <textarea id="cp-desc" rows="2" class="in" placeholder="Coach comfort, routes, and services...">${esc((existing && existing.description) || '')}</textarea>
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" id="cp-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">${existing ? 'Save Changes' : 'Register Company'}</button>
        </div>
      </form>`,
      'max-w-xl',
    );

    $('cp-cancel').addEventListener('click', closeModal);
    $('cp-logo-file').addEventListener('change', async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        const dataUrl = await compressImageFile(f, 280);
        $('cp-logo-url').value = dataUrl;
        $('cp-logo-preview').innerHTML = companyLogoHtml({ name: $('cp-name').value || 'CO', logoUrl: dataUrl }, 'w-14 h-14');
      } catch (err) { showToast(err.message, true); }
    });

    $('form-company').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const payload = {
        name: $('cp-name').value,
        type: $('cp-type').value,
        cityHeadquarters: $('cp-city').value,
        address: $('cp-address').value,
        phone: $('cp-phone').value,
        email: $('cp-email').value,
        logoUrl: $('cp-logo-url').value,
        description: $('cp-desc').value,
        status: $('cp-status').value,
      };
      try {
        if (existing) {
          await call('PUT', `/admin/companies/${encodeURIComponent(existing.id)}`, payload);
          showToast('Company details updated');
        } else {
          await call('POST', '/admin/companies', payload);
          showToast('Transport company created');
        }
        closeModal();
        companiesTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-company')?.addEventListener('click', () => openCompanyForm(null));

  $('company-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-company]')?.dataset.editCompany;
    const toggleBtn = e.target.closest('[data-toggle-company]');
    const delId = e.target.closest('[data-del-company]')?.dataset.delCompany;
    const reportId = e.target.closest('[data-report-company]')?.dataset.reportCompany;

    if (reportId) {
      try {
        const rep = await call('GET', `/admin/companies/${encodeURIComponent(reportId)}/report`);
        openModal(
          `Company Performance · ${rep.company.name}`,
          `<div class="space-y-4 text-xs">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-slate-500 block">Fleet Buses</span><strong class="text-base">${rep.busesCount}</strong></div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-slate-500 block">Schedules</span><strong class="text-base">${rep.schedulesCount}</strong></div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-slate-500 block">Confirmed</span><strong class="text-base text-emerald-700">${rep.summary.confirmedBookings}</strong></div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-slate-500 block">Revenue</span><strong class="text-base text-[#071B3A]">${money(rep.summary.confirmedRevenue)}</strong></div>
            </div>
            ${table(
              ['Booking', 'Passenger', 'Route', 'Date', 'Amount', 'Status'],
              (rep.rows || []).slice(0, 15).map((r) => `<tr>
                <td class="p-2 font-mono font-bold">${esc(r.id)}</td>
                <td class="p-2">${esc((r.passengers && r.passengers[0] && r.passengers[0].name) || '-')}</td>
                <td class="p-2">${esc(r.from)} &rarr; ${esc(r.to)}</td>
                <td class="p-2">${esc(r.date)}</td>
                <td class="p-2 font-bold">${money((r.amount && r.amount.total) || 0)}</td>
                <td class="p-2">${pill(r.status)}</td>
              </tr>`),
              'No bookings recorded for this company yet.',
            )}
          </div>`,
          'max-w-3xl',
        );
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (toggleBtn) {
      const id = toggleBtn.dataset.toggleCompany;
      const nextStatus = toggleBtn.dataset.nextStatus;
      try {
        await call('PATCH', `/admin/companies/${encodeURIComponent(id)}/status`, { status: nextStatus });
        showToast(`Company status updated to ${nextStatus}`);
        companiesTab();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (delId) {
      if (!(await confirmAction('Delete Company', 'Delete this company? Companies with existing buses, schedules, or bookings cannot be deleted.', 'Delete Company'))) return;
      try {
        await call('DELETE', `/admin/companies/${encodeURIComponent(delId)}`);
        showToast('Company deleted');
        companiesTab();
      } catch (err) { showToast(err.message, true); }
      return;
    }

    if (editId) {
      const target = companies.find((c) => c.id === editId);
      if (target) openCompanyForm(target);
    }
  });
}

// ---------- Buses Fleet Management ----------
async function busesTab() {
  await ensureAdminData({ companies: true, buses: true, layouts: true, busTypes: true }, { required: ['buses'] });
  const buses = cachedBuses;
  const layoutById = new Map(cachedLayouts.map((l) => [l.id, l]));
  const canAdd = hasPerm('add_buses');
  const canEdit = hasPerm('edit_buses');
  const canDelete = hasPerm('delete_buses');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Bus Fleet Inventory</h2>
          <p class="text-xs text-slate-500">Manage unlimited coaches, bus types, seat layouts, registration numbers, and maintenance status</p>
        </div>
        <div class="flex items-center gap-2">
          <select id="bus-company-filter" class="in !w-auto">
            <option value="">All Companies</option>
            ${cachedCompanies.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
          </select>
          ${canAdd ? '<button id="btn-add-bus" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add New Bus</button>' : ''}
        </div>
      </div>
      <div id="buses-table"></div>
    </div>
  `;

  function renderBusRows(filterCompId = '') {
    const list = filterCompId ? buses.filter((b) => b.companyId === filterCompId) : buses;
    $('buses-table').innerHTML = table(
      ['Bus / Coach', 'Company', 'Type & Layout', 'Route & Base Fare', 'Maintenance & Status', 'Actions'],
      list.map((b) => {
        const linkedLayout = b.seatLayoutId ? layoutById.get(b.seatLayoutId) : null;
        return `<tr>
          <td class="p-3">
            <div class="flex items-center gap-2.5">
              ${companyLogoHtml({ name: b.busName || b.operator, logoUrl: b.image }, 'w-10 h-10')}
              <div>
                <div class="font-extrabold text-[#071B3A]">${esc(b.busName || b.operator)}</div>
                <div class="text-[11px] text-slate-500 font-mono">${esc(b.registrationNumber || b.id)} ${b.model ? `· ${esc(b.model)}` : ''}</div>
              </div>
            </div>
          </td>
          <td class="p-3 font-bold">${esc(b.operator)}</td>
          <td class="p-3">
            <span class="px-2 py-0.5 rounded bg-blue-50 text-[#123B70] font-bold text-[11px]">${esc(b.type)}</span>
            <span class="ml-1 font-bold text-slate-700">${b.totalSeats} seats</span>
            <div class="text-[11px] text-slate-500 mt-0.5">${linkedLayout ? `<button type="button" data-open-layout="${esc(linkedLayout.id)}" class="text-[#123B70] underline font-semibold">${esc(linkedLayout.name)} (${esc(linkedLayout.arrangement)})</button>` : 'Default Layout'}</div>
          </td>
          <td class="p-3">${esc(b.from)} &rarr; ${esc(b.to)}<br><span class="font-bold text-emerald-700">${money((b.classes && b.classes[0] && b.classes[0].price) || 4000)}</span></td>
          <td class="p-3 space-y-1">${pill(b.maintenanceStatus || 'Operational')} ${pill(b.status || 'Active')}</td>
          <td class="p-3 whitespace-nowrap text-right">
            <button data-bus-history="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-clock-rotate-left"></i>History</button>
            ${canEdit ? `<button data-edit-bus="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
            ${canDelete ? `<button data-del-bus="${esc(b.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : ''}
          </td>
        </tr>`;
      }),
      'No buses registered yet.',
    );
  }
  renderBusRows();

  $('bus-company-filter').addEventListener('change', (e) => renderBusRows(e.target.value));

  function openBusForm(existing = null) {
    const typeChoices = cachedBusTypes.length ? cachedBusTypes : [{ name: 'Sleeper' }, { name: 'Business Class' }, { name: 'Standard' }, { name: 'Executive' }];
    const existingFac = new Set((existing && existing.facilities) || ['LED TV', 'Air Conditioning (AC)', 'Mobile Charging Ports']);
    openModal(
      existing ? `Edit Bus · ${existing.busName || existing.id}` : 'Add Bus to Fleet',
      `<form id="form-bus" class="space-y-3">
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Transport Company *</label>
            <select id="bs-company" required class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${(existing && existing.companyId === c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Bus Name / Fleet Label *</label>
            <input id="bs-name" required class="in" value="${esc((existing && existing.busName) || '')}" placeholder="e.g. Royal Coach #05">
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Registration Number</label>
            <input id="bs-reg" class="in" value="${esc((existing && existing.registrationNumber) || '')}" placeholder="QTA-2026">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Coach Model</label>
            <input id="bs-model" class="in" value="${esc((existing && existing.model) || '')}" placeholder="Yutong ZK6122H9">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Bus Type *</label>
            <select id="bs-type" class="in">
              ${typeChoices.map((bt) => `<option value="${esc(bt.name)}" ${(existing && existing.type === bt.name) ? 'selected' : ''}>${esc(bt.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Origin City *</label>
            <input id="bs-from" required class="in" value="${esc((existing && existing.from) || 'Quetta')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Destination City *</label>
            <input id="bs-to" required class="in" value="${esc((existing && existing.to) || 'Karachi')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Base Fare (PKR) *</label>
            <input id="bs-price" type="number" required class="in" value="${(existing && existing.classes && existing.classes[0] && existing.classes[0].price) || 4000}">
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Seat Layout Template</label>
            <select id="bs-layout" class="in">
              <option value="">Auto-generate from Bus Type</option>
              ${cachedLayouts.map((l) => `<option value="${esc(l.id)}" ${(existing && existing.seatLayoutId === l.id) ? 'selected' : ''}>${esc(l.name)} (${esc(l.arrangement)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Maintenance Status</label>
            <select id="bs-maint" class="in">
              <option value="Operational" ${(!existing || existing.maintenanceStatus === 'Operational') ? 'selected' : ''}>Operational</option>
              <option value="Maintenance" ${existing?.maintenanceStatus === 'Maintenance' ? 'selected' : ''}>Maintenance</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Bus Status</label>
            <select id="bs-status" class="in">
              <option value="Active" ${(!existing || existing.status === 'Active') ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${existing?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Coach Photo (URL or Upload)</label>
          <div class="flex gap-2">
            <input id="bs-image" class="in" value="${esc((existing && existing.image) || '/assets/images/buses/business-bus.webp')}">
            <label class="btn-ghost text-xs whitespace-nowrap cursor-pointer">
              <i class="fa-solid fa-upload"></i>Photo
              <input id="bs-image-file" type="file" accept="image/*" class="hidden">
            </label>
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1.5">Facilities</label>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            ${FACILITY_CHOICES.map((f) => `<label class="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer"><input type="checkbox" name="bs-fac" value="${esc(f)}" ${existingFac.has(f) ? 'checked' : ''}><span>${esc(f)}</span></label>`).join('')}
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Description</label>
          <input id="bs-desc" class="in" value="${esc((existing && existing.description) || '')}" placeholder="Coach amenities & details">
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" id="bs-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">${existing ? 'Save Bus Changes' : 'Add Bus'}</button>
        </div>
      </form>`,
      'max-w-2xl',
    );

    $('bs-cancel').addEventListener('click', closeModal);
    $('bs-image-file').addEventListener('change', async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        $('bs-image').value = await compressImageFile(f, 400);
      } catch (err) { showToast(err.message, true); }
    });

    $('form-bus').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const companyId = $('bs-company').value;
      const comp = cachedCompanies.find((c) => c.id === companyId);
      const checkedFac = [...document.querySelectorAll('input[name="bs-fac"]:checked')].map((el) => el.value);
      const payload = {
        companyId,
        operator: comp ? comp.name : '',
        busName: $('bs-name').value,
        registrationNumber: $('bs-reg').value,
        model: $('bs-model').value,
        type: $('bs-type').value,
        from: $('bs-from').value,
        to: $('bs-to').value,
        price: Number($('bs-price').value) || 4000,
        classes: [{ label: $('bs-type').value, price: Number($('bs-price').value) || 4000 }],
        seatLayoutId: $('bs-layout').value || null,
        maintenanceStatus: $('bs-maint').value,
        status: $('bs-status').value,
        image: $('bs-image').value,
        facilities: checkedFac,
        description: $('bs-desc').value,
      };
      try {
        if (existing) {
          await call('PUT', `/admin/buses/${encodeURIComponent(existing.id)}`, payload);
          showToast('Bus updated');
        } else {
          await call('POST', '/admin/buses', payload);
          showToast('Bus added to fleet');
        }
        closeModal();
        busesTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-bus')?.addEventListener('click', () => openBusForm(null));

  $('buses-table').addEventListener('click', async (e) => {
    const layoutJump = e.target.closest('[data-open-layout]');
    if (layoutJump) {
      selectedLayoutId = layoutJump.dataset.openLayout;
      selectedLayoutDraft = null;
      tab = 'Seat Layouts';
      load();
      return;
    }

    const histId = e.target.closest('[data-bus-history]')?.dataset.busHistory;
    if (histId) {
      try {
        const res = await call('GET', `/admin/buses/${encodeURIComponent(histId)}/history`);
        openModal(
          `Booking History · ${res.bus.busName || res.bus.id}`,
          table(
            ['Ref', 'Passenger', 'Date', 'Seats', 'Total', 'Status'],
            (res.bookings || []).map((b) => `<tr>
              <td class="p-2.5 font-mono font-bold">${esc(b.id)}</td>
              <td class="p-2.5">${esc((b.passengers && b.passengers[0] && b.passengers[0].name) || '-')}</td>
              <td class="p-2.5">${esc(b.date)}</td>
              <td class="p-2.5 font-mono">${esc((b.seats || []).join(', '))}</td>
              <td class="p-2.5 font-bold">${money((b.amount && b.amount.total) || 0)}</td>
              <td class="p-2.5">${pill(b.status)}</td>
            </tr>`),
            'No bookings recorded on this bus yet.',
          ),
          'max-w-3xl',
        );
      } catch (err) { showToast(err.message, true); }
      return;
    }

    const editId = e.target.closest('[data-edit-bus]')?.dataset.editBus;
    if (editId) {
      const target = buses.find((b) => b.id === editId);
      if (target) openBusForm(target);
      return;
    }

    const delId = e.target.closest('[data-del-bus]')?.dataset.delBus;
    if (delId) {
      if (!(await confirmAction('Delete Bus', 'Delete this bus? Buses with linked booking records cannot be deleted.', 'Delete Bus'))) return;
      try {
        await call('DELETE', `/admin/buses/${encodeURIComponent(delId)}`);
        showToast('Bus deleted');
        busesTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

// ---------- Visual Interactive Seat Layout Builder ----------
function generateSeatsClient(draft) {
  const rows = Math.min(18, Math.max(1, Number(draft.rowsCount) || 8));
  const cols = Math.min(6, Math.max(1, Number(draft.colsCount) || 4));
  const decks = draft.hasUpperDeck ? ['lower', 'upper'] : ['main'];
  const colLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const prevMap = new Map((draft.seats || []).map((s) => [`${String(s.seatNumber).toUpperCase()}|${s.deck || 'main'}`, s]));
  const aisles = Array.isArray(draft.aisleAfterCols) ? draft.aisleAfterCols.map(Number) : [2];
  const isSleeper = /sleeper/i.test(String(draft.busType || '')) || draft.hasUpperDeck;
  const out = [];

  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      const letter = colLetters[c - 1] || `C${c}`;
      const pos = (c === 1 || c === cols) ? 'window' : ((aisles.includes(c) || aisles.includes(c - 1)) ? 'aisle' : 'middle');
      for (const deck of decks) {
        const suffix = deck === 'lower' ? '-L' : (deck === 'upper' ? '-U' : '');
        const seatNumber = `${r}${letter}${suffix}`;
        const prev = prevMap.get(`${seatNumber.toUpperCase()}|${deck}`);
        const defCat = isSleeper ? (deck === 'upper' ? 'Sleeper Upper' : 'Sleeper Lower') : (r <= 2 ? 'VIP' : 'Standard');
        out.push({
          id: (prev && prev.id) || `${draft.id || 'new'}:${seatNumber}:${deck}`,
          seatNumber,
          rowNo: r,
          colNo: c,
          deck,
          category: (prev && prev.category) || defCat,
          positionType: pos,
          fareOverride: prev && prev.fareOverride != null ? prev.fareOverride : null,
          status: (prev && prev.status) || 'Available',
          lockReason: (prev && prev.lockReason) || null,
        });
      }
    }
  }
  return out;
}

function seatTileClasses(status, selected) {
  let cls = 'bg-emerald-50 border-emerald-300 text-emerald-900';
  if (status === 'Booked') cls = 'bg-slate-200 border-slate-400 text-slate-700';
  else if (status === 'Temporarily Locked' || status === 'Held') cls = 'bg-amber-100 border-amber-400 text-amber-900';
  else if (status === 'Reserved') cls = 'bg-blue-100 border-blue-400 text-[#071B3A]';
  else if (status === 'Unavailable' || status === 'Maintenance') cls = 'bg-rose-100 border-rose-400 text-rose-800';
  if (selected) cls += ' ring-2 ring-[#D6A638] ring-offset-1';
  return cls;
}

async function seatLayoutsTab() {
  await ensureAdminData({ companies: true, buses: true, layouts: true, busTypes: true }, { required: ['layouts'] });
  const layouts = cachedLayouts;
  if (!selectedLayoutDraft) {
    const found = (selectedLayoutId && layouts.find((l) => l.id === selectedLayoutId)) || layouts[0] || null;
    if (found) {
      selectedLayoutId = found.id;
      selectedLayoutDraft = JSON.parse(JSON.stringify(found));
    } else {
      selectedLayoutId = null;
      selectedLayoutDraft = {
        id: '',
        name: 'New Custom Coach Layout',
        companyId: cachedCompanies[0] ? cachedCompanies[0].id : '',
        busId: '',
        busType: 'Business Class',
        arrangement: '2x2',
        rowsCount: 8,
        colsCount: 4,
        aisleAfterCols: [2],
        driverPosition: 'left',
        doorPosition: 'left',
        hasUpperDeck: false,
        config: { frontLabel: "Driver's Cabin" },
        seats: [],
      };
      selectedLayoutDraft.seats = generateSeatsClient(selectedLayoutDraft);
    }
  }

  const d = selectedLayoutDraft;
  const availableDecks = d.hasUpperDeck ? ['lower', 'upper'] : ['main'];
  if (!availableDecks.includes(activeBuilderDeck)) activeBuilderDeck = availableDecks[0];

  const deckSeats = (d.seats || []).filter((s) => (s.deck || 'main') === activeBuilderDeck);
  const rows = Number(d.rowsCount) || 8;
  const cols = Number(d.colsCount) || 4;
  const aisles = Array.isArray(d.aisleAfterCols) ? d.aisleAfterCols.map(Number) : [2];

  const rowNums = Array.from({ length: rows }, (_, i) => i + 1);
  const colNums = Array.from({ length: cols }, (_, i) => i + 1);
  const canEditLayout = hasPerm('manage_seat_layouts');
  const canEditSeatStatus = hasPerm('manage_seat_availability');

  const driverSideBadge = `<span class="px-2.5 py-1 rounded bg-[#071B3A] text-[#D6A638] text-[11px] font-bold flex items-center gap-1.5"><i class="fa-solid fa-steering-wheel"></i>Driver (${esc(d.driverPosition || 'left')})</span>`;
  const doorSideBadge = `<span class="px-2.5 py-1 rounded bg-slate-100 text-[#071B3A] border border-slate-300 text-[11px] font-bold flex items-center gap-1.5"><i class="fa-solid fa-door-open"></i>Door (${esc(d.doorPosition || 'left')})</span>`;

  $('view').innerHTML = `
    <div class="grid xl:grid-cols-[360px_1fr] gap-5">
      <!-- Left: Visual Builder Controls -->
      <div class="card p-5 space-y-3.5 h-fit">
        <div class="flex items-center justify-between">
          <h2 class="font-extrabold text-sm text-[#071B3A]">Seat Layout Builder</h2>
          ${canEditLayout ? '<button id="lb-new" type="button" class="btn-ghost !text-xs !py-1 !px-2.5"><i class="fa-solid fa-plus"></i>New</button>' : ''}
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-600 mb-1">Active Template</label>
          <select id="lb-select" class="in">
            ${layouts.map((l) => `<option value="${esc(l.id)}" ${l.id === selectedLayoutId ? 'selected' : ''}>${esc(l.name)} (${esc(l.arrangement)} · ${(l.seats || []).length} seats)</option>`).join('')}
            ${!d.id ? '<option value="" selected>-- Unsaved New Layout --</option>' : ''}
          </select>
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-600 mb-1">Layout Name *</label>
          <input id="lb-name" class="in" value="${esc(d.name || '')}">
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Company</label>
            <select id="lb-company" class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${d.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Assign to Bus</label>
            <select id="lb-bus" class="in">
              <option value="">Template Only</option>
              ${cachedBuses.map((b) => `<option value="${esc(b.id)}" ${d.busId === b.id ? 'selected' : ''}>${esc(b.busName || b.id)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Arrangement Preset</label>
            <select id="lb-arr" class="in">
              <option value="2x1" ${d.arrangement === '2x1' ? 'selected' : ''}>2 x 1 (3 Cols)</option>
              <option value="2x2" ${d.arrangement === '2x2' ? 'selected' : ''}>2 x 2 (4 Cols)</option>
              <option value="1x1" ${d.arrangement === '1x1' ? 'selected' : ''}>1 x 1 (2 Cols)</option>
              <option value="Custom" ${d.arrangement === 'Custom' ? 'selected' : ''}>Custom Grid</option>
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Bus Type</label>
            <select id="lb-type" class="in">
              ${(cachedBusTypes.length ? cachedBusTypes : [{ name: 'Sleeper' }, { name: 'Business Class' }, { name: 'Standard' }]).map((bt) => `<option value="${esc(bt.name)}" ${d.busType === bt.name ? 'selected' : ''}>${esc(bt.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Rows (1-18)</label>
            <input id="lb-rows" type="number" min="1" max="18" class="in" value="${rows}">
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Columns (1-6)</label>
            <input id="lb-cols" type="number" min="1" max="6" class="in" value="${cols}">
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Driver Side</label>
            <select id="lb-driver" class="in">
              <option value="left" ${d.driverPosition !== 'right' ? 'selected' : ''}>Left</option>
              <option value="right" ${d.driverPosition === 'right' ? 'selected' : ''}>Right</option>
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Entry Door Side</label>
            <select id="lb-door" class="in">
              <option value="left" ${d.doorPosition !== 'right' ? 'selected' : ''}>Left</option>
              <option value="right" ${d.doorPosition === 'right' ? 'selected' : ''}>Right</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-600 mb-1">Aisle Placement (After Column)</label>
          <div class="flex flex-wrap gap-2">
            ${Array.from({ length: Math.max(1, cols - 1) }, (_, i) => i + 1).map((c) => `
              <label class="flex items-center gap-1 text-xs font-semibold bg-slate-50 px-2.5 py-1 rounded border border-slate-200 cursor-pointer">
                <input type="checkbox" name="lb-aisle" value="${c}" ${aisles.includes(c) ? 'checked' : ''}> Col ${c}
              </label>
            `).join('')}
          </div>
        </div>

        <label class="flex items-center gap-2 text-xs font-bold text-[#071B3A] cursor-pointer pt-1">
          <input id="lb-upper" type="checkbox" ${d.hasUpperDeck ? 'checked' : ''}>
          <span>Double-Deck / Sleeper Upper &amp; Lower Berths</span>
        </label>

        ${canEditLayout ? `
          <div class="grid grid-cols-2 gap-2 pt-2">
            <button id="lb-rebuild" type="button" class="btn-ghost text-xs"><i class="fa-solid fa-grid-2"></i>Rebuild Grid</button>
            <button id="lb-save" type="button" class="btn text-xs"><i class="fa-solid fa-floppy-disk"></i>Save Layout</button>
          </div>
          ${d.id ? '<button id="lb-delete" type="button" class="btn-danger w-full text-xs mt-1"><i class="fa-solid fa-trash"></i>Delete Layout</button>' : ''}
        ` : ''}
      </div>

      <!-- Right: Interactive Visual Bus Deck Canvas & Seat Inspector -->
      <div class="space-y-4">
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
            <div>
              <h3 class="font-extrabold text-base text-[#071B3A]">${esc(d.name || 'Seat Diagram')}</h3>
              <p class="text-xs text-slate-500">Click any seat below to configure category, fare override, or availability lock</p>
            </div>
            ${d.hasUpperDeck ? `
              <div class="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button type="button" data-deck="lower" class="px-3 py-1 rounded-md text-xs font-bold ${activeBuilderDeck === 'lower' ? 'bg-[#071B3A] text-[#D6A638]' : 'text-slate-600'}">Lower Deck</button>
                <button type="button" data-deck="upper" class="px-3 py-1 rounded-md text-xs font-bold ${activeBuilderDeck === 'upper' ? 'bg-[#071B3A] text-[#D6A638]' : 'text-slate-600'}">Upper Deck</button>
              </div>` : ''}
          </div>

          <!-- Legend -->
          <div class="flex flex-wrap gap-2 mb-4 text-[11px] font-bold">
            <span class="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-300 text-emerald-900">Available</span>
            <span class="px-2.5 py-1 rounded bg-slate-200 border border-slate-400 text-slate-700">Booked</span>
            <span class="px-2.5 py-1 rounded bg-amber-100 border border-amber-400 text-amber-900">Temporarily Locked</span>
            <span class="px-2.5 py-1 rounded bg-blue-100 border border-blue-400 text-[#071B3A]">Reserved</span>
            <span class="px-2.5 py-1 rounded bg-rose-100 border border-rose-400 text-rose-800">Unavailable / Maintenance</span>
          </div>

          <!-- Bus Shell -->
          <div class="max-w-xl mx-auto border-2 border-[#071B3A]/20 rounded-2xl p-4 bg-slate-50/70">
            <div class="flex items-center justify-between pb-3 mb-4 border-b-2 border-dashed border-slate-300">
              <div class="flex items-center gap-2">
                ${d.driverPosition !== 'right' ? driverSideBadge : doorSideBadge}
              </div>
              <span class="text-[11px] font-extrabold uppercase tracking-widest text-slate-400">Front of Bus</span>
              <div class="flex items-center gap-2">
                ${d.driverPosition === 'right' ? driverSideBadge : (d.doorPosition === 'right' ? doorSideBadge : '')}
              </div>
            </div>

            <div class="space-y-2.5">
              ${rowNums.map((r) => `
                <div class="flex items-center justify-center gap-2">
                  <span class="w-5 text-[10px] font-bold text-slate-400 text-right tabular-nums">${r}</span>
                  <div class="flex items-center gap-2">
                    ${colNums.map((c) => {
                      const seat = deckSeats.find((s) => Number(s.rowNo) === r && Number(s.colNo) === c);
                      const isSel = activeSeatSelection && seat && activeSeatSelection.seatNumber === seat.seatNumber && activeSeatSelection.deck === seat.deck;
                      const tile = seat
                        ? `<button type="button" data-seat-pick="${esc(seat.seatNumber)}" data-seat-deck="${esc(seat.deck || 'main')}" class="seat-tile ${seatTileClasses(seat.status, isSel)}">
                            <span>${esc(seat.seatNumber)}</span>
                            <span class="text-[9px] font-semibold opacity-80">${esc((seat.category || 'Std').slice(0, 7))}</span>
                            ${seat.fareOverride ? `<span class="text-[9px] font-extrabold text-[#123B70]">${Number(seat.fareOverride).toLocaleString()}</span>` : ''}
                          </button>`
                        : '<div class="w-[54px] h-[50px]"></div>';
                      const gap = aisles.includes(c) && c < cols ? '<div class="w-5 sm:w-8 flex items-center justify-center text-[10px] text-slate-300 font-bold">|</div>' : '';
                      return tile + gap;
                    }).join('')}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Inline Seat Inspector -->
        ${activeSeatSelection ? (() => {
          const s = (d.seats || []).find((x) => x.seatNumber === activeSeatSelection.seatNumber && (x.deck || 'main') === (activeSeatSelection.deck || 'main'));
          if (!s) return '';
          return `<div class="card p-5 border-[#D6A638]/50">
            <div class="flex items-center justify-between mb-3">
              <h4 class="font-extrabold text-sm text-[#071B3A]">Configure Seat <span class="text-[#123B70] font-mono">${esc(s.seatNumber)}</span> (${esc(s.deck || 'main')} deck)</h4>
              <button type="button" id="si-close" class="text-xs font-bold text-slate-500 hover:text-slate-800">Close</button>
            </div>
            <form id="form-seat-edit" class="grid sm:grid-cols-4 gap-3 items-end">
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Seat Category</label>
                <select id="si-cat" class="in">
                  ${SEAT_CATEGORIES.map((c) => `<option value="${esc(c)}" ${s.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Availability Status</label>
                <select id="si-status" class="in">
                  ${SEAT_STATUS_OPTIONS.map((st) => `<option value="${esc(st)}" ${s.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Custom Fare (PKR)</label>
                <input id="si-fare" type="number" class="in" value="${s.fareOverride != null ? s.fareOverride : ''}" placeholder="Use schedule fare">
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Lock / Block Note</label>
                <input id="si-reason" class="in" value="${esc(s.lockReason || '')}" placeholder="e.g. VIP Reserve">
              </div>
              <div class="sm:col-span-4 flex justify-end gap-2 pt-1">
                ${(canEditSeatStatus || canEditLayout) ? '<button type="submit" class="btn text-xs">Apply Seat Update</button>' : ''}
              </div>
            </form>
          </div>`;
        })() : ''}
      </div>
    </div>
  `;

  function syncDraftInputs() {
    d.name = $('lb-name').value;
    d.companyId = $('lb-company').value;
    d.busId = $('lb-bus').value || null;
    d.arrangement = $('lb-arr').value;
    d.busType = $('lb-type').value;
    d.rowsCount = Math.min(18, Math.max(1, Number($('lb-rows').value) || 8));
    d.colsCount = Math.min(6, Math.max(1, Number($('lb-cols').value) || 4));
    d.driverPosition = $('lb-driver').value;
    d.doorPosition = $('lb-door').value;
    d.hasUpperDeck = $('lb-upper').checked;
    d.aisleAfterCols = [...document.querySelectorAll('input[name="lb-aisle"]:checked')].map((el) => Number(el.value));
  }

  $('lb-select').addEventListener('change', (e) => {
    selectedLayoutId = e.target.value || null;
    selectedLayoutDraft = null;
    activeSeatSelection = null;
    seatLayoutsTab();
  });

  $('lb-new')?.addEventListener('click', () => {
    selectedLayoutId = null;
    activeSeatSelection = null;
    selectedLayoutDraft = {
      id: '',
      name: 'New Coach Seat Layout',
      companyId: cachedCompanies[0] ? cachedCompanies[0].id : '',
      busId: '',
      busType: 'Business Class',
      arrangement: '2x2',
      rowsCount: 8,
      colsCount: 4,
      aisleAfterCols: [2],
      driverPosition: 'left',
      doorPosition: 'left',
      hasUpperDeck: false,
      config: { frontLabel: "Driver's Cabin" },
      seats: [],
    };
    selectedLayoutDraft.seats = generateSeatsClient(selectedLayoutDraft);
    seatLayoutsTab();
  });

  $('lb-arr').addEventListener('change', (e) => {
    syncDraftInputs();
    if (e.target.value === '2x1') { d.colsCount = 3; d.aisleAfterCols = [2]; }
    else if (e.target.value === '2x2') { d.colsCount = 4; d.aisleAfterCols = [2]; }
    else if (e.target.value === '1x1') { d.colsCount = 2; d.aisleAfterCols = [1]; }
    d.seats = generateSeatsClient(d);
    seatLayoutsTab();
  });

  $('lb-rebuild')?.addEventListener('click', () => {
    syncDraftInputs();
    d.seats = generateSeatsClient(d);
    seatLayoutsTab();
    showToast('Seat grid regenerated — click Save Layout to persist');
  });

  async function saveLayoutRequest(confirmOverride = false) {
    syncDraftInputs();
    if (!d.seats || !d.seats.length) d.seats = generateSeatsClient(d);
    const payload = { ...d, confirmOverride };
    try {
      const res = d.id
        ? await call('PUT', `/admin/seat-layouts/${encodeURIComponent(d.id)}`, payload)
        : await call('POST', '/admin/seat-layouts', payload);
      selectedLayoutId = res.layout.id;
      selectedLayoutDraft = JSON.parse(JSON.stringify(res.layout));
      showToast('Seat layout saved & synced');
      seatLayoutsTab();
    } catch (err) {
      if (err.status === 409 && err.details && err.details.requiresConfirmation && !confirmOverride) {
        if (await confirmAction('Confirm Layout Override', `${err.message} Proceed anyway?`, 'Confirm Override', true)) {
          await saveLayoutRequest(true);
        }
        return;
      }
      showToast(err.message, true);
    }
  }

  $('lb-save')?.addEventListener('click', () => saveLayoutRequest(false));

  $('lb-delete')?.addEventListener('click', async () => {
    if (!d.id) return;
    if (!(await confirmAction('Delete Seat Layout', 'Delete this seat layout template? Layouts with active bookings cannot be deleted.', 'Delete Layout'))) return;
    try {
      await call('DELETE', `/admin/seat-layouts/${encodeURIComponent(d.id)}`);
      selectedLayoutId = null;
      selectedLayoutDraft = null;
      activeSeatSelection = null;
      showToast('Seat layout deleted');
      seatLayoutsTab();
    } catch (err) { showToast(err.message, true); }
  });

  $('view').querySelectorAll('[data-deck]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeBuilderDeck = btn.dataset.deck;
      seatLayoutsTab();
    });
  });

  $('view').querySelectorAll('[data-seat-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeSeatSelection = { seatNumber: btn.dataset.seatPick, deck: btn.dataset.seatDeck || 'main' };
      seatLayoutsTab();
    });
  });

  $('si-close')?.addEventListener('click', () => {
    activeSeatSelection = null;
    seatLayoutsTab();
  });

  $('form-seat-edit')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const target = (d.seats || []).find((x) => x.seatNumber === activeSeatSelection.seatNumber && (x.deck || 'main') === (activeSeatSelection.deck || 'main'));
    if (!target) return;
    const nextUpdates = {
      category: $('si-cat').value,
      status: $('si-status').value,
      fareOverride: $('si-fare').value !== '' ? Number($('si-fare').value) : null,
      lockReason: $('si-reason').value.trim() || null,
    };

    if (!d.id) {
      Object.assign(target, nextUpdates);
      showToast(`Updated ${target.seatNumber} in draft (click Save Layout to persist)`);
      seatLayoutsTab();
      return;
    }

    async function patchSeat(confirmOverride = false) {
      try {
        const res = await call(
          'PATCH',
          `/admin/seat-layouts/${encodeURIComponent(d.id)}/seats/${encodeURIComponent(target.id || target.seatNumber)}/status`,
          { ...nextUpdates, confirmOverride },
        );
        Object.assign(target, res.seat);
        showToast(`Seat ${target.seatNumber} saved`);
        seatLayoutsTab();
      } catch (err) {
        if (err.status === 409 && err.details && err.details.requiresConfirmation && !confirmOverride) {
          if (await confirmAction('Active Customer Booking Warning', err.message, 'Override Seat Status', true)) {
            await patchSeat(true);
          }
          return;
        }
        showToast(err.message, true);
      }
    }
    await patchSeat(false);
  });
}

// ---------- Routes & Ordered Stops ----------
async function routesTab() {
  await ensureAdminData({ companies: true, routes: true }, { required: ['routes'] });
  const routes = cachedRoutes;
  const canManage = hasPerm('manage_schedules');
  const compName = (cid) => (cachedCompanies.find((c) => c.id === cid) || {}).name || 'All Companies';

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Routes &amp; Stopovers</h2>
          <p class="text-xs text-slate-500">Define intercity corridors, intermediate stopovers, distance, and travel duration</p>
        </div>
        ${canManage ? '<button id="btn-add-route" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add Route</button>' : ''}
      </div>
      <div id="routes-table">
        ${table(
          ['Corridor', 'Company', 'Ordered Stops', 'Distance / Duration', 'Base Fare', 'Status', 'Actions'],
          routes.map((r) => `<tr>
            <td class="p-3 font-extrabold text-[#071B3A]">${esc(r.fromCity)} &rarr; ${esc(r.toCity)}<br><span class="text-[11px] font-normal text-slate-500 uppercase">${esc(r.mode || 'bus')}</span></td>
            <td class="p-3 font-semibold">${esc(compName(r.companyId))}</td>
            <td class="p-3"><div class="flex flex-wrap gap-1">${(r.stops || []).length ? r.stops.map((s) => `<span class="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">${s.stopOrder}. ${esc(s.cityName)}</span>`).join('') : esc(r.via || 'Direct')}</div></td>
            <td class="p-3">${r.distanceKm ? `${r.distanceKm} km` : '-'}<br><span class="text-slate-500">${esc(r.estimatedDuration || '-')}</span></td>
            <td class="p-3 font-bold text-emerald-700">${money(r.basePrice)}</td>
            <td class="p-3">${pill(r.status || 'Active')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              ${canManage ? `<button data-edit-route="${esc(r.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
              ${canManage ? `<button data-del-route="${esc(r.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : ''}
            </td>
          </tr>`),
          'No routes configured yet.',
        )}
      </div>
    </div>
  `;

  function openRouteModal(existing = null) {
    let stops = existing && Array.isArray(existing.stops) && existing.stops.length
      ? JSON.parse(JSON.stringify(existing.stops))
      : [
        { stopOrder: 1, cityName: 'Quetta', terminalName: 'Saryab Road Terminal', stopoverMinutes: 0, offsetMinutes: 0 },
        { stopOrder: 2, cityName: 'Khuzdar', terminalName: 'Highway Stop', stopoverMinutes: 20, offsetMinutes: 270 },
        { stopOrder: 3, cityName: 'Karachi', terminalName: 'Cantt Terminal', stopoverMinutes: 0, offsetMinutes: 660 },
      ];

    openModal(
      existing ? `Edit Route · ${existing.fromCity} -> ${existing.toCity}` : 'Create Route & Stopovers',
      `<form id="form-route" class="space-y-3">
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Company</label>
            <select id="rt-company" class="in">
              ${isSuper() ? '<option value="">Global / Shared</option>' : ''}
              ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${existing?.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Origin City *</label>
            <input id="rt-from" required class="in" value="${esc((existing && existing.fromCity) || '')}" placeholder="Quetta">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Destination City *</label>
            <input id="rt-to" required class="in" value="${esc((existing && existing.toCity) || '')}" placeholder="Karachi">
          </div>
        </div>
        <div class="grid sm:grid-cols-4 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Distance (km)</label>
            <input id="rt-dist" type="number" class="in" value="${(existing && existing.distanceKm) || ''}" placeholder="690">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Est. Duration</label>
            <input id="rt-dur" class="in" value="${esc((existing && existing.estimatedDuration) || '')}" placeholder="11h 00m">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Base Price (PKR)</label>
            <input id="rt-price" type="number" required class="in" value="${(existing && existing.basePrice) || 3500}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Status</label>
            <select id="rt-status" class="in">
              <option value="Active" ${(!existing || existing.status === 'Active') ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${existing?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-[#071B3A]">Ordered Stops</span>
            <button type="button" id="rt-add-stop" class="btn-ghost !text-[11px] !py-1 !px-2"><i class="fa-solid fa-plus"></i>Add Stop</button>
          </div>
          <div id="rt-stops-list" class="space-y-2"></div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="rt-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">Save Route</button>
        </div>
      </form>`,
      'max-w-2xl',
    );

    function renderStopsEditor() {
      $('rt-stops-list').innerHTML = stops.map((s, idx) => `
        <div class="grid grid-cols-12 gap-1.5 items-center">
          <span class="col-span-1 text-[11px] font-bold text-slate-500">#${idx + 1}</span>
          <input data-stop-field="cityName" data-idx="${idx}" class="in col-span-4 !py-1.5" placeholder="City" value="${esc(s.cityName)}">
          <input data-stop-field="terminalName" data-idx="${idx}" class="in col-span-4 !py-1.5" placeholder="Terminal / Stop" value="${esc(s.terminalName || '')}">
          <input data-stop-field="stopoverMinutes" data-idx="${idx}" type="number" class="in col-span-2 !py-1.5" placeholder="Min" title="Stopover mins" value="${Number(s.stopoverMinutes) || 0}">
          <button type="button" data-del-stop="${idx}" class="col-span-1 text-rose-600 hover:text-rose-800 text-xs font-bold"><i class="fa-solid fa-xmark"></i></button>
        </div>
      `).join('');
    }
    renderStopsEditor();

    $('rt-stops-list').addEventListener('input', (ev) => {
      const idx = Number(ev.target.dataset.idx);
      const f = ev.target.dataset.stopField;
      if (f && stops[idx]) stops[idx][f] = f.includes('Minutes') ? Number(ev.target.value) : ev.target.value;
    });

    $('rt-stops-list').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-del-stop]');
      if (btn && stops.length > 2) {
        stops.splice(Number(btn.dataset.delStop), 1);
        renderStopsEditor();
      }
    });

    $('rt-add-stop').addEventListener('click', () => {
      stops.splice(Math.max(1, stops.length - 1), 0, { stopOrder: stops.length, cityName: '', terminalName: '', stopoverMinutes: 15, offsetMinutes: 0 });
      renderStopsEditor();
    });

    $('rt-cancel').addEventListener('click', closeModal);
    $('form-route').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const cleanedStops = stops
        .filter((s) => String(s.cityName || '').trim())
        .map((s, idx) => ({ ...s, stopOrder: idx + 1 }));
      const payload = {
        companyId: $('rt-company').value || null,
        fromCity: $('rt-from').value,
        toCity: $('rt-to').value,
        distanceKm: $('rt-dist').value ? Number($('rt-dist').value) : null,
        estimatedDuration: $('rt-dur').value,
        basePrice: Number($('rt-price').value) || 3500,
        status: $('rt-status').value,
        stops: cleanedStops,
      };
      try {
        if (existing) {
          await call('PUT', `/admin/routes/${encodeURIComponent(existing.id)}`, payload);
          showToast('Route updated');
        } else {
          await call('POST', '/admin/routes', payload);
          showToast('Route created');
        }
        closeModal();
        routesTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-route')?.addEventListener('click', () => openRouteModal(null));
  $('routes-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-route]')?.dataset.editRoute;
    const delId = e.target.closest('[data-del-route]')?.dataset.delRoute;
    if (editId) {
      const r = routes.find((x) => x.id === editId);
      if (r) openRouteModal(r);
    } else if (delId) {
      if (!(await confirmAction('Delete Route', 'Remove this route and its stopover entries?', 'Delete Route'))) return;
      try {
        await call('DELETE', `/admin/routes/${encodeURIComponent(delId)}`);
        showToast('Route deleted');
        routesTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

// ---------- Schedules ----------
async function schedulesTab() {
  const [, schRes] = await Promise.all([
    ensureAdminData({ companies: true, buses: true, layouts: true, routes: true }),
    call('GET', '/admin/schedules'),
  ]);
  const { schedules } = schRes;
  const canManage = hasPerm('manage_schedules');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Bus Schedules &amp; Departures</h2>
          <p class="text-xs text-slate-500">Assign buses, routes, seat layouts, departure times, and category pricing with overlap protection</p>
        </div>
        ${canManage ? '<button id="btn-add-sch" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add Schedule</button>' : ''}
      </div>
      <div id="sch-table">
        ${table(
          ['ID', 'Company & Bus', 'Route', 'Departure / Arrival', 'Base & Category Fares', 'Status', 'Actions'],
          schedules.map((s) => `<tr>
            <td class="p-3 font-mono font-bold text-[#123B70]">${esc(s.schedule_id)}<br><span class="text-[10px] text-slate-400">${esc(s.scheduleDate || 'daily')}</span></td>
            <td class="p-3"><b>${esc(s.operator)}</b><br><span class="text-xs text-slate-500">${esc(s.bus_name)} (${esc(s.seat_layout)})</span></td>
            <td class="p-3 font-semibold">${esc(s.from_city)} &rarr; ${esc(s.to_city)}<br><span class="text-[11px] font-normal text-slate-500">Via ${esc(s.via || 'Direct')}</span></td>
            <td class="p-3 font-bold">${esc(s.departure_time)}<br><span class="text-[11px] font-normal text-slate-500">Arr: ${esc(s.arrival_time)}</span></td>
            <td class="p-3 font-bold text-emerald-700">${money(s.ticket_price)}<br><span class="text-[10px] font-normal text-slate-500">${Object.entries(s.categoryFares || {}).map(([k, v]) => `${k}: ${Number(v).toLocaleString()}`).join(' · ') || 'Standard'}</span></td>
            <td class="p-3">${pill(s.status || 'Active')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              ${canManage ? `<button data-edit-sch="${esc(s.schedule_id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
              ${canManage ? `<button data-del-sch="${esc(s.schedule_id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : ''}
            </td>
          </tr>`),
          'No schedules available.',
        )}
      </div>
    </div>
  `;

  function openScheduleForm(existing = null) {
    const cf = (existing && existing.categoryFares) || {};
    openModal(
      existing ? `Edit Schedule · ${existing.schedule_id}` : 'Add Bus Schedule',
      `<form id="form-sch" class="space-y-3">
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Transport Company *</label>
            <select id="sc-company" class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${existing?.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Assigned Bus *</label>
            <select id="sc-bus" class="in">
              <option value="">-- Select Bus --</option>
              ${cachedBuses.map((b) => `<option value="${esc(b.id)}" ${existing?.busId === b.id ? 'selected' : ''}>${esc(b.busName || b.id)} (${esc(b.operator)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Seat Layout</label>
            <select id="sc-layout-id" class="in">
              <option value="">Use Assigned Bus Layout</option>
              ${cachedLayouts.map((l) => `<option value="${esc(l.id)}" ${existing?.seatLayoutId === l.id ? 'selected' : ''}>${esc(l.name)} (${esc(l.arrangement)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Linked Route</label>
            <select id="sc-route-id" class="in">
              <option value="">Custom Cities</option>
              ${cachedRoutes.map((r) => `<option value="${esc(r.id)}" ${existing?.routeId === r.id ? 'selected' : ''}>${esc(r.fromCity)} -> ${esc(r.toCity)} (Via ${esc(r.via || 'Direct')})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">From City *</label>
            <input id="sc-from" required class="in" value="${esc((existing && existing.from_city) || 'Quetta')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">To City *</label>
            <input id="sc-to" required class="in" value="${esc((existing && existing.to_city) || 'Karachi')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Via</label>
            <input id="sc-via" class="in" value="${esc((existing && existing.via) || 'Khuzdar')}">
          </div>
        </div>
        <div class="grid sm:grid-cols-4 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Departure Time *</label>
            <input id="sc-dep" required class="in" value="${esc((existing && existing.departure_time) || '07:30 AM')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Arrival Time *</label>
            <input id="sc-arr" required class="in" value="${esc((existing && existing.arrival_time) || '06:30 PM')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Base Ticket Price *</label>
            <input id="sc-price" type="number" required class="in" value="${(existing && existing.ticket_price) || 4500}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Schedule Date</label>
            <input id="sc-date" class="in" value="${esc((existing && existing.scheduleDate) || 'daily')}" placeholder="daily or YYYY-MM-DD">
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">VIP / Executive Fare</label>
            <input id="sc-fare-vip" type="number" class="in" value="${cf.VIP || cf.Executive || ''}" placeholder="Optional">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Sleeper Lower / Upper Fare</label>
            <input id="sc-fare-slp" type="number" class="in" value="${cf['Sleeper Lower'] || ''}" placeholder="Optional">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Status</label>
            <select id="sc-status" class="in">
              <option value="Active" ${(!existing || existing.status === 'Active') ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${existing?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" id="sc-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">${existing ? 'Update Schedule' : 'Create Schedule'}</button>
        </div>
      </form>`,
      'max-w-2xl',
    );

    $('sc-route-id').addEventListener('change', (ev) => {
      const r = cachedRoutes.find((x) => x.id === ev.target.value);
      if (r) {
        $('sc-from').value = r.fromCity;
        $('sc-to').value = r.toCity;
        $('sc-via').value = r.via || 'Direct';
        if (r.basePrice) $('sc-price').value = r.basePrice;
      }
    });

    $('sc-cancel').addEventListener('click', closeModal);
    $('form-sch').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const companyId = $('sc-company').value;
      const comp = cachedCompanies.find((c) => c.id === companyId);
      const busId = $('sc-bus').value || null;
      const bus = cachedBuses.find((b) => b.id === busId);
      const catFares = {};
      if ($('sc-fare-vip').value) { catFares.VIP = Number($('sc-fare-vip').value); catFares.Executive = Number($('sc-fare-vip').value); }
      if ($('sc-fare-slp').value) { catFares['Sleeper Lower'] = Number($('sc-fare-slp').value); catFares['Sleeper Upper'] = Number($('sc-fare-slp').value); }

      const payload = {
        companyId,
        operator: comp ? comp.name : (bus ? bus.operator : ''),
        busId,
        seatLayoutId: $('sc-layout-id').value || (bus && bus.seatLayoutId) || null,
        routeId: $('sc-route-id').value || null,
        bus_name: bus ? bus.busName : `${comp ? comp.name : 'Coach'} Express`,
        category: (bus && bus.type) || 'Sleeper',
        from_city: $('sc-from').value,
        to_city: $('sc-to').value,
        via: $('sc-via').value,
        departure_time: $('sc-dep').value,
        arrival_time: $('sc-arr').value,
        ticket_price: Number($('sc-price').value) || 4500,
        categoryFares: catFares,
        scheduleDate: $('sc-date').value.trim() || 'daily',
        status: $('sc-status').value,
      };
      try {
        if (existing) {
          await call('PUT', `/admin/schedules/${encodeURIComponent(existing.schedule_id)}`, payload);
          showToast('Schedule updated');
        } else {
          await call('POST', '/admin/schedules', payload);
          showToast('Schedule created');
        }
        closeModal();
        schedulesTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-sch')?.addEventListener('click', () => openScheduleForm(null));
  $('sch-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-sch]')?.dataset.editSch;
    const delId = e.target.closest('[data-del-sch]')?.dataset.delSch;
    if (editId) {
      const s = schedules.find((x) => x.schedule_id === editId);
      if (s) openScheduleForm(s);
    } else if (delId) {
      if (!(await confirmAction('Delete Schedule', 'Delete this schedule? Schedules with bookings cannot be deleted.', 'Delete Schedule'))) return;
      try {
        await call('DELETE', `/admin/schedules/${encodeURIComponent(delId)}`);
        showToast('Schedule deleted');
        schedulesTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

// ---------- Payments Verification Ledger ----------
async function paymentsTab() {
  const q = new URLSearchParams();
  if (payFilters.companyId) q.set('companyId', payFilters.companyId);
  if (payFilters.status) q.set('status', payFilters.status);
  if (payFilters.method) q.set('method', payFilters.method);
  const [, payRes] = await Promise.all([
    ensureAdminData({ companies: true }),
    call('GET', `/admin/payments?${q.toString()}`),
  ]);
  const { payments } = payRes;
  const canVerify = hasPerm('verify_payments');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Payment Verification &amp; Receipts</h2>
          <p class="text-xs text-slate-500">Manual EasyPaisa &amp; Bank Alfalah verification ledger · never auto-verifies pending receipts</p>
        </div>
      </div>
      <div class="grid sm:grid-cols-3 gap-2.5 mb-4">
        <select id="pf-comp" class="in">
          <option value="">All Companies</option>
          ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${payFilters.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select id="pf-status" class="in">
          <option value="">All Payment Statuses</option>
          ${['Pending Verification', 'Pending', 'Under Review', 'Verified', 'Rejected', 'Refunded'].map((s) => `<option value="${esc(s)}" ${payFilters.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
        <select id="pf-method" class="in">
          <option value="">All Methods</option>
          <option value="EasyPaisa" ${payFilters.method === 'EasyPaisa' ? 'selected' : ''}>EasyPaisa</option>
          <option value="Bank" ${payFilters.method === 'Bank' ? 'selected' : ''}>Bank Alfalah</option>
        </select>
      </div>
      <div id="pay-table">
        ${table(
          ['Booking / Ticket', 'Customer', 'Company & Route', 'Method & Ref', 'Amount', 'Status', 'Verified By', 'Actions'],
          payments.map((p) => `<tr>
            <td class="p-3 font-mono font-bold text-[#123B70]">${esc(p.bookingId)}<br><span class="text-[10px] text-slate-400">${esc(p.ticketNumber || '')}</span></td>
            <td class="p-3"><b>${esc(p.customerName || '-')}</b><br><span class="text-slate-500 font-mono">${esc(p.customerPhone || '-')}</span></td>
            <td class="p-3">${esc(p.operatorName || '-')}<br><span class="text-[11px] text-slate-500">${esc(p.from || '')} &rarr; ${esc(p.to || '')} (${esc(p.travelDate || '')})</span></td>
            <td class="p-3 font-semibold">${esc(p.method)}<br><span class="font-mono text-[11px] text-[#123B70]">${esc(p.transactionRef || '-')}</span></td>
            <td class="p-3 font-extrabold text-[#071B3A]">${money(p.amount)}</td>
            <td class="p-3">${pill(p.status)}${p.note ? `<div class="text-[10px] text-slate-500 mt-1 max-w-[140px] truncate">${esc(p.note)}</div>` : ''}</td>
            <td class="p-3 text-[11px] text-slate-500">${esc(p.verifiedBy || '-')}<br>${p.verifiedAt ? esc(p.verifiedAt.slice(0, 10)) : ''}</td>
            <td class="p-3 whitespace-nowrap text-right">
              ${canVerify ? `
                <div class="inline-flex gap-1">
                  ${p.status !== 'Verified' ? `<button data-pay-act="Verified" data-pay-bid="${esc(p.bookingId)}" class="btn-approve">Verify</button>` : ''}
                  ${p.status !== 'Under Review' && p.status !== 'Verified' ? `<button data-pay-act="Under Review" data-pay-bid="${esc(p.bookingId)}" class="btn-ghost !text-[11px] !py-1 !px-2">Review</button>` : ''}
                  ${p.status !== 'Rejected' ? `<button data-pay-act="Rejected" data-pay-bid="${esc(p.bookingId)}" class="btn-reject">Reject</button>` : ''}
                  ${p.status === 'Verified' ? `<button data-pay-act="Refunded" data-pay-bid="${esc(p.bookingId)}" class="btn-danger !text-[11px] !py-1 !px-2">Refund</button>` : ''}
                </div>
              ` : '<span class="text-slate-400">View only</span>'}
            </td>
          </tr>`),
          'No payment records match your filters.',
        )}
      </div>
    </div>
  `;

  ['pf-comp', 'pf-status', 'pf-method'].forEach((id, idx) => {
    const key = ['companyId', 'status', 'method'][idx];
    $(id).addEventListener('change', (e) => { payFilters[key] = e.target.value; paymentsTab(); });
  });

  $('pay-table').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-pay-act]');
    if (!btn) return;
    const bookingId = btn.dataset.payBid;
    const nextStatus = btn.dataset.payAct;
    openModal(
      `Mark Payment ${nextStatus} · ${bookingId}`,
      `<form id="form-pay-verify" class="space-y-3">
        <p class="text-xs text-slate-600">Updating payment status for booking <b>${esc(bookingId)}</b> to <b>${esc(nextStatus)}</b>.</p>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Verification / Audit Note</label>
          <input id="pv-note" class="in" placeholder="Optional receipt confirmation or rejection reason">
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="pv-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">Confirm ${esc(nextStatus)}</button>
        </div>
      </form>`,
    );
    $('pv-cancel').addEventListener('click', closeModal);
    $('form-pay-verify').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await call('PATCH', `/admin/payments/${encodeURIComponent(bookingId)}/verify`, {
          paymentStatus: nextStatus,
          note: $('pv-note').value.trim() || null,
        });
        closeModal();
        showToast(`Payment for ${bookingId} marked ${nextStatus}`);
        paymentsTab();
      } catch (err) { showToast(err.message, true); }
    });
  });
}

// ---------- Reports & Export ----------
async function reportsTab() {
  const q = new URLSearchParams();
  if (reportFilters.companyId) q.set('companyId', reportFilters.companyId);
  if (reportFilters.dateFrom) q.set('dateFrom', reportFilters.dateFrom);
  if (reportFilters.dateTo) q.set('dateTo', reportFilters.dateTo);
  if (reportFilters.paymentStatus) q.set('paymentStatus', reportFilters.paymentStatus);
  const [, report] = await Promise.all([
    ensureAdminData({ companies: true }),
    call('GET', `/admin/reports?${q.toString()}`),
  ]);
  const summary = report.summary || {};

  $('view').innerHTML = `
    <div class="space-y-4">
      <div class="card p-5">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="font-extrabold text-base text-[#071B3A]">Revenue &amp; Fleet Reports</h2>
            <p class="text-xs text-slate-500">Filter by company, date range, and payment status with CSV export</p>
          </div>
          ${hasPerm('export_reports') ? '<button id="rp-export" class="btn-ghost text-xs font-bold"><i class="fa-solid fa-file-csv text-emerald-600"></i>Export Filtered CSV</button>' : ''}
        </div>
        <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
          <select id="rp-comp" class="in">
            <option value="">All Companies</option>
            ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${reportFilters.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <input id="rp-from" type="date" class="in" value="${esc(reportFilters.dateFrom)}" title="From travel date">
          <input id="rp-to" type="date" class="in" value="${esc(reportFilters.dateTo)}" title="To travel date">
          <select id="rp-pstat" class="in">
            <option value="">All Payment Statuses</option>
            ${['Pending Verification', 'Verified', 'Under Review', 'Rejected', 'Refunded'].map((s) => `<option value="${esc(s)}" ${reportFilters.paymentStatus === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
          </select>
        </div>

        <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-[11px] text-slate-500 font-bold block">Total Bookings</span><strong class="text-lg tabular-nums">${summary.totalBookings || 0}</strong></div>
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200"><span class="text-[11px] text-emerald-700 font-bold block">Confirmed</span><strong class="text-lg text-emerald-800 tabular-nums">${summary.confirmedBookings || 0}</strong></div>
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200"><span class="text-[11px] text-amber-800 font-bold block">Pending Verification</span><strong class="text-lg text-amber-900 tabular-nums">${summary.pendingVerification || 0}</strong></div>
          <div class="p-3 rounded-xl bg-[#071B3A] text-white"><span class="text-[11px] text-[#D6A638] font-bold block">Confirmed Revenue</span><strong class="text-lg tabular-nums">${money(summary.confirmedRevenue)}</strong></div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><span class="text-[11px] text-slate-500 font-bold block">Pending Revenue</span><strong class="text-lg tabular-nums">${money(summary.pendingRevenue)}</strong></div>
        </div>

        ${table(
          ['Company', 'Bookings', 'Confirmed', 'Confirmed Revenue'],
          (report.companies || []).map((c) => `<tr>
            <td class="p-3 font-extrabold text-[#071B3A]">${esc(c.companyName)}</td>
            <td class="p-3">${c.bookings}</td>
            <td class="p-3 text-emerald-700 font-bold">${c.confirmed}</td>
            <td class="p-3 font-extrabold">${money(c.revenue)}</td>
          </tr>`),
          'No company summaries available.',
        )}
      </div>
    </div>
  `;

  ['rp-comp', 'rp-from', 'rp-to', 'rp-pstat'].forEach((id, idx) => {
    const key = ['companyId', 'dateFrom', 'dateTo', 'paymentStatus'][idx];
    $(id).addEventListener('change', (e) => { reportFilters[key] = e.target.value; reportsTab(); });
  });
  $('rp-export')?.addEventListener('click', () => exportBookingCsv(report.rows || [], 'EasyTravel-Revenue-Report'));
}

// ---------- Sub-Admins, Staff & 20-Permission Matrix ----------
async function subAdminsTab() {
  const [, admRes] = await Promise.all([
    ensureAdminData({ companies: true }),
    call('GET', '/admin/subadmins'),
  ]);
  const { admins } = admRes;

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Sub-Admins &amp; Company Staff</h2>
          <p class="text-xs text-slate-500">${isSuper() ? 'Assign sub-admins and staff across multiple transport companies and configure their permissions' : 'Manage staff accounts strictly scoped to your assigned company'}</p>
        </div>
        <button id="btn-add-subadmin" class="btn text-xs"><i class="fa-solid fa-user-plus"></i>Add Account</button>
      </div>
      <div id="subadmin-table">
        ${table(
          ['Name', 'Email', 'Role', 'Assigned Companies', 'Terminal', 'Status', 'Actions'],
          admins.map((a) => {
            const targetSuper = String(a.role || '').toLowerCase() === 'super_admin';
            const comps = (a.companyNames && a.companyNames.length) ? a.companyNames.join(', ') : (a.company || 'All');
            return `<tr>
              <td class="p-3 font-bold text-[#071B3A]">${esc(a.name)}</td>
              <td class="p-3 font-mono text-slate-600">${esc(a.email)}</td>
              <td class="p-3">${roleBadge(a.role)}</td>
              <td class="p-3 font-semibold">${esc(comps)}</td>
              <td class="p-3">${esc(a.terminal || 'All')}</td>
              <td class="p-3">${pill(a.status || 'Active')}</td>
              <td class="p-3 whitespace-nowrap text-right">
                ${!targetSuper ? `<button data-edit-admin="${esc(a.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
                ${!targetSuper ? `<button data-del-admin="${esc(a.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : '<span class="text-slate-400 text-[11px] font-bold">Protected</span>'}
              </td>
            </tr>`;
          }),
          'No sub-admin or staff accounts found.',
        )}
      </div>
    </div>
  `;

  function openSubAdminModal(existing = null) {
    const selectedIds = new Set((existing && existing.companyIds) || []);
    const roleOptions = isSuper()
      ? [['sub_admin', 'Sub-Admin (Company Manager)'], ['staff', 'Company Staff']]
      : [['staff', 'Company Staff']];

    openModal(
      existing ? `Edit Account · ${existing.name}` : 'Create Sub-Admin / Staff Account',
      `<form id="form-subadmin" class="space-y-3">
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Full Name *</label>
            <input id="sa-name" required class="in" value="${esc((existing && existing.name) || '')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Email (Login) *</label>
            <input id="sa-email" type="email" required class="in" value="${esc((existing && existing.email) || '')}">
          </div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">${existing ? 'New Password (optional)' : 'Password *'}</label>
            <input id="sa-password" type="password" ${existing ? '' : 'required'} class="in" placeholder="Min 6 chars">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Role *</label>
            <select id="sa-role" class="in" ${existing && !isSuper() ? 'disabled' : ''}>
              ${roleOptions.map(([val, lbl]) => `<option value="${val}" ${existing?.role === val ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Status</label>
            <select id="sa-status" class="in">
              <option value="Active" ${(!existing || existing.status === 'Active') ? 'selected' : ''}>Active</option>
              <option value="Suspended" ${existing?.status === 'Suspended' ? 'selected' : ''}>Suspended</option>
            </select>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Terminal</label>
            <input id="sa-terminal" class="in" value="${esc((existing && existing.terminal) || 'All')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Phone</label>
            <input id="sa-phone" class="in" value="${esc((existing && existing.phone) || '')}" placeholder="0300-1234567">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1.5">Assigned Transport Companies *</label>
          <div class="grid sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 max-h-40 overflow-y-auto">
            ${cachedCompanies.map((c) => `
              <label class="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" name="sa-cids" value="${esc(c.id)}" ${(selectedIds.has(c.id) || (!existing && !isSuper())) ? 'checked' : ''}>
                <span>${esc(c.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" id="sa-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">${existing ? 'Save Account' : 'Create Account'}</button>
        </div>
      </form>`,
      'max-w-xl',
    );

    $('sa-cancel').addEventListener('click', closeModal);
    $('form-subadmin').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const companyIds = [...document.querySelectorAll('input[name="sa-cids"]:checked')].map((el) => el.value);
      const payload = {
        name: $('sa-name').value,
        email: $('sa-email').value,
        role: $('sa-role').value,
        status: $('sa-status').value,
        terminal: $('sa-terminal').value,
        phone: $('sa-phone').value,
        companyIds,
      };
      if ($('sa-password').value) payload.password = $('sa-password').value;
      try {
        if (existing) {
          await call('PUT', `/admin/subadmins/${encodeURIComponent(existing.id)}`, payload);
          showToast('Account updated');
        } else {
          await call('POST', '/admin/subadmins', payload);
          showToast('Account created');
        }
        closeModal();
        subAdminsTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-subadmin').addEventListener('click', () => openSubAdminModal(null));
  $('subadmin-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-admin]')?.dataset.editAdmin;
    const delId = e.target.closest('[data-del-admin]')?.dataset.delAdmin;
    if (editId) {
      const target = admins.find((a) => a.id === editId);
      if (target) openSubAdminModal(target);
    } else if (delId) {
      if (!(await confirmAction('Remove Account', 'Archive this sub-admin/staff account and revoke access immediately?', 'Remove Account'))) return;
      try {
        await call('DELETE', `/admin/subadmins/${encodeURIComponent(delId)}`);
        showToast('Account removed');
        subAdminsTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

let selectedPermAdminId = null;
async function permissionsTab() {
  const [, admRes, catRes] = await Promise.all([
    ensureAdminData({ companies: true }),
    call('GET', '/admin/subadmins'),
    call('GET', '/admin/permissions'),
  ]);
  const nonSuper = (admRes.admins || []).filter((a) => String(a.role || '').toLowerCase() !== 'super_admin');
  const catalog = catRes.permissions || [];
  if (!selectedPermAdminId || !nonSuper.some((a) => a.id === selectedPermAdminId)) {
    selectedPermAdminId = nonSuper[0] ? nonSuper[0].id : null;
  }
  const target = nonSuper.find((a) => a.id === selectedPermAdminId) || null;

  const grouped = new Map();
  catalog.forEach((p) => {
    if (!grouped.has(p.group)) grouped.set(p.group, []);
    grouped.get(p.group).push(p);
  });

  $('view').innerHTML = `
    <div class="grid lg:grid-cols-[280px_1fr] gap-5">
      <div class="card p-4 space-y-2 h-fit">
        <h3 class="font-extrabold text-sm text-[#071B3A] mb-2">Select Sub-Admin / Staff</h3>
        ${nonSuper.length ? nonSuper.map((a) => `
          <button type="button" data-pick-perm-admin="${esc(a.id)}" class="w-full p-2.5 rounded-xl text-left border transition ${
            a.id === selectedPermAdminId ? 'bg-[#071B3A] text-white border-[#071B3A]' : 'bg-slate-50 text-[#071B3A] border-slate-200 hover:bg-slate-100'
          }">
            <div class="text-xs font-extrabold truncate">${esc(a.name)}</div>
            <div class="text-[11px] opacity-75 truncate">${esc(a.email)}</div>
          </button>
        `).join('') : '<p class="text-xs text-slate-500">No sub-admins created yet.</p>'}
      </div>

      <div class="card p-5">
        ${target ? `
          <div class="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
            <div>
              <h2 class="font-extrabold text-base text-[#071B3A]">Access Matrix · ${esc(target.name)}</h2>
              <p class="text-xs text-slate-500">Control assigned companies and 20 module-level RBAC permissions</p>
            </div>
            <button id="btn-save-perm-matrix" class="btn text-xs"><i class="fa-solid fa-floppy-disk"></i>Save Companies &amp; Permissions</button>
          </div>

          <div class="mb-5">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">Assigned Transport Companies</h4>
            <div class="flex flex-wrap gap-2">
              ${cachedCompanies.map((c) => `
                <label class="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold cursor-pointer">
                  <input type="checkbox" name="pm-comp" value="${esc(c.id)}" ${(target.companyIds || []).includes(c.id) ? 'checked' : ''}>
                  <span>${esc(c.name)}</span>
                </label>
              `).join('')}
            </div>
          </div>

          <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            ${[...grouped].map(([group, items]) => `
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div class="text-xs font-extrabold text-[#071B3A] border-b border-slate-200 pb-1.5">${esc(group)}</div>
                ${items.map((p) => `
                  <label class="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" name="pm-key" value="${esc(p.key)}" class="mt-0.5" ${(target.permissions && target.permissions[p.key]) ? 'checked' : ''}>
                    <span>${esc(p.label)}</span>
                  </label>
                `).join('')}
              </div>
            `).join('')}
          </div>
        ` : '<p class="text-sm text-slate-500 py-8 text-center">Create a Sub-Admin first to configure their access matrix.</p>'}
      </div>
    </div>
  `;

  $('view').querySelectorAll('[data-pick-perm-admin]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedPermAdminId = b.dataset.pickPermAdmin;
      permissionsTab();
    });
  });

  $('btn-save-perm-matrix')?.addEventListener('click', async () => {
    if (!target) return;
    const companyIds = [...document.querySelectorAll('input[name="pm-comp"]:checked')].map((el) => el.value);
    const permMap = {};
    catalog.forEach((p) => { permMap[p.key] = false; });
    document.querySelectorAll('input[name="pm-key"]:checked').forEach((el) => { permMap[el.value] = true; });
    try {
      await call('PUT', `/admin/subadmins/${encodeURIComponent(target.id)}/companies`, { companyIds });
      await call('PUT', `/admin/subadmins/${encodeURIComponent(target.id)}/permissions`, { permissions: permMap });
      showToast(`Permissions & companies updated for ${target.name}`);
      permissionsTab();
    } catch (err) { showToast(err.message, true); }
  });
}

// ---------- Terminals ----------
async function terminalsTab() {
  await ensureAdminData({ companies: true, terminals: true }, { required: ['terminals'] });
  const terminals = cachedTerminals;
  const canEdit = hasPerm('manage_companies') || hasPerm('manage_schedules');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Bus Terminals &amp; Stops</h2>
          <p class="text-xs text-slate-500">Manage departure gates and station locations</p>
        </div>
        ${canEdit ? '<button id="btn-add-term" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add Terminal</button>' : ''}
      </div>
      <div id="term-table">
        ${table(
          ['Terminal Name', 'City', 'Company', 'Address', 'Phone', 'Actions'],
          terminals.map((t) => `<tr>
            <td class="p-3 font-extrabold text-[#071B3A]">${esc(t.name)}</td>
            <td class="p-3 font-bold text-[#123B70]">${esc(t.city)}</td>
            <td class="p-3 font-semibold">${esc(t.company)}</td>
            <td class="p-3 text-slate-500">${esc(t.address || '-')}</td>
            <td class="p-3 font-mono">${esc(t.phone || '-')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              ${canEdit ? `<button data-edit-term="${esc(t.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square"></i>Edit</button>` : ''}
              ${canEdit ? `<button data-del-term="${esc(t.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : ''}
            </td>
          </tr>`),
          'No terminals added yet.',
        )}
      </div>
    </div>
  `;

  function openTermModal(existing = null) {
    openModal(
      existing ? `Edit Terminal · ${existing.name}` : 'Add Bus Terminal',
      `<form id="form-term" class="space-y-3">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Company *</label>
          <select id="tm-comp" class="in">
            ${cachedCompanies.map((c) => `<option value="${esc(c.id)}" ${(existing && (existing.companyId === c.id || existing.company === c.name)) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-slate-600 mb-1">City *</label><input id="tm-city" required class="in" value="${esc((existing && existing.city) || 'Quetta')}"></div>
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Terminal Name *</label><input id="tm-name" required class="in" value="${esc((existing && existing.name) || '')}"></div>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Address</label><input id="tm-addr" class="in" value="${esc((existing && existing.address) || '')}"></div>
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Phone</label><input id="tm-phone" class="in" value="${esc((existing && existing.phone) || '')}"></div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="tm-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">Save Terminal</button>
        </div>
      </form>`,
    );
    $('tm-cancel').addEventListener('click', closeModal);
    $('form-term').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const cid = $('tm-comp').value;
      const comp = cachedCompanies.find((c) => c.id === cid);
      const payload = {
        companyId: cid,
        company: comp ? comp.name : '',
        city: $('tm-city').value,
        name: $('tm-name').value,
        address: $('tm-addr').value,
        phone: $('tm-phone').value,
      };
      try {
        if (existing) await call('PUT', `/admin/terminals/${encodeURIComponent(existing.id)}`, payload);
        else await call('POST', '/admin/terminals', payload);
        closeModal();
        showToast('Terminal saved');
        terminalsTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-term')?.addEventListener('click', () => openTermModal(null));
  $('term-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-term]')?.dataset.editTerm;
    const delId = e.target.closest('[data-del-term]')?.dataset.delTerm;
    if (editId) {
      const t = terminals.find((x) => x.id === editId);
      if (t) openTermModal(t);
    } else if (delId) {
      if (!(await confirmAction('Delete Terminal', 'Remove this terminal location?', 'Delete Terminal'))) return;
      try {
        await call('DELETE', `/admin/terminals/${encodeURIComponent(delId)}`);
        showToast('Terminal removed');
        terminalsTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

// ---------- Audit Logs ----------
async function securityLogsTab() {
  const { logs } = await call('GET', '/admin/audit-logs?limit=250');
  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">Security &amp; Audit Logs</h2>
          <p class="text-xs text-slate-500">Company-scoped log of bookings, seat overrides, payment verification, OTPs, and admin actions</p>
        </div>
        <button id="refresh-audit" class="btn-ghost text-xs"><i class="fa-solid fa-rotate-right"></i>Refresh</button>
      </div>
      ${table(
        ['Time (PKT)', 'Event', 'Actor', 'Entity / Booking', 'IP', 'Details'],
        logs.map((l) => {
          const dt = l.createdAt ? new Date(l.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }) : '-';
          const detStr = l.details ? Object.entries(l.details).map(([k, v]) => `${k}: ${v}`).join(' · ') : '-';
          return `<tr>
            <td class="p-3 text-[11px] whitespace-nowrap">${esc(dt)}</td>
            <td class="p-3 font-extrabold text-[#123B70]">${esc(l.eventType)}</td>
            <td class="p-3">${esc(l.actorType || 'system')}: <span class="font-mono">${esc(l.actorId || '-')}</span></td>
            <td class="p-3 font-mono font-bold">${esc(l.bookingId || (l.entityId ? `${l.entityType}:${l.entityId}` : '-'))}</td>
            <td class="p-3 font-mono text-slate-500">${esc(l.ipAddress || '-')}</td>
            <td class="p-3 text-slate-600 max-w-xs truncate">${esc(detStr)}</td>
          </tr>`;
        }),
        'No audit logs recorded yet.',
      )}
    </div>
  `;
  $('refresh-audit').addEventListener('click', () => securityLogsTab());
}

// ---------- 2D Cars ----------
async function carsTab() {
  const { cars } = await call('GET', '/admin/cars');
  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-[#071B3A]">2D Car Fleet</h2>
          <p class="text-xs text-slate-500">Manage intercity private sedans, wagons, and availability</p>
        </div>
        <button id="btn-add-car" class="btn text-xs"><i class="fa-solid fa-plus"></i>Add 2D Car</button>
      </div>
      <div id="cars-table">
        ${table(
          ['Model', 'Category', 'Seats', 'Base Rate', 'Features', 'Available', 'Actions'],
          cars.map((c) => `<tr>
            <td class="p-3 font-extrabold text-[#071B3A]">${esc(c.model)}</td>
            <td class="p-3">${esc(c.type)}</td>
            <td class="p-3 font-bold">${c.seats}</td>
            <td class="p-3 font-bold text-emerald-700">${money(c.daily_rate)}</td>
            <td class="p-3 text-slate-500">${esc((c.features || []).slice(0, 3).join(', '))}</td>
            <td class="p-3">${pill(c.available !== false ? 'Active' : 'Unavailable')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-edit-car="${esc(c.car_id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1">Edit</button>
              <button data-del-car="${esc(c.car_id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>
            </td>
          </tr>`),
          'No cars added.',
        )}
      </div>
    </div>
  `;

  function openCarModal(existing = null) {
    openModal(
      existing ? `Edit Car · ${existing.model}` : 'Add 2D Car',
      `<form id="form-car" class="space-y-3">
        <div><label class="block text-xs font-bold text-slate-600 mb-1">Model *</label><input id="cr-model" required class="in" value="${esc((existing && existing.model) || '')}"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Category *</label><input id="cr-type" required class="in" value="${esc((existing && existing.type) || 'Sedan (AC)')}"></div>
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Base Rate (PKR) *</label><input id="cr-rate" type="number" required class="in" value="${(existing && existing.daily_rate) || 7500}"></div>
        </div>
        <div><label class="block text-xs font-bold text-slate-600 mb-1">Features (comma separated)</label><input id="cr-feats" class="in" value="${esc(existing ? (existing.features || []).join(', ') : 'Chilled AC, Experienced Chauffeur')}"></div>
        <label class="flex items-center gap-2 text-xs font-bold"><input id="cr-avail" type="checkbox" ${(!existing || existing.available !== false) ? 'checked' : ''}> Available for customer booking</label>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="cr-cancel" class="btn-ghost">Cancel</button>
          <button type="submit" class="btn">Save Car</button>
        </div>
      </form>`,
    );
    $('cr-cancel').addEventListener('click', closeModal);
    $('form-car').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const payload = {
        model: $('cr-model').value,
        type: $('cr-type').value,
        seats: 4,
        daily_rate: Number($('cr-rate').value) || 7500,
        features: $('cr-feats').value,
        available: $('cr-avail').checked,
      };
      try {
        if (existing) await call('PUT', `/admin/cars/${encodeURIComponent(existing.car_id)}`, payload);
        else await call('POST', '/admin/cars', payload);
        closeModal();
        showToast('Car saved');
        carsTab();
      } catch (err) { showToast(err.message, true); }
    });
  }

  $('btn-add-car').addEventListener('click', () => openCarModal(null));
  $('cars-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-car]')?.dataset.editCar;
    const delId = e.target.closest('[data-del-car]')?.dataset.delCar;
    if (editId) {
      const c = cars.find((x) => x.car_id === editId);
      if (c) openCarModal(c);
    } else if (delId) {
      if (!(await confirmAction('Delete Car', 'Remove this vehicle from the 2D car fleet?', 'Delete Car'))) return;
      try {
        await call('DELETE', `/admin/cars/${encodeURIComponent(delId)}`);
        showToast('Car deleted');
        carsTab();
      } catch (err) { showToast(err.message, true); }
    }
  });
}

// ---------- Messages ----------
async function messagesTab() {
  const { messages } = await call('GET', '/admin/messages');
  $('view').innerHTML = `
    <div class="card p-5">
      <div class="mb-4">
        <h2 class="font-extrabold text-base text-[#071B3A]">Customer Support Inbox</h2>
        <p class="text-xs text-slate-500">Contact form submissions from the website</p>
      </div>
      ${table(
        ['When', 'From', 'Email', 'Message'],
        messages.map((m) => `<tr>
          <td class="p-3 whitespace-nowrap text-slate-500">${esc(m.createdAt.slice(0, 16).replace('T', ' '))}</td>
          <td class="p-3 font-bold">${esc(m.name)}</td>
          <td class="p-3 font-mono">${esc(m.email)}</td>
          <td class="p-3 max-w-md">${esc(m.message)}</td>
        </tr>`),
        'No messages yet.',
      )}
    </div>
  `;
}

// ---------- Global Settings & Custom Bus Types (Super Admin) ----------
async function settingsTab() {
  const [setRes, btRes] = await Promise.all([
    call('GET', '/admin/settings'),
    call('GET', '/admin/bus-types'),
  ]);
  const st = setRes.settings || {};
  const types = btRes.busTypes || [];

  $('view').innerHTML = `
    <div class="grid lg:grid-cols-2 gap-5">
      <div class="card p-5">
        <h2 class="font-extrabold text-base text-[#071B3A] mb-1">Platform Payment &amp; Policy Settings</h2>
        <p class="text-xs text-slate-500 mb-4">Configure manual payment verification accounts and booking rules</p>
        <form id="form-settings" class="space-y-3">
          <div class="grid sm:grid-cols-2 gap-3">
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Platform Name</label><input id="st-name" class="in" value="${esc(st.platformName || 'EasyTravel Pakistan')}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Support Phone</label><input id="st-phone" class="in" value="${esc(st.supportPhone || '')}"></div>
          </div>
          <div class="grid sm:grid-cols-2 gap-3">
            <div><label class="block text-xs font-bold text-slate-600 mb-1">EasyPaisa Account Title</label><input id="st-ep-title" class="in" value="${esc(st.easypaisaTitle || 'Ease Traveling')}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">EasyPaisa Number</label><input id="st-ep-num" class="in" value="${esc(st.easypaisaNumber || '03363739610')}"></div>
          </div>
          <div class="grid sm:grid-cols-3 gap-3">
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Bank Name</label><input id="st-bk-name" class="in" value="${esc(st.bankName || 'Bank Alfalah')}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Account Title</label><input id="st-bk-title" class="in" value="${esc(st.bankTitle || '')}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Account Number</label><input id="st-bk-num" class="in" value="${esc(st.bankAccountNumber || '00601004849348')}"></div>
          </div>
          <div class="grid sm:grid-cols-3 gap-3">
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Seat Lock TTL (mins)</label><input id="st-lock" type="number" class="in" value="${Number(st.seatLockTtlMinutes) || 10}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Max Seats / Booking</label><input id="st-max" type="number" class="in" value="${Number(st.maxSeatsPerBooking) || 6}"></div>
            <div><label class="block text-xs font-bold text-slate-600 mb-1">Cancellation Fee %</label><input id="st-fee" type="number" class="in" value="${Number(st.cancellationFeePercent) || 10}"></div>
          </div>
          <div class="flex justify-end pt-2"><button type="submit" class="btn text-xs">Save Settings</button></div>
        </form>
      </div>

      <div class="card p-5">
        <div class="flex items-center justify-between mb-3">
          <div>
            <h2 class="font-extrabold text-base text-[#071B3A]">Bus Types Registry</h2>
            <p class="text-xs text-slate-500">Built-in and custom coach categories</p>
          </div>
          <button id="btn-add-bt" type="button" class="btn-ghost text-xs"><i class="fa-solid fa-plus"></i>New Bus Type</button>
        </div>
        <div id="bt-table">
          ${table(
            ['Type Name', 'Default Grid', 'System', 'Actions'],
            types.map((bt) => `<tr>
              <td class="p-2.5 font-extrabold">${esc(bt.name)}<div class="text-[11px] font-normal text-slate-500">${esc(bt.description || '')}</div></td>
              <td class="p-2.5 font-mono">${esc(bt.defaultLayoutType)} (${bt.defaultRows}x${bt.defaultCols})</td>
              <td class="p-2.5">${bt.isSystem ? '<span class="text-[11px] font-bold text-slate-500">Built-in</span>' : '<span class="text-[11px] font-bold text-emerald-700">Custom</span>'}</td>
              <td class="p-2.5 text-right">${!bt.isSystem ? `<button data-del-bt="${esc(bt.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash"></i></button>` : '-'}</td>
            </tr>`),
            'No bus types configured.',
          )}
        </div>
      </div>
    </div>
  `;

  $('form-settings').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await call('PUT', '/admin/settings', {
        platformName: $('st-name').value,
        supportPhone: $('st-phone').value,
        easypaisaTitle: $('st-ep-title').value,
        easypaisaNumber: $('st-ep-num').value,
        bankName: $('st-bk-name').value,
        bankTitle: $('st-bk-title').value,
        bankAccountNumber: $('st-bk-num').value,
        seatLockTtlMinutes: Number($('st-lock').value) || 10,
        maxSeatsPerBooking: Number($('st-max').value) || 6,
        cancellationFeePercent: Number($('st-fee').value) || 10,
      });
      showToast('Platform settings saved');
    } catch (err) { showToast(err.message, true); }
  });

  $('btn-add-bt').addEventListener('click', () => {
    openModal(
      'Add Custom Bus Type',
      `<form id="form-bt" class="space-y-3">
        <div><label class="block text-xs font-bold text-slate-600 mb-1">Bus Type Name *</label><input id="bt-name" required class="in" placeholder="e.g. Gold Sleeper"></div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Layout</label><select id="bt-lay" class="in"><option value="2x1">2x1</option><option value="2x2">2x2</option><option value="1x1">1x1</option></select></div>
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Rows</label><input id="bt-rows" type="number" class="in" value="8"></div>
          <div><label class="block text-xs font-bold text-slate-600 mb-1">Cols</label><input id="bt-cols" type="number" class="in" value="3"></div>
        </div>
        <div><label class="block text-xs font-bold text-slate-600 mb-1">Description</label><input id="bt-desc" class="in" placeholder="Coach category notes"></div>
        <div class="flex justify-end gap-2 pt-2"><button type="button" id="bt-cancel" class="btn-ghost">Cancel</button><button type="submit" class="btn">Create Type</button></div>
      </form>`,
    );
    $('bt-cancel').addEventListener('click', closeModal);
    $('form-bt').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await call('POST', '/admin/bus-types', {
          name: $('bt-name').value,
          defaultLayoutType: $('bt-lay').value,
          defaultRows: Number($('bt-rows').value) || 8,
          defaultCols: Number($('bt-cols').value) || 3,
          description: $('bt-desc').value,
        });
        closeModal();
        showToast('Custom bus type added');
        settingsTab();
      } catch (err) { showToast(err.message, true); }
    });
  });

  $('bt-table').addEventListener('click', async (e) => {
    const delId = e.target.closest('[data-del-bt]')?.dataset.delBt;
    if (!delId) return;
    try {
      await call('DELETE', `/admin/bus-types/${encodeURIComponent(delId)}`);
      showToast('Custom bus type removed');
      settingsTab();
    } catch (err) { showToast(err.message, true); }
  });
}

// ---------- Router / Bootstrap ----------
const views = {
  Dashboard: dashboard,
  Companies: companiesTab,
  Buses: busesTab,
  'Seat Layouts': seatLayoutsTab,
  Routes: routesTab,
  Schedules: schedulesTab,
  Terminals: terminalsTab,
  Bookings: bookingsTab,
  Users: usersTab,
  Manifest: manifestTab,
  Payments: paymentsTab,
  Reports: reportsTab,
  'Sub-Admins': subAdminsTab,
  Permissions: permissionsTab,
  'Security Logs': securityLogsTab,
  Cars: carsTab,
  Messages: messagesTab,
  Settings: settingsTab,
};

async function load() {
  const activeTabObj = TABS.find((t) => t.id === tab);
  if (!activeTabObj || !canSeeTab(activeTabObj)) {
    const firstAllowed = TABS.find(canSeeTab);
    tab = firstAllowed ? firstAllowed.id : 'Dashboard';
  }
  paintTabs();
  const titleObj = TABS.find((t) => t.id === tab);
  if ($('page-title')) $('page-title').textContent = titleObj ? titleObj.label : tab;
  $('view').innerHTML = `<div class="space-y-4" aria-hidden="true">
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      ${'<div class="card p-4 space-y-2"><div class="skel h-3 w-20"></div><div class="skel h-6 w-28"></div></div>'.repeat(5)}
    </div>
    <div class="card p-5 space-y-3">
      <div class="skel h-4 w-48"></div>
      <div class="skel h-10 w-full"></div>
      <div class="skel h-10 w-full"></div>
      <div class="skel h-10 w-full"></div>
    </div>
  </div>`;
  try {
    await views[tab]();
  } catch (e) {
    $('view').innerHTML = `<div class="card p-8 text-center space-y-3">
      <div class="text-sm font-bold text-rose-600">${esc(e.message || 'Unable to load module right now.')}</div>
      <button type="button" id="btn-retry-tab" class="btn-ghost text-xs"><i class="fa-solid fa-rotate-right"></i>Retry Module</button>
    </div>`;
    $('btn-retry-tab')?.addEventListener('click', () => load());
  }
}

async function start() {
  try {
    const me = await call('GET', '/admin/me');
    currentAdmin = me.admin;
    setStoredAdmin(currentAdmin);
    $('login').classList.add('hidden');
    $('panel').classList.remove('hidden');
    updateHeader();
    load();
  } catch (err) {
    if (err && err.status === 401) {
      signOut();
      return;
    }
    const cached = getStoredAdmin();
    if (cached) {
      currentAdmin = cached;
      $('login').classList.add('hidden');
      $('panel').classList.remove('hidden');
      updateHeader();
      paintTabs();
      $('view').innerHTML = `<div class="card p-8 text-center space-y-3">
        <div class="text-sm font-bold text-rose-600">${esc((err && err.message) || 'Temporary server error while verifying session. Your session was preserved.')}</div>
        <button type="button" id="btn-retry-session" class="btn-ghost text-xs"><i class="fa-solid fa-rotate-right"></i>Retry Connection</button>
      </div>`;
      $('btn-retry-session')?.addEventListener('click', () => start());
    } else {
      $('panel').classList.add('hidden');
      $('login').classList.remove('hidden');
    }
  }
}

currentAdmin = getStoredAdmin();
start();
