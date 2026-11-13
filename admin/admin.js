// Admin & Terminal Manager Panel
// EasyTravel - Full Authority & RBAC System

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `PKR ${Number(n || 0).toLocaleString()}`;
const TOKEN = 'et.admin.token';
const ADMIN_ME = 'et.admin.me';

const TABS = [
  ['Dashboard', 'fa-chart-line'],
  ['Bookings', 'fa-ticket'],
  ['Manifest', 'fa-clipboard-list'],
  ['Security Logs', 'fa-shield-halved'],
  ['Sub-Admins', 'fa-users-gear'],
  ['Companies', 'fa-building'],
  ['Terminals', 'fa-location-dot'],
  ['Buses', 'fa-bus'],
  ['Schedules', 'fa-calendar-days'],
  ['Cars', 'fa-car'],
  ['Messages', 'fa-envelope'],
];

let tab = 'Dashboard';
let currentAdmin = null;
let bookings = [];
const filters = { q: '', status: '', type: '', from: '', to: '' };
let manifestDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

// Cached dropdown data
let cachedCompanies = [];
let cachedTerminals = [];

const getToken = () => { try { return sessionStorage.getItem(TOKEN); } catch { return null; } };
const setToken = (t) => { try { t ? sessionStorage.setItem(TOKEN, t) : sessionStorage.removeItem(TOKEN); } catch { /* ignore */ } };
const getStoredAdmin = () => { try { return JSON.parse(sessionStorage.getItem(ADMIN_ME) || 'null'); } catch { return null; } };
const setStoredAdmin = (a) => { try { a ? sessionStorage.setItem(ADMIN_ME, JSON.stringify(a)) : sessionStorage.removeItem(ADMIN_ME); } catch { /* ignore */ } };

function showToast(msg, isError = false) {
  const toast = $('toast');
  toast.innerHTML = `<i class="fa-solid ${isError ? 'fa-circle-exclamation text-rose-400' : 'fa-circle-check text-emerald-400'}"></i> <span>${esc(msg)}</span>`;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3500);
}

const API_BASE = (function() {
  const p = window.location.pathname;
  if (p.includes('/easytravel/public/')) return '/easytravel/public/api';
  if (p.includes('/easytravel/')) return '/easytravel/api';
  return '/api';
})();

async function call(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const res = await fetch(`${API_BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/admin/login') {
    signOut();
    throw new Error('Please sign in again');
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function signOut() {
  setToken(null);
  setStoredAdmin(null);
  currentAdmin = null;
  $('panel').classList.add('hidden');
  $('login').classList.remove('hidden');
}

// Modal handling
function openModal(title, html) {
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
       </div>`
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

// Authentication
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  err.classList.add('hidden');
  try {
    const res = await call('POST', '/admin/login', {
      email: $('email').value,
      password: $('password').value,
    });
    setToken(res.token);
    currentAdmin = res.admin;
    setStoredAdmin(currentAdmin);
    $('password').value = '';
    start();
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  }
});

$('logout').addEventListener('click', signOut);

function paintTabs() {
  $('tabs').innerHTML = TABS.map(([t, icon]) => {
    const active = t === tab;
    return `<button data-tab="${t}" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
      active ? 'bg-[#071B3A] text-[#D6A638] border border-[#D6A638] shadow-md' : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-[#071B3A] border border-slate-200'
    }"><i class="fa-solid ${icon}"></i><span>${t}</span></button>`;
  }).join('');
}

$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) {
    tab = b.dataset.tab;
    load();
  }
});

// Common UI Elements
const pill = (s) => {
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (s === 'Confirmed' || s === 'Completed' || s === 'Active') {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (s === 'Pending' || s === 'Payment Pending' || s === 'Pending Verification') {
    cls = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (s === 'Rejected' || s === 'Cancelled' || s === 'Unavailable' || s === 'Suspended') {
    cls = 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return `<span class="font-bold px-2 py-0.5 rounded border text-[11px] whitespace-nowrap ${cls}">${esc(s)}</span>`;
};

const roleBadge = (r) => {
  const isSuper = r === 'super_admin';
  return `<span class="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
    isSuper ? 'bg-[#071B3A] text-[#D6A638] border border-[#D6A638]/40' : 'bg-blue-50 text-[#123B70] border border-blue-200'
  }">${isSuper ? 'Super Admin' : 'Terminal Manager'}</span>`;
};

const mapLink = (p) => (p ? `<a class="text-blue-600 underline font-semibold hover:text-blue-800" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}">Open map</a>` : '-');

const table = (heads, rows, empty = 'Nothing to show yet.') => `
  <div class="overflow-x-auto rounded-xl border border-slate-200 shadow-sm bg-white">
    <table class="w-full text-xs text-left">
      <thead>
        <tr class="bg-slate-50 text-slate-500 uppercase border-b border-slate-200 font-bold">
          ${heads.map((h) => `<th class="p-3">${h}</th>`).join('')}
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 font-medium">
        ${rows.length ? rows.join('') : `<tr><td class="p-6 text-center text-slate-500" colspan="${heads.length}">${empty}</td></tr>`}
      </tbody>
    </table>
  </div>
`;

// ---------- User Identity & Role Banner ----------
function updateHeader() {
  if (!currentAdmin) return;
  const isSuper = currentAdmin.role === 'super_admin';
  $('user-badge').classList.remove('hidden');
  $('badge-name').textContent = currentAdmin.name;
  $('badge-scope').textContent = isSuper
    ? 'Super Admin · Full Authority'
    : `${currentAdmin.company || 'Company'} · ${currentAdmin.terminal || 'Terminal'}`;

  const banner = $('role-banner');
  banner.classList.remove('hidden');
  $('role-banner-text').innerHTML = isSuper
    ? `<b>Super Admin Access:</b> You have full authority to manage all bus companies, terminals, schedules, cars, and create sub-admin accounts for terminals.`
    : `<b>Terminal Management Access:</b> Logged in as <b>${esc(currentAdmin.company)}</b> Terminal Manager (<b>${esc(currentAdmin.terminal)}</b>). You can manage fleet, schedules, and passengers for your terminal.`;
  $('role-badge-tag').textContent = isSuper ? 'Full System Authority' : 'Scoped Manager';
}

// ---------- Pre-cache companies & terminals for select boxes ----------
async function syncCaches() {
  try {
    const [compRes, termRes] = await Promise.all([
      call('GET', '/admin/companies'),
      call('GET', '/admin/terminals'),
    ]);
    cachedCompanies = compRes.companies || [];
    cachedTerminals = termRes.terminals || [];
  } catch (e) {
    // ignore
  }
}

// ---------- Dashboard ----------
function chart(daily) {
  const max = Math.max(1, ...daily.map((d) => d.bookings));
  return `<div class="flex items-end gap-2 h-44 pt-4">${daily.map((d) => `<div class="flex-1 flex flex-col items-center justify-end h-full" title="${esc(d.date)}: ${d.bookings} bookings, ${money(d.revenue)}">
      <span class="text-[10px] font-bold text-slate-600 mb-1">${d.bookings}</span>
      <div class="bar w-full" style="height:${Math.max(6, (d.bookings / max) * 100)}%"></div>
      <span class="text-[10px] text-slate-400 mt-1 font-semibold">${esc(d.date.slice(5))}</span></div>`).join('')}</div>`;
}

async function dashboard() {
  const [{ stats }, list] = await Promise.all([call('GET', '/admin/stats'), call('GET', '/admin/bookings')]);
  bookings = list.bookings;
  const pendingCount = bookings.filter((b) => b.status === 'Pending Verification' || b.status === 'Payment Pending' || b.status === 'Pending').length;
  const cards = [
    ['Verified Revenue', money(stats.totalRevenue), 'fa-coins', 'text-[#D6A638]', 'bg-amber-50'],
    ['Total Bookings', stats.totalBookings, 'fa-ticket', 'text-[#123B70]', 'bg-blue-50'],
    ['Pending Verification', pendingCount, 'fa-clock', 'text-amber-600', 'bg-amber-50'],
    ['Booked Today', stats.bookingsToday, 'fa-calendar-day', 'text-emerald-600', 'bg-emerald-50'],
    ['Cancellations', stats.cancelledBookings, 'fa-ban', 'text-rose-500', 'bg-rose-50'],
    ['Active Fleet', stats.fleetSize, 'fa-bus', 'text-[#071B3A]', 'bg-slate-100'],
  ];
  const week = (stats.daily || []).reduce((s, d) => s + d.revenue, 0);

  $('view').innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
      ${cards.map(([t, v, i, c, bg]) => `
        <div class="card p-3.5 flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-slate-500">${t}</span>
            <div class="w-7 h-7 rounded-lg ${bg} flex items-center justify-center"><i class="fa-solid ${i} ${c} text-xs"></i></div>
          </div>
          <div class="text-xl font-black text-[#071B3A] mt-2">${v}</div>
        </div>`).join('')}
    </div>
    <div class="grid lg:grid-cols-[1fr_1.6fr] gap-4">
      <div class="card p-5">
        <div class="flex justify-between items-start mb-3">
          <div><h2 class="font-extrabold text-sm text-[#071B3A]">Weekly Booking Activity</h2><p class="text-xs text-slate-500">Bookings made per day</p></div>
          <div class="text-right"><span class="text-[11px] text-slate-500 block">7-day Total</span><b class="text-[#071B3A]">${money(week)}</b></div>
        </div>
        ${chart(stats.daily || [])}
      </div>
      <div class="card p-5">
        <div class="flex justify-between items-center mb-3">
          <h2 class="font-extrabold text-sm text-[#071B3A]">Recent Passenger Bookings</h2>
          <button data-tab="Bookings" class="text-xs font-bold text-[#123B70] hover:underline">View all</button>
        </div>
        ${table(BOOKING_HEADS, bookings.slice(0, 6).map((b) => bookingRow(b, false)), 'No bookings yet.')}
      </div>
    </div>`;
}

// ---------- Bookings ----------
function bookingRow(b, actions) {
  const lead = b.passengers && b.passengers[0] ? b.passengers[0] : { name: '-', cnic: '-', phone: '-' };
  const canApprove = b.status === 'Pending Verification' || b.status === 'Payment Pending' || b.status === 'Pending' || b.status === 'Rejected';
  const canReject = b.status === 'Pending Verification' || b.status === 'Payment Pending' || b.status === 'Pending';
  const canCancel = b.status === 'Confirmed';

  return `<tr class="align-top hover:bg-slate-50/60 transition">
    <td class="p-3 font-extrabold text-[#123B70] whitespace-nowrap">${esc(b.id)}<br><span class="text-[10px] font-semibold text-slate-400 uppercase">${b.type === 'bus' ? 'Bus' : '2D Car'}</span></td>
    <td class="p-3"><b>${esc(lead.name)}</b><br><span class="text-slate-500">CNIC ${esc(lead.cnic)}</span><br><span class="text-slate-500">${esc(lead.phone)}</span></td>
    <td class="p-3 whitespace-nowrap font-semibold">${esc(b.from)} → ${esc(b.to)}<br><span class="text-xs font-normal text-slate-500">${esc(b.operatorName)}</span></td>
    <td class="p-3 whitespace-nowrap">${esc(b.date)}${b.time ? `<br><span class="text-slate-500">${esc(b.time)}</span>` : ''}</td>
    <td class="p-3 font-mono font-bold">${esc((b.seats || []).join(', '))}</td>
    <td class="p-3">${esc(b.currentCity || '-')}<br>${mapLink(b.pickup)}</td>
    <td class="p-3 whitespace-nowrap font-bold text-[#071B3A]">${money(b.amount ? b.amount.total : 0)}<br><span class="font-normal text-[11px] text-slate-500 capitalize">${esc(b.paymentMethod || '')}</span>${b.transactionId ? `<br><span class="font-mono text-[10px] text-[#123B70] bg-blue-50 px-1.5 py-0.5 rounded inline-block mt-0.5">Ref: ${esc(b.transactionId)}</span>` : ''}</td>
    <td class="p-3">${pill(b.status)}</td>
    ${actions ? `<td class="p-3 whitespace-nowrap text-right">
      <div class="inline-flex flex-wrap gap-1 justify-end">
        ${canApprove ? `<button type="button" data-approve="${esc(b.id)}" class="btn-approve" title="Verify payment & Approve booking"><i class="fa-solid fa-check mr-1"></i>Approve</button>` : ''}
        ${canReject ? `<button type="button" data-reject="${esc(b.id)}" class="btn-reject" title="Reject booking"><i class="fa-solid fa-xmark mr-1"></i>Reject</button>` : ''}
        ${canCancel ? `<button type="button" data-cancel="${esc(b.id)}" class="btn-danger !text-[11px] !py-1 !px-2.5">Cancel</button>` : ''}
        <button type="button" data-inspect="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2" title="Inspect passenger info & manage registered phone"><i class="fa-solid fa-user-shield mr-1"></i>Inspect / Phone</button>
        <button type="button" data-delete="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 text-rose-600 border-rose-200 hover:bg-rose-50" title="Delete booking"><i class="fa-solid fa-trash"></i></button>
      </div>
    </td>` : ''}
  </tr>`;
}

const BOOKING_HEADS = ['ID', 'Passenger', 'Route / Operator', 'Travel Date', 'Seats', 'Location / Pickup', 'Payment & Total', 'Status'];

function filtered() {
  const q = filters.q.trim().toLowerCase();
  return bookings.filter((b) => {
    const passengers = b.passengers || [];
    const text = [b.id, b.currentCity, b.operatorName, b.transactionId, ...passengers.flatMap((p) => [p.name, p.phone, p.cnic])].join(' ').toLowerCase();
    return (!q || text.includes(q))
      && (!filters.status || b.status === filters.status)
      && (!filters.type || b.type === filters.type)
      && (!filters.from || b.date >= filters.from)
      && (!filters.to || b.date <= filters.to);
  });
}

function paintBookingRows() {
  const list = filtered();
  $('b-count').textContent = `Showing ${list.length} of ${bookings.length} bookings`;
  $('b-table').innerHTML = table([...BOOKING_HEADS, 'Actions'], list.map((b) => bookingRow(b, true)), 'No bookings match these filters.');
}

async function bookingsTab() {
  bookings = (await call('GET', '/admin/bookings')).bookings;
  $('view').innerHTML = `<div class="card p-5">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="font-extrabold text-base text-[#071B3A]">Booking &amp; Payment Verification</h2>
        <p class="text-xs text-slate-500">Verify EasyPaisa &amp; Bank Alfalah references, approve or reject bookings, and manage seats</p>
      </div>
      <button id="export" type="button" class="btn-ghost text-xs font-bold"><i class="fa-solid fa-file-csv mr-1.5 text-emerald-600"></i>Export CSV</button>
    </div>
    <div class="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 mb-4 no-print">
      <input id="f-q" class="in lg:col-span-2" placeholder="Search passenger, CNIC, phone, ID, reference..." value="${esc(filters.q)}">
      <select id="f-status" class="in">
        <option value="">All statuses</option>
        <option value="Pending Verification" ${filters.status === 'Pending Verification' ? 'selected' : ''}>Pending Verification</option>
        <option value="Confirmed" ${filters.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
        <option value="Rejected" ${filters.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
        <option value="Cancelled" ${filters.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
        <option value="Pending" ${filters.status === 'Pending' ? 'selected' : ''}>Pending</option>
        <option value="Payment Pending" ${filters.status === 'Payment Pending' ? 'selected' : ''}>Payment Pending</option>
        <option value="Completed" ${filters.status === 'Completed' ? 'selected' : ''}>Completed</option>
      </select>
      <select id="f-type" class="in">
        <option value="">All Services (Bus + Car)</option>
        <option value="bus" ${filters.type === 'bus' ? 'selected' : ''}>Bus Service</option>
        <option value="car" ${filters.type === 'car' ? 'selected' : ''}>2D Car Service</option>
      </select>
      <input id="f-from" type="date" class="in" value="${filters.from}" title="Date from">
    </div>
    <div class="flex items-center justify-between mb-3 no-print">
      <span id="b-count" class="text-xs font-semibold text-slate-500"></span>
    </div>
    <div id="b-table"></div>
  </div>`;

  for (const [id, key] of [['f-q', 'q'], ['f-status', 'status'], ['f-type', 'type'], ['f-from', 'from']]) {
    $(id).addEventListener('input', (e) => { filters[key] = e.target.value; paintBookingRows(); });
  }
  $('export').addEventListener('click', exportCsv);
  paintBookingRows();
}

function exportCsv() {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Booking ID', 'Type', 'Status', 'Passenger Name', 'CNIC', 'Phone', 'City', 'From', 'To', 'Travel Date', 'Time', 'Operator', 'Seats', 'Payment', 'Transaction Ref', 'Total (PKR)', 'Booked At'];
  const rows = filtered().map((b) => {
    const p = (b.passengers && b.passengers[0]) || {};
    return [b.id, b.type, b.status, p.name, p.cnic, p.phone, b.currentCity, b.from, b.to, b.date, b.time || '', b.operatorName, (b.seats || []).join(' '), b.paymentMethod || '', b.transactionId || '', b.amount ? b.amount.total : 0, b.createdAt];
  });
  const csv = `\ufeff${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `EasyTravel-Bookings-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Global booking management action handler (Approve, Reject, Cancel, Inspect/Phone, Delete)
$('view').addEventListener('click', async (e) => {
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
    } catch (ex) {
      showToast(ex.message, true);
    }
    return;
  }

  if (rejectBtn) {
    const id = rejectBtn.dataset.reject;
    const ok = await confirmAction('Reject Booking', `Reject booking ${id}? Reserved seats will be released.`, 'Reject Booking', true);
    if (!ok) return;
    try {
      await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/status`, { status: 'Rejected' });
      showToast(`Booking ${id} marked Rejected`);
      await load();
    } catch (ex) {
      showToast(ex.message, true);
    }
    return;
  }

  if (cancelBtn) {
    const id = cancelBtn.dataset.cancel;
    const ok = await confirmAction('Cancel Booking', `Cancel booking ${id}? Seats will be released back to inventory.`, 'Cancel Booking', true);
    if (!ok) return;
    try {
      await call('PATCH', `/admin/bookings/${encodeURIComponent(id)}/cancel`);
      showToast(`Booking ${id} was cancelled successfully`);
      await load();
    } catch (ex) {
      showToast(ex.message, true);
    }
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
          <div><span class="text-slate-500 block">Payment Verified</span><strong class="${isVerified ? 'text-emerald-700' : 'text-amber-700'}">${isVerified ? 'Yes (Ticket Download Unlocked)' : 'No (Download Locked)'}</strong></div>
          <div><span class="text-slate-500 block">Payment Method</span><strong>${esc(b.paymentMethod || '-')}</strong></div>
          <div><span class="text-slate-500 block">Transaction Ref</span><strong class="font-mono">${esc(b.transactionId || '-')}</strong></div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1.5">
            <h4 class="font-extrabold text-slate-800">Passenger Details</h4>
            <button type="button" id="btn-verify-pax-audit" class="btn-ghost !text-[11px] !py-1 !px-2.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50">
              <i class="fa-solid fa-shield-check mr-1"></i>Verify Passenger Info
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
            'No passenger records.'
          )}
        </div>

        <form id="form-admin-phone" class="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
          <h4 class="font-extrabold text-slate-800">Update Registered Mobile Number</h4>
          <p class="text-[11px] text-slate-500">Changing the registered mobile number invalidates all previous OTP challenges and logs an audit entry.</p>
          <div class="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-bold text-slate-600 mb-1" for="adm-upd-phone">New Mobile Number *</label>
              <input id="adm-upd-phone" required class="in" value="${esc(leadPhone)}" placeholder="0300-1234567">
            </div>
            <div>
              <label class="block text-[11px] font-bold text-slate-600 mb-1" for="adm-upd-reason">Verification / Audit Reason *</label>
              <input id="adm-upd-reason" required class="in" placeholder="Passenger ID verified at terminal counter">
            </div>
          </div>
          <div class="flex justify-end pt-1">
            <button type="submit" class="btn text-xs">Update Phone &amp; Log Audit</button>
          </div>
        </form>
      </div>`
    );

    $('btn-verify-pax-audit').addEventListener('click', async () => {
      try {
        await call('POST', `/admin/bookings/${encodeURIComponent(id)}/verify-passenger`, { note: 'Passenger CNIC & contact verified by admin' });
        showToast(`Passenger info verification logged for ${id}`);
      } catch (err) {
        showToast(err.message, true);
      }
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
      } catch (err) {
        showToast(err.message, true);
      }
    });
    return;
  }

  if (deleteBtn) {
    const id = deleteBtn.dataset.delete;
    const ok = await confirmAction('Delete Booking', `Permanently delete booking ${id}? This action cannot be undone.`, 'Delete Permanently', true);
    if (!ok) return;
    try {
      await call('DELETE', `/admin/bookings/${encodeURIComponent(id)}`);
      showToast(`Booking ${id} deleted`);
      await load();
    } catch (ex) {
      showToast(ex.message, true);
    }
  }
});

// ---------- Manifest ----------
function manifestHtml() {
  const day = bookings.filter((b) => b.date === manifestDate && b.status === 'Confirmed');
  const groups = new Map();
  day.forEach((b) => {
    const key = `${b.type === 'bus' ? 'Bus' : '2D Car'} · ${b.operatorName} · ${b.from} → ${b.to}${b.time ? ` · ${b.time}` : ''}`;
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
      ${table(['Seat', 'Passenger Name', 'CNIC', 'Phone Number', 'Current City', 'Pickup Point', 'Booking ID'],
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
        <h2 class="font-extrabold text-base text-slate-800">Trip &amp; Passenger Manifest</h2>
        <p class="text-xs text-slate-500">Printable counter list for drivers and terminal departure gates</p>
      </div>
      <div class="flex items-end gap-2.5">
        <div>
          <label class="block text-[11px] font-bold text-slate-600 mb-1" for="m-date">Travel Date</label>
          <input id="m-date" type="date" class="in" value="${manifestDate}">
        </div>
        <button id="m-print" class="btn text-xs"><i class="fa-solid fa-print mr-1.5"></i>Print Manifest</button>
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

// ---------- Sub-Admins / Terminal Managers Management ----------
async function subAdminsTab() {
  await syncCaches();
  const { admins } = await call('GET', '/admin/subadmins');

  const companyOptions = ['All', ...cachedCompanies.map((c) => c.name)];
  const terminalOptions = ['All', ...cachedTerminals.map((t) => `${t.name}, ${t.city}`)];

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">Terminal Managers &amp; Sub-Admin Accounts</h2>
          <p class="text-xs text-slate-500">Grant terminal staff granular access to manage buses, schedules, and manifests for their company</p>
        </div>
        <button id="btn-add-subadmin" class="btn text-xs"><i class="fa-solid fa-user-plus mr-1.5"></i>Add New Sub-Admin</button>
      </div>
      <div id="subadmin-table">
        ${table(
          ['Name', 'Email (Login ID)', 'Role', 'Assigned Company', 'Assigned Terminal', 'Phone', 'Created', 'Actions'],
          admins.map((a) => {
            const isSuper = a.role === 'super_admin';
            return `<tr>
              <td class="p-3 font-bold text-slate-800">${esc(a.name)}</td>
              <td class="p-3 font-mono text-slate-600">${esc(a.email)}</td>
              <td class="p-3">${roleBadge(a.role)}</td>
              <td class="p-3 font-semibold">${esc(a.company || 'All')}</td>
              <td class="p-3">${esc(a.terminal || 'All')}</td>
              <td class="p-3 font-mono">${esc(a.phone || '-')}</td>
              <td class="p-3 text-slate-400 text-[11px]">${esc(a.createdAt ? a.createdAt.slice(0, 10) : '-')}</td>
              <td class="p-3 whitespace-nowrap text-right">
                <button data-edit-admin="${esc(a.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
                ${!isSuper ? `<button data-del-admin="${esc(a.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>` : '<span class="text-slate-400 text-[11px] font-bold">Protected</span>'}
              </td>
            </tr>`;
          }),
          'No sub-admins found.'
        )}
      </div>
    </div>
  `;

  // Add Sub-Admin Form Modal
  $('btn-add-subadmin').addEventListener('click', () => {
    openModal(
      'Create Sub-Admin / Terminal Manager',
      `<form id="form-subadmin" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Staff Member Name *</label>
          <input id="sa-name" required class="in" placeholder="e.g. Bilal Khan (Quetta Terminal)">
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Email (Username for login) *</label>
          <input id="sa-email" type="email" required class="in" placeholder="terminal.manager@easetraveling.pk">
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Password *</label>
          <input id="sa-password" type="password" required class="in" placeholder="Secure Password">
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Role *</label>
            <select id="sa-role" class="in">
              <option value="sub_admin">Terminal Manager</option>
              <option value="company_manager">Company Manager</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Phone Number</label>
            <input id="sa-phone" class="in" placeholder="0300-1234567">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Assigned Company *</label>
          <select id="sa-company" class="in">
            ${companyOptions.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Assigned Terminal *</label>
          <select id="sa-terminal" class="in">
            ${terminalOptions.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
          </select>
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Create Account</button>
        </div>
      </form>`
    );

    $('form-subadmin').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/subadmins', {
          name: $('sa-name').value,
          email: $('sa-email').value,
          password: $('sa-password').value,
          role: $('sa-role').value,
          phone: $('sa-phone').value,
          company: $('sa-company').value,
          terminal: $('sa-terminal').value,
        });
        closeModal();
        showToast('Sub-admin account created successfully!');
        subAdminsTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Edit / Delete sub-admin events
  $('subadmin-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-admin]')?.dataset.editAdmin;
    const delId = e.target.closest('[data-del-admin]')?.dataset.delAdmin;

    if (delId) {
      if (!(await confirmAction('Delete Sub-Admin', 'Are you sure you want to delete this sub-admin account? They will lose access immediately.', 'Delete Account'))) return;
      try {
        await call('DELETE', `/admin/subadmins/${encodeURIComponent(delId)}`);
        showToast('Sub-admin deleted');
        subAdminsTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const target = admins.find((a) => a.id === editId);
      if (!target) return;

      openModal(
        `Edit Sub-Admin: ${target.name}`,
        `<form id="form-edit-subadmin" class="space-y-3.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Name</label>
            <input id="ed-name" required class="in" value="${esc(target.name)}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Email</label>
            <input id="ed-email" type="email" required class="in" value="${esc(target.email)}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">New Password (leave blank to keep current)</label>
            <input id="ed-password" type="password" class="in" placeholder="Optional new password">
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Role</label>
              <select id="ed-role" class="in">
                <option value="sub_admin" ${target.role === 'sub_admin' ? 'selected' : ''}>Terminal Manager</option>
                <option value="company_manager" ${target.role === 'company_manager' ? 'selected' : ''}>Company Manager</option>
                <option value="super_admin" ${target.role === 'super_admin' ? 'selected' : ''}>Super Admin</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Phone</label>
              <input id="ed-phone" class="in" value="${esc(target.phone || '')}">
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Company</label>
            <select id="ed-company" class="in">
              ${companyOptions.map((c) => `<option value="${esc(c)}" ${target.company === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Terminal</label>
            <select id="ed-terminal" class="in">
              ${terminalOptions.map((t) => `<option value="${esc(t)}" ${target.terminal === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-subadmin').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          const body = {
            name: $('ed-name').value,
            email: $('ed-email').value,
            role: $('ed-role').value,
            phone: $('ed-phone').value,
            company: $('ed-company').value,
            terminal: $('ed-terminal').value,
          };
          if ($('ed-password').value) body.password = $('ed-password').value;
          await call('PUT', `/admin/subadmins/${encodeURIComponent(editId)}`, body);
          closeModal();
          showToast('Sub-admin account updated');
          subAdminsTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- Companies (Operators) Management ----------
async function companiesTab() {
  const { companies } = await call('GET', '/admin/companies');
  cachedCompanies = companies;

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">Bus &amp; Car Rental Companies</h2>
          <p class="text-xs text-slate-500">Register new transport operators, bus services, and 2D car rental fleets</p>
        </div>
        <button id="btn-add-company" class="btn text-xs"><i class="fa-solid fa-plus mr-1.5"></i>Add Company / Operator</button>
      </div>
      <div id="company-table">
        ${table(
          ['Company Name', 'Service Type', 'Headquarters', 'Helpline / Contact', 'Email', 'Status', 'Actions'],
          companies.map((c) => `<tr>
            <td class="p-3 font-extrabold text-slate-800">${esc(c.name)}</td>
            <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700">${esc(c.type)}</span></td>
            <td class="p-3 font-semibold">${esc(c.cityHeadquarters || c.city || 'Quetta')}</td>
            <td class="p-3 font-mono">${esc(c.phone || '-')}</td>
            <td class="p-3 font-mono text-slate-500">${esc(c.email || '-')}</td>
            <td class="p-3">${pill(c.status || 'Active')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-edit-company="${esc(c.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
              <button data-del-company="${esc(c.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
            </td>
          </tr>`),
          'No companies registered yet.'
        )}
      </div>
    </div>
  `;

  $('btn-add-company').addEventListener('click', () => {
    openModal(
      'Register New Company / Operator',
      `<form id="form-company" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Company Name *</label>
          <input id="cp-name" required class="in" placeholder="e.g. Balochistan Express">
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Service Type *</label>
            <select id="cp-type" class="in">
              <option value="Bus Service">Bus Service</option>
              <option value="2D Car Rental">2D Car Rental</option>
              <option value="Bus & Car Service">Bus & Car Service</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Headquarters City *</label>
            <input id="cp-city" required class="in" placeholder="Quetta / Karachi">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Helpline Phone</label>
            <input id="cp-phone" class="in" placeholder="081-2839000">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Email</label>
            <input id="cp-email" type="email" class="in" placeholder="info@company.pk">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Description / Tagline</label>
          <input id="cp-desc" class="in" placeholder="Premium intercity passenger travel">
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Register Company</button>
        </div>
      </form>`
    );

    $('form-company').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/companies', {
          name: $('cp-name').value,
          type: $('cp-type').value,
          cityHeadquarters: $('cp-city').value,
          phone: $('cp-phone').value,
          email: $('cp-email').value,
          description: $('cp-desc').value,
        });
        closeModal();
        showToast('Company registered successfully');
        companiesTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  $('company-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-company]')?.dataset.editCompany;
    const delId = e.target.closest('[data-del-company]')?.dataset.delCompany;

    if (delId) {
      if (!(await confirmAction('Delete Company', 'Are you sure you want to remove this company?', 'Delete Company'))) return;
      try {
        await call('DELETE', `/admin/companies/${encodeURIComponent(delId)}`);
        showToast('Company deleted');
        companiesTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const c = companies.find((x) => x.id === editId);
      if (!c) return;

      openModal(
        `Edit Company: ${c.name}`,
        `<form id="form-edit-company" class="space-y-3.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Company Name</label>
            <input id="ed-cp-name" required class="in" value="${esc(c.name)}">
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Service Type</label>
              <select id="ed-cp-type" class="in">
                <option value="Bus Service" ${c.type === 'Bus Service' ? 'selected' : ''}>Bus Service</option>
                <option value="2D Car Rental" ${c.type === '2D Car Rental' ? 'selected' : ''}>2D Car Rental</option>
                <option value="Bus & Car Service" ${c.type === 'Bus & Car Service' ? 'selected' : ''}>Bus & Car Service</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Headquarters City</label>
              <input id="ed-cp-city" required class="in" value="${esc(c.cityHeadquarters || c.city || '')}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Phone</label>
              <input id="ed-cp-phone" class="in" value="${esc(c.phone || '')}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Email</label>
              <input id="ed-cp-email" type="email" class="in" value="${esc(c.email || '')}">
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Status</label>
            <select id="ed-cp-status" class="in">
              <option value="Active" ${c.status === 'Active' ? 'selected' : ''}>Active</option>
              <option value="Suspended" ${c.status === 'Suspended' ? 'selected' : ''}>Suspended</option>
            </select>
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-company').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await call('PUT', `/admin/companies/${encodeURIComponent(editId)}`, {
            name: $('ed-cp-name').value,
            type: $('ed-cp-type').value,
            cityHeadquarters: $('ed-cp-city').value,
            phone: $('ed-cp-phone').value,
            email: $('ed-cp-email').value,
            status: $('ed-cp-status').value,
          });
          closeModal();
          showToast('Company updated');
          companiesTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- Terminals Management ----------
async function terminalsTab() {
  await syncCaches();
  const { terminals } = await call('GET', '/admin/terminals');
  cachedTerminals = terminals;

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">Company Terminals &amp; Stations</h2>
          <p class="text-xs text-slate-500">Boarding gates, pickup depots, and counter locations per operator</p>
        </div>
        <button id="btn-add-terminal" class="btn text-xs"><i class="fa-solid fa-plus mr-1.5"></i>Add New Terminal</button>
      </div>
      <div id="terminal-table">
        ${table(
          ['Company', 'City', 'Terminal Name', 'Street Address', 'Contact Phone', 'Status', 'Actions'],
          terminals.map((t) => `<tr>
            <td class="p-3 font-extrabold text-slate-800">${esc(t.company)}</td>
            <td class="p-3 font-semibold text-blue-700">${esc(t.city)}</td>
            <td class="p-3 font-bold">${esc(t.name)}</td>
            <td class="p-3 text-slate-600">${esc(t.address || '-')}</td>
            <td class="p-3 font-mono">${esc(t.phone || '-')}</td>
            <td class="p-3">${pill(t.status || 'Active')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-edit-terminal="${esc(t.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
              <button data-del-terminal="${esc(t.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
            </td>
          </tr>`),
          'No terminals registered yet.'
        )}
      </div>
    </div>
  `;

  $('btn-add-terminal').addEventListener('click', () => {
    openModal(
      'Add Terminal / Station',
      `<form id="form-terminal" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Company / Operator *</label>
          <select id="tm-company" class="in">
            ${cachedCompanies.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">City *</label>
            <input id="tm-city" required class="in" placeholder="e.g. Quetta">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Terminal Name *</label>
            <input id="tm-name" required class="in" placeholder="e.g. Saryab Road Terminal">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Full Address</label>
          <input id="tm-address" class="in" placeholder="e.g. Near Custom Mor, Saryab Road, Quetta">
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Terminal Desk Phone</label>
          <input id="tm-phone" class="in" placeholder="081-2839201">
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Save Terminal</button>
        </div>
      </form>`
    );

    $('form-terminal').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/terminals', {
          company: $('tm-company').value,
          city: $('tm-city').value,
          name: $('tm-name').value,
          address: $('tm-address').value,
          phone: $('tm-phone').value,
        });
        closeModal();
        showToast('Terminal created');
        terminalsTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  $('terminal-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-terminal]')?.dataset.editTerminal;
    const delId = e.target.closest('[data-del-terminal]')?.dataset.delTerminal;

    if (delId) {
      if (!(await confirmAction('Delete Terminal', 'Are you sure you want to remove this terminal?', 'Delete Terminal'))) return;
      try {
        await call('DELETE', `/admin/terminals/${encodeURIComponent(delId)}`);
        showToast('Terminal deleted');
        terminalsTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const t = terminals.find((x) => x.id === editId);
      if (!t) return;

      openModal(
        `Edit Terminal: ${t.name}`,
        `<form id="form-edit-terminal" class="space-y-3.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Company</label>
            <select id="ed-tm-company" class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.name)}" ${t.company === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">City</label>
              <input id="ed-tm-city" required class="in" value="${esc(t.city)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Terminal Name</label>
              <input id="ed-tm-name" required class="in" value="${esc(t.name)}">
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Address</label>
            <input id="ed-tm-address" class="in" value="${esc(t.address || '')}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Phone</label>
            <input id="ed-tm-phone" class="in" value="${esc(t.phone || '')}">
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-terminal').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await call('PUT', `/admin/terminals/${encodeURIComponent(editId)}`, {
            company: $('ed-tm-company').value,
            city: $('ed-tm-city').value,
            name: $('ed-tm-name').value,
            address: $('ed-tm-address').value,
            phone: $('ed-tm-phone').value,
          });
          closeModal();
          showToast('Terminal updated');
          terminalsTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- Buses (Fleet) Management ----------
async function busesTab() {
  await syncCaches();
  const { buses } = await call('GET', '/admin/buses');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">Bus Fleet &amp; Coach Categories</h2>
          <p class="text-xs text-slate-500">Manage sleeper buses, luxury business class, and seat layouts</p>
        </div>
        <button id="btn-add-bus" class="btn text-xs"><i class="fa-solid fa-plus mr-1.5"></i>Add New Bus</button>
      </div>
      <div id="bus-table">
        ${table(
          ['Bus ID', 'Operator', 'Route (From → To)', 'Type / Category', 'Via', 'Ticket Fare', 'Actions'],
          buses.map((b) => {
            const price = b.classes && b.classes.length ? b.classes.map((c) => money(c.price)).join(' / ') : '-';
            return `<tr>
              <td class="p-3 font-mono font-extrabold text-[#0868C8]">${esc(b.id)}</td>
              <td class="p-3 font-extrabold text-slate-800">${esc(b.operator)}</td>
              <td class="p-3 font-bold text-slate-700">${esc(b.from)} → ${esc(b.to)}</td>
              <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] font-bold ${b.type === 'Sleeper' ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}">${esc(b.type)}</span></td>
              <td class="p-3 text-slate-500">${esc(b.via || 'Direct')}</td>
              <td class="p-3 font-bold">${price}</td>
              <td class="p-3 whitespace-nowrap text-right">
                <button data-edit-bus="${esc(b.id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
                <button data-del-bus="${esc(b.id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
              </td>
            </tr>`;
          }),
          'No buses in fleet.'
        )}
      </div>
    </div>
  `;

  $('btn-add-bus').addEventListener('click', () => {
    openModal(
      'Add New Bus to Fleet',
      `<form id="form-bus" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Operator *</label>
          <select id="bs-operator" class="in">
            ${cachedCompanies.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Departure City *</label>
            <input id="bs-from" required class="in" placeholder="Quetta">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Destination City *</label>
            <input id="bs-to" required class="in" placeholder="Karachi">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Bus Category *</label>
            <select id="bs-type" class="in">
              <option value="Sleeper">Sleeper (Lower/Upper Berths)</option>
              <option value="Business Class">Business Class (2/1)</option>
              <option value="Executive Standard">Executive Standard (2/2)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Via Stop</label>
            <input id="bs-via" class="in" placeholder="Khuzdar / Multan">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Ticket Price (PKR) *</label>
          <input id="bs-price" type="number" required class="in" placeholder="4500">
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Add Bus</button>
        </div>
      </form>`
    );

    $('form-bus').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/buses', {
          operator: $('bs-operator').value,
          from: $('bs-from').value,
          to: $('bs-to').value,
          type: $('bs-type').value,
          via: $('bs-via').value || 'Direct',
          price: $('bs-price').value,
        });
        closeModal();
        showToast('Bus added to fleet');
        busesTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  $('bus-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-bus]')?.dataset.editBus;
    const delId = e.target.closest('[data-del-bus]')?.dataset.delBus;

    if (delId) {
      if (!(await confirmAction('Delete Bus', `Are you sure you want to delete bus ${delId}?`, 'Delete Bus'))) return;
      try {
        await call('DELETE', `/admin/buses/${encodeURIComponent(delId)}`);
        showToast('Bus removed from fleet');
        busesTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const b = buses.find((x) => x.id === editId);
      if (!b) return;
      const currentPrice = b.classes && b.classes[0] ? b.classes[0].price : 4000;

      openModal(
        `Edit Bus: ${b.id}`,
        `<form id="form-edit-bus" class="space-y-3.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Operator</label>
            <select id="ed-bs-operator" class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.name)}" ${b.operator === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Origin</label>
              <input id="ed-bs-from" required class="in" value="${esc(b.from)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Destination</label>
              <input id="ed-bs-to" required class="in" value="${esc(b.to)}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Type</label>
              <input id="ed-bs-type" required class="in" value="${esc(b.type)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Via</label>
              <input id="ed-bs-via" class="in" value="${esc(b.via || '')}">
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Ticket Price (PKR)</label>
            <input id="ed-bs-price" type="number" required class="in" value="${currentPrice}">
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-bus').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await call('PUT', `/admin/buses/${encodeURIComponent(editId)}`, {
            operator: $('ed-bs-operator').value,
            from: $('ed-bs-from').value,
            to: $('ed-bs-to').value,
            type: $('ed-bs-type').value,
            via: $('ed-bs-via').value,
            classes: [{ label: $('ed-bs-type').value, price: Number($('ed-bs-price').value) }],
          });
          closeModal();
          showToast('Bus updated');
          busesTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- Schedules (Trips & Departures) Management ----------
async function schedulesTab() {
  await syncCaches();
  const { schedules } = await call('GET', '/admin/schedules');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">Trip Schedules &amp; Departures</h2>
          <p class="text-xs text-slate-500">Live booking trips visible to customers on the frontend booking page</p>
        </div>
        <button id="btn-add-schedule" class="btn text-xs"><i class="fa-solid fa-plus mr-1.5"></i>Add Departure Schedule</button>
      </div>
      <div id="schedule-table">
        ${table(
          ['Schedule ID', 'Operator & Bus', 'Category / Layout', 'Route (Terminals)', 'Departure', 'Arrival', 'Price', 'Seats', 'Actions'],
          schedules.map((s) => `<tr>
            <td class="p-3 font-mono font-bold text-blue-600">${esc(s.schedule_id)}</td>
            <td class="p-3"><b>${esc(s.operator)}</b><br><span class="text-xs text-slate-500">${esc(s.bus_name)}</span></td>
            <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] font-bold ${s.category === 'Sleeper' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'}">${esc(s.category)}</span> <span class="text-slate-400 font-mono text-[11px]">${esc(s.seat_layout)}</span></td>
            <td class="p-3 font-semibold">${esc(s.from_city)} → ${esc(s.to_city)}<br><span class="text-xs text-slate-400 font-normal">${esc(s.from_terminal)} → ${esc(s.to_terminal)}</span></td>
            <td class="p-3 whitespace-nowrap font-bold text-slate-700">${esc(s.departure_time)}</td>
            <td class="p-3 whitespace-nowrap text-slate-500">${esc(s.arrival_time)}</td>
            <td class="p-3 font-bold text-slate-800 whitespace-nowrap">${money(s.ticket_price)}</td>
            <td class="p-3 font-mono font-bold text-emerald-600">${s.seats_available} free</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-edit-schedule="${esc(s.schedule_id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
              <button data-del-schedule="${esc(s.schedule_id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
            </td>
          </tr>`),
          'No departure schedules found.'
        )}
      </div>
    </div>
  `;

  $('btn-add-schedule').addEventListener('click', () => {
    openModal(
      'Create New Trip Departure Schedule',
      `<form id="form-schedule" class="space-y-3.5">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Operator *</label>
            <select id="sc-operator" class="in">
              ${cachedCompanies.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Bus Name / Coach *</label>
            <input id="sc-busname" required class="in" placeholder="Royal Sleeper / Prime 2x1">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Category *</label>
            <select id="sc-cat" class="in">
              <option value="Sleeper">Sleeper</option>
              <option value="Seater">Seater</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Seat Layout *</label>
            <select id="sc-layout" class="in">
              <option value="2x1">2x1 Layout</option>
              <option value="2x2">2x2 Layout</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">From City *</label>
            <input id="sc-from" required class="in" placeholder="Quetta">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">To City *</label>
            <input id="sc-to" required class="in" placeholder="Karachi">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Origin Terminal</label>
            <input id="sc-term-from" class="in" placeholder="Saryab Road Terminal, Quetta">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Destination Terminal</label>
            <input id="sc-term-to" class="in" placeholder="Cantt Station Terminal, Karachi">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Departure Time *</label>
            <input id="sc-deptime" required class="in" placeholder="07:30 AM / 04:30 PM">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Arrival Time</label>
            <input id="sc-arrtime" class="in" placeholder="06:30 PM">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Ticket Price (PKR) *</label>
            <input id="sc-price" type="number" required class="in" placeholder="4500">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Available Seats *</label>
            <input id="sc-seats" type="number" required class="in" placeholder="18">
          </div>
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Publish Schedule</button>
        </div>
      </form>`
    );

    $('form-schedule').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/schedules', {
          operator: $('sc-operator').value,
          bus_name: $('sc-busname').value,
          category: $('sc-cat').value,
          seat_layout: $('sc-layout').value,
          from_city: $('sc-from').value,
          to_city: $('sc-to').value,
          from_terminal: $('sc-term-from').value || `${$('sc-from').value} Terminal`,
          to_terminal: $('sc-term-to').value || `${$('sc-to').value} Terminal`,
          departure_time: $('sc-deptime').value,
          arrival_time: $('sc-arrtime').value || '07:00 PM',
          ticket_price: $('sc-price').value,
          seats_available: $('sc-seats').value,
        });
        closeModal();
        showToast('Trip schedule created');
        schedulesTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  $('schedule-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-schedule]')?.dataset.editSchedule;
    const delId = e.target.closest('[data-del-schedule]')?.dataset.delSchedule;

    if (delId) {
      if (!(await confirmAction('Delete Schedule', `Are you sure you want to delete schedule ${delId}?`, 'Delete Schedule'))) return;
      try {
        await call('DELETE', `/admin/schedules/${encodeURIComponent(delId)}`);
        showToast('Schedule deleted');
        schedulesTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const s = schedules.find((x) => x.schedule_id === editId);
      if (!s) return;

      openModal(
        `Edit Schedule: ${s.schedule_id}`,
        `<form id="form-edit-schedule" class="space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Operator</label>
              <select id="ed-sc-operator" class="in">
                ${cachedCompanies.map((c) => `<option value="${esc(c.name)}" ${s.operator === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Bus Name</label>
              <input id="ed-sc-busname" required class="in" value="${esc(s.bus_name)}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Category</label>
              <select id="ed-sc-cat" class="in">
                <option value="Sleeper" ${s.category === 'Sleeper' ? 'selected' : ''}>Sleeper</option>
                <option value="Seater" ${s.category === 'Seater' ? 'selected' : ''}>Seater</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Layout</label>
              <select id="ed-sc-layout" class="in">
                <option value="2x1" ${s.seat_layout === '2x1' ? 'selected' : ''}>2x1</option>
                <option value="2x2" ${s.seat_layout === '2x2' ? 'selected' : ''}>2x2</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Departure City</label>
              <input id="ed-sc-from" required class="in" value="${esc(s.from_city)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Destination City</label>
              <input id="ed-sc-to" required class="in" value="${esc(s.to_city)}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Origin Terminal</label>
              <input id="ed-sc-term-from" class="in" value="${esc(s.from_terminal || '')}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Destination Terminal</label>
              <input id="ed-sc-term-to" class="in" value="${esc(s.to_terminal || '')}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Departure Time</label>
              <input id="ed-sc-deptime" required class="in" value="${esc(s.departure_time)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Arrival Time</label>
              <input id="ed-sc-arrtime" class="in" value="${esc(s.arrival_time)}">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Ticket Price (PKR)</label>
              <input id="ed-sc-price" type="number" required class="in" value="${s.ticket_price}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Available Seats</label>
              <input id="ed-sc-seats" type="number" required class="in" value="${s.seats_available}">
            </div>
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-schedule').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await call('PUT', `/admin/schedules/${encodeURIComponent(editId)}`, {
            operator: $('ed-sc-operator').value,
            bus_name: $('ed-sc-busname').value,
            category: $('ed-sc-cat').value,
            seat_layout: $('ed-sc-layout').value,
            from_city: $('ed-sc-from').value,
            to_city: $('ed-sc-to').value,
            from_terminal: $('ed-sc-term-from').value,
            to_terminal: $('ed-sc-term-to').value,
            departure_time: $('ed-sc-deptime').value,
            arrival_time: $('ed-sc-arrtime').value,
            ticket_price: $('ed-sc-price').value,
            seats_available: $('ed-sc-seats').value,
          });
          closeModal();
          showToast('Schedule updated');
          schedulesTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- 2D Cars (Rental Fleet) Management ----------
async function carsTab() {
  const { cars } = await call('GET', '/admin/cars');

  $('view').innerHTML = `
    <div class="card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 class="font-extrabold text-base text-slate-800">2D Car Rental Fleet</h2>
          <p class="text-xs text-slate-500">Add, edit rates, and manage intercity rental cars available on the platform</p>
        </div>
        <button id="btn-add-car" class="btn text-xs"><i class="fa-solid fa-plus mr-1.5"></i>Add Rental Car</button>
      </div>
      <div id="car-table">
        ${table(
          ['Vehicle Model', 'Category', 'Capacity', 'Daily Rate (PKR)', 'Features', 'Available', 'Actions'],
          cars.map((c) => `<tr>
            <td class="p-3 font-extrabold text-slate-800">${esc(c.model)}</td>
            <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700">${esc(c.type)}</span></td>
            <td class="p-3 font-semibold text-slate-700">${c.seats} Persons</td>
            <td class="p-3 font-extrabold text-[#0868C8] whitespace-nowrap">${money(c.daily_rate)}/day</td>
            <td class="p-3 text-xs text-slate-600">${esc((c.features || []).join(' · '))}</td>
            <td class="p-3">${pill(c.available !== false ? 'Active' : 'Unavailable')}</td>
            <td class="p-3 whitespace-nowrap text-right">
              <button data-edit-car="${esc(c.car_id)}" class="btn-ghost !text-[11px] !py-1 !px-2 mr-1"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
              <button data-del-car="${esc(c.car_id)}" class="btn-danger !text-[11px] !py-1 !px-2"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
            </td>
          </tr>`),
          'No rental cars registered.'
        )}
      </div>
    </div>
  `;

  $('btn-add-car').addEventListener('click', () => {
    openModal(
      'Add New 2D Rental Car',
      `<form id="form-car" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Car Model *</label>
          <input id="cr-model" required class="in" placeholder="e.g. Toyota Prado TX">
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Type *</label>
            <select id="cr-type" class="in">
              <option value="Sedan (AC)">Sedan (AC)</option>
              <option value="Executive Sedan">Executive Sedan</option>
              <option value="SUV / 4WD">SUV / 4WD</option>
              <option value="Passenger Van">Passenger Van</option>
              <option value="Economy Hatchback">Economy Hatchback</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Passenger Seats *</label>
            <input id="cr-seats" type="number" required class="in" value="4">
          </div>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Daily Rate (PKR) *</label>
          <input id="cr-rate" type="number" required class="in" placeholder="6500">
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Features (comma separated)</label>
          <input id="cr-feat" class="in" placeholder="Dual AC, Fuel Efficient, Experienced Chauffeur">
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Image URL</label>
          <input id="cr-img" class="in" placeholder="/assets/images/corolla-gli.jpg">
        </div>
        <div class="pt-2 flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
          <button type="submit" class="btn">Add Car</button>
        </div>
      </form>`
    );

    $('form-car').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('POST', '/admin/cars', {
          model: $('cr-model').value,
          type: $('cr-type').value,
          seats: $('cr-seats').value,
          daily_rate: $('cr-rate').value,
          features: $('cr-feat').value,
          image_2d_url: $('cr-img').value,
        });
        closeModal();
        showToast('Car added to rental fleet');
        carsTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  $('car-table').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-car]')?.dataset.editCar;
    const delId = e.target.closest('[data-del-car]')?.dataset.delCar;

    if (delId) {
      if (!(await confirmAction('Delete Car', `Are you sure you want to remove car ${delId}?`, 'Delete Car'))) return;
      try {
        await call('DELETE', `/admin/cars/${encodeURIComponent(delId)}`);
        showToast('Car removed');
        carsTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (editId) {
      const c = cars.find((x) => x.car_id === editId);
      if (!c) return;

      openModal(
        `Edit Car: ${c.model}`,
        `<form id="form-edit-car" class="space-y-3.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Car Model</label>
            <input id="ed-cr-model" required class="in" value="${esc(c.model)}">
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Type</label>
              <input id="ed-cr-type" required class="in" value="${esc(c.type)}">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Seats</label>
              <input id="ed-cr-seats" type="number" required class="in" value="${c.seats}">
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Daily Rate (PKR)</label>
            <input id="ed-cr-rate" type="number" required class="in" value="${c.daily_rate}">
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Features</label>
            <input id="ed-cr-feat" class="in" value="${esc((c.features || []).join(', '))}">
          </div>
          <div class="flex items-center gap-2 pt-1">
            <input id="ed-cr-avail" type="checkbox" ${c.available !== false ? 'checked' : ''} class="w-4 h-4">
            <label for="ed-cr-avail" class="text-xs font-bold text-slate-700">Available for customer booking</label>
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" class="btn-ghost" onclick="document.getElementById('modal-close').click()">Cancel</button>
            <button type="submit" class="btn">Save Changes</button>
          </div>
        </form>`
      );

      $('form-edit-car').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await call('PUT', `/admin/cars/${encodeURIComponent(editId)}`, {
            model: $('ed-cr-model').value,
            type: $('ed-cr-type').value,
            seats: $('ed-cr-seats').value,
            daily_rate: $('ed-cr-rate').value,
            features: $('ed-cr-feat').value,
            available: $('ed-cr-avail').checked,
          });
          closeModal();
          showToast('Car updated');
          carsTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  });
}

// ---------- Messages ----------
async function messagesTab() {
  const { messages } = await call('GET', '/admin/messages');
  $('view').innerHTML = `<div class="card p-5">
    <h2 class="font-extrabold text-base text-slate-800 mb-3">Customer Contact Messages <span class="text-xs font-bold text-blue-600">(${messages.length})</span></h2>
    ${messages.length
      ? messages.map((m) => `
        <div class="border border-slate-200 rounded-xl p-4 mb-2.5 bg-slate-50/50">
          <div class="flex flex-wrap justify-between gap-2 text-xs mb-1">
            <b>${esc(m.name)}</b>
            <a class="text-blue-600 font-bold hover:underline" href="mailto:${esc(m.email)}">${esc(m.email)}</a>
            <span class="text-slate-400 font-mono">${esc(new Date(m.createdAt).toLocaleString())}</span>
          </div>
          <p class="text-xs text-slate-700 whitespace-pre-line leading-relaxed">${esc(m.message)}</p>
        </div>`).join('')
      : '<p class="text-sm text-slate-500 py-10 text-center font-medium">No contact messages received yet.</p>'
    }</div>`;
}

// ---------- Security Audit Logs ----------
async function auditLogsTab() {
  const { logs } = await call('GET', '/admin/audit-logs?limit=200');
  const eventBadge = (ev) => {
    const e = String(ev || '');
    if (e.includes('DENIED') || e.includes('FAILED') || e.includes('LOCKED') || e.includes('REUSE') || e.includes('EXPIRED')) {
      return `<span class="px-2 py-0.5 rounded border text-[11px] font-bold bg-rose-50 text-rose-700 border-rose-200">${esc(e)}</span>`;
    }
    if (e.includes('VERIFIED') || e.includes('DOWNLOADED') || e.includes('UPDATED') || e.includes('SUCCESS')) {
      return `<span class="px-2 py-0.5 rounded border text-[11px] font-bold bg-emerald-50 text-emerald-700 border-emerald-200">${esc(e)}</span>`;
    }
    return `<span class="px-2 py-0.5 rounded border text-[11px] font-bold bg-slate-100 text-slate-700 border-slate-200">${esc(e)}</span>`;
  };

  $('view').innerHTML = `<div class="card p-5">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="font-extrabold text-base text-slate-800">Security Audit &amp; Ticket Access Logs</h2>
        <p class="text-xs text-slate-500">Sensitive ticket views, OTP challenges, downloads, denials, and admin updates</p>
      </div>
      <button id="btn-refresh-audit" type="button" class="btn-ghost text-xs font-bold"><i class="fa-solid fa-rotate mr-1"></i>Refresh</button>
    </div>
    ${table(
      ['Timestamp', 'Event', 'Actor', 'Booking Ref', 'IP Address', 'Details'],
      (logs || []).map((l) => `<tr>
        <td class="p-3 font-mono text-[11px] whitespace-nowrap">${esc(new Date(l.createdAt).toLocaleString())}</td>
        <td class="p-3 whitespace-nowrap">${eventBadge(l.eventType)}</td>
        <td class="p-3"><span class="font-bold">${esc(l.actorType || '-')}</span>${l.actorId ? `<br><span class="text-[11px] text-slate-500 font-mono">${esc(l.actorId)}</span>` : ''}</td>
        <td class="p-3 font-mono font-bold text-[#123B70]">${esc(l.bookingId || '-')}</td>
        <td class="p-3 font-mono text-[11px] text-slate-500">${esc(l.ipAddress || '-')}</td>
        <td class="p-3 font-mono text-[11px] text-slate-600">${esc(l.details ? JSON.stringify(l.details) : '-')}</td>
      </tr>`),
      'No audit events recorded yet.'
    )}
  </div>`;

  $('btn-refresh-audit')?.addEventListener('click', auditLogsTab);
}

// Router
async function load() {
  paintTabs();
  updateHeader();
  try {
    const handlers = {
      Dashboard: dashboard,
      Bookings: bookingsTab,
      Manifest: manifestTab,
      'Security Logs': auditLogsTab,
      'Sub-Admins': subAdminsTab,
      Companies: companiesTab,
      Terminals: terminalsTab,
      Buses: busesTab,
      Schedules: schedulesTab,
      Cars: carsTab,
      Messages: messagesTab,
    };
    if (handlers[tab]) await handlers[tab]();
  } catch (ex) {
    if (getToken()) {
      $('view').innerHTML = `<div class="card p-5 text-sm text-rose-600 font-bold flex items-center gap-2"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(ex.message)}</div>`;
    }
  }
}

async function start() {
  $('login').classList.add('hidden');
  $('panel').classList.remove('hidden');

  currentAdmin = getStoredAdmin();
  if (!currentAdmin) {
    try {
      const res = await call('GET', '/admin/me');
      currentAdmin = res.admin;
      setStoredAdmin(currentAdmin);
    } catch {
      signOut();
      return;
    }
  }

  updateHeader();
  tab = 'Dashboard';
  load();
}

if (getToken()) start();
