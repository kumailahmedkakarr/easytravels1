/**
 * EaseTraveling - Complete Frontend Single Page Application
 * Bus Ticket Booking & 2D Car Rental Portal
 */

const API = (function() {
  const p = window.location.pathname;
  if (p.includes('/easytravel/public/')) return '/easytravel/public';
  if (p.includes('/easytravel/')) return '/easytravel';
  return '';
})();

// ============================================================================
// State Management
// ============================================================================
const state = {
  token: localStorage.getItem('et_token') || null,
  user: null,
  currentSchedule: null,
  seatMap: null,
  selectedSeats: [], // array of seat_id strings
  countdownInterval: null,
  countdownSeconds: 600, // 10 minutes
  lastBooking: null,
  currentCar: null,
};

// Initialize user if stored
try {
  const storedUser = localStorage.getItem('et_user');
  if (storedUser) {
    state.user = JSON.parse(storedUser);
  }
} catch (e) {
  state.user = null;
}

// ============================================================================
// Utility Helpers & Human-Computer Interaction (HCI) Managers
// ============================================================================
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatPrice(amount) {
  const num = Number(amount) || 0;
  return 'PKR ' + num.toLocaleString('en-PK');
}

function formatDate(isoOrDateStr) {
  if (!isoOrDateStr) return '';
  const date = new Date(isoOrDateStr);
  if (isNaN(date.getTime())) return String(isoOrDateStr);
  const options = { day: 'numeric', month: 'short', year: 'numeric' };
  return date.toLocaleDateString('en-GB', options);
}

function formatDateTime(isoOrDateStr) {
  if (!isoOrDateStr) return '';
  const date = new Date(isoOrDateStr);
  if (isNaN(date.getTime())) return String(isoOrDateStr);
  const options = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  };
  return date.toLocaleDateString('en-GB', options);
}

/**
 * Robust, deduplicated toast notification manager.
 * Eliminates repetitive spam and sanitizes raw server error payloads.
 */
const Notify = {
  recentMessages: new Map(),
  maxVisible: 3,

  sanitize(msg) {
    if (!msg) return 'An unexpected error occurred. Please try again.';
    if (typeof msg !== 'string') {
      if (msg.message && typeof msg.message === 'string') msg = msg.message;
      else if (msg.error && typeof msg.error === 'string') msg = msg.error;
      else msg = String(msg);
    }
    // Clean raw Apache HTML 404/500 pages or PHP stack dumps
    if (msg.includes('<!DOCTYPE') || msg.includes('<html') || msg.includes('<?php') || msg.includes('Fatal error') || msg.includes('404 Not Found')) {
      return 'The travel service is momentarily synchronizing with the terminal. Please try again.';
    }
    return msg.trim().slice(0, 180);
  },

  show(rawMsg, type = 'error', duration = 4200) {
    const message = this.sanitize(rawMsg);
    const now = Date.now();
    const lastTime = this.recentMessages.get(message);
    // Deduplication: suppress identical alerts within 3 seconds
    if (lastTime && now - lastTime < 3000) {
      return;
    }
    this.recentMessages.set(message, now);

    // Garbage-collect old message records
    for (const [k, t] of this.recentMessages.entries()) {
      if (now - t > 10000) this.recentMessages.delete(k);
    }

    const container = document.getElementById('toast-container');
    if (!container) return;

    // Limit active visible toasts to avoid viewport clutter
    const existing = container.querySelectorAll('.toast');
    if (existing.length >= this.maxVisible) {
      existing[0].remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'assertive');

    const icon = type === 'error' ? '⚠️' : '✅';
    toast.innerHTML = `
      <div style="display: flex; align-items: flex-start; gap: 0.6rem; flex: 1;">
        <span style="font-size: 1.1rem; line-height: 1.2;">${icon}</span>
        <span style="font-size: 0.875rem; font-weight: 600; line-height: 1.4;">${escapeHtml(message)}</span>
      </div>
      <button type="button" aria-label="Dismiss notification" style="background: none; border: none; cursor: pointer; font-size: 1.25rem; line-height: 1; color: inherit; opacity: 0.65; padding: 0 0 0 0.5rem;">&times;</button>
    `;

    const closeBtn = toast.querySelector('button');
    if (closeBtn) {
      closeBtn.onclick = () => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 250);
      };
    }

    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
      }
    }, duration);
  }
};

function showToast(message, type = 'error') {
  Notify.show(message, type);
}

/**
 * Auto-format Pakistani CNIC (13 digits -> XXXXX-XXXXXXX-X)
 */
function attachCNICMask(inputElement) {
  if (!inputElement || inputElement.dataset.hasCnicMask) return;
  inputElement.dataset.hasCnicMask = 'true';
  inputElement.setAttribute('maxlength', '15');

  inputElement.addEventListener('input', (e) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 13) val = val.substring(0, 13);
    let formatted = '';
    if (val.length > 5) {
      formatted += val.substring(0, 5) + '-';
      if (val.length > 12) {
        formatted += val.substring(5, 12) + '-' + val.substring(12);
      } else {
        formatted += val.substring(5);
      }
    } else {
      formatted = val;
    }
    e.target.value = formatted;
  });
}

/**
 * Button loading state helper for HCI feedback
 */
function setButtonLoading(btn, isLoading, loadingText = 'Processing...') {
  if (!btn) return;
  if (isLoading) {
    btn.dataset.originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span style="display:inline-flex; align-items:center; gap:0.4rem;"><span class="spinner" style="width:14px; height:14px; border-width:2px; margin:0;"></span> ${escapeHtml(loadingText)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.originalHtml) {
      btn.innerHTML = btn.dataset.originalHtml;
    }
  }
}

// ============================================================================
// API Client
// ============================================================================
async function apiCall(endpoint, method = 'GET', body = null, requireAuth = false, silent = false) {
  if (requireAuth && !state.token) {
    openAuthModal('login');
    throw new Error('Please sign in to proceed');
  }

  const headers = {
    'Content-Type': 'application/json',
  };

  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }

  const options = {
    method,
    headers,
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const fullUrl = `${API}${cleanEndpoint}`;

  try {
    const res = await fetch(fullUrl, options);
    const contentType = res.headers.get('content-type') || '';
    let data;
    if (contentType.includes('application/json')) {
      data = await res.json().catch(() => ({}));
    } else {
      data = await res.text().catch(() => '');
    }

    if (!res.ok) {
      const errorMsg = (data && data.error) ? data.error : (typeof data === 'string' && data && !data.includes('<html') ? data : `Request error (${res.status})`);
      if (!silent) {
        showToast(errorMsg, 'error');
      }
      const err = new Error(errorMsg);
      err.status = res.status;
      err.data = data;
      err.alreadyNotified = !silent;
      throw err;
    }

    return data;
  } catch (err) {
    if (err.message === 'Please sign in to proceed') throw err;
    if (!silent && !err.alreadyNotified) {
      showToast('Network error or server unreachable. Please check connection.', 'error');
    }
    throw err;
  }
}

// ============================================================================
// Navigation & Hash Routing
// ============================================================================
function navigateTo(hash) {
  window.location.hash = hash;
}

function handleRoute() {
  const fullHash = window.location.hash.slice(1) || 'home';
  const [route, param] = fullHash.split('/');

  // Close mobile nav drawer if open
  const mobileNav = document.getElementById('mobile-nav');
  if (mobileNav) mobileNav.classList.remove('open');

  // Update active links
  document.querySelectorAll('.nav-link').forEach((link) => {
    const navKey = link.getAttribute('data-nav');
    if (navKey === route) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });

  // Hide all sections
  document.querySelectorAll('.spa-view').forEach((sec) => {
    sec.style.display = 'none';
  });

  // Show matched section and dispatch loader
  const targetSec = document.getElementById(`view-${route}`);
  if (targetSec) {
    targetSec.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    const homeSec = document.getElementById('view-home');
    if (homeSec) homeSec.style.display = 'block';
  }

  switch (route) {
    case 'home':
      loadPopularRoutesPreview();
      restoreLastSearch();
      break;
    case 'popular':
      loadPopularRoutesFull();
      break;
    case 'search':
      executeSearchFromInputs();
      break;
    case 'rides':
      loadUpcomingRidesAndCars();
      break;
    case 'seats':
      if (param) {
        loadSeatSelection(param);
      } else if (state.currentSchedule) {
        loadSeatSelection(state.currentSchedule.schedule_id);
      } else {
        navigateTo('search');
      }
      break;
    case 'payment':
      renderPassengerForm();
      break;
    case 'ticket':
      renderTicketView();
      break;
    case 'cars':
      loadCars();
      break;
    case 'find-booking':
      // Clear previous search view if needed
      break;
    case 'my-bookings':
      if (!state.token) {
        openAuthModal('login');
      } else {
        loadMyBookings();
      }
      break;
    case 'contact':
      break;
  }
}

window.addEventListener('hashchange', handleRoute);

// ============================================================================
// Auth & Header Profile
// ============================================================================
function updateAuthUI() {
  const guestBox = document.getElementById('auth-guest');
  const userBox = document.getElementById('auth-logged-in');
  const userDisplay = document.getElementById('user-display-name');
  const mobileLoginBtn = document.getElementById('mobile-login-btn');

  if (state.token && state.user) {
    if (guestBox) guestBox.style.display = 'none';
    if (userBox) userBox.style.display = 'flex';
    if (userDisplay) userDisplay.textContent = state.user.name || 'Account';
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = `Sign Out (${state.user.name.split(' ')[0]})`;
      mobileLoginBtn.onclick = handleLogout;
    }
  } else {
    if (guestBox) guestBox.style.display = 'block';
    if (userBox) userBox.style.display = 'none';
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = 'Sign In / Register';
      mobileLoginBtn.onclick = () => openAuthModal('login');
    }
  }
}

function openAuthModal(tab = 'login') {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  modal.classList.add('open');

  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  const formLogin = document.getElementById('login-form');
  const formReg = document.getElementById('register-form');

  if (tab === 'login') {
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
    formLogin.style.display = 'block';
    formReg.style.display = 'none';
  } else {
    tabReg.classList.add('active');
    tabLogin.classList.remove('active');
    formReg.style.display = 'block';
    formLogin.style.display = 'none';
  }
}

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.remove('open');
}

function handleLogout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('et_token');
  localStorage.removeItem('et_user');
  updateAuthUI();
  showToast('You have been signed out.', 'success');
  if (window.location.hash === '#my-bookings') {
    navigateTo('home');
  }
}

// ============================================================================
// 1. Home & Search Form
// ============================================================================
function restoreLastSearch() {
  const searchDateInput = document.getElementById('search-date');
  const today = new Date().toISOString().split('T')[0];
  if (searchDateInput && !searchDateInput.value) {
    searchDateInput.min = today;
    searchDateInput.value = today;
  }

  try {
    const saved = localStorage.getItem('et_last_search');
    if (saved) {
      const data = JSON.parse(saved);
      if (data.from) document.getElementById('search-from').value = data.from;
      if (data.to) document.getElementById('search-to').value = data.to;
      if (data.date && data.date >= today) document.getElementById('search-date').value = data.date;
      if (data.category) document.getElementById('search-category').value = data.category;
      if (data.layout) document.getElementById('search-layout').value = data.layout;
    }
  } catch (e) {
    // ignore
  }
}

function saveSearchPreferences(from, to, date, category, layout) {
  const searchObj = { from, to, date, category, layout };
  localStorage.setItem('et_last_search', JSON.stringify(searchObj));
}

function handleSearchFormSubmit(e) {
  e.preventDefault();
  const from = document.getElementById('search-from').value;
  const to = document.getElementById('search-to').value;
  const date = document.getElementById('search-date').value;
  const category = document.getElementById('search-category').value;
  const layout = document.getElementById('search-layout').value;

  if (from && to && from === to) {
    showToast('Departure and destination cities cannot be identical.', 'error');
    return;
  }

  saveSearchPreferences(from, to, date, category, layout);
  navigateTo('search');
}

// Clear Save Data Requirement
function handleClearSaveData() {
  localStorage.removeItem('et_token');
  localStorage.removeItem('et_user');
  localStorage.removeItem('et_last_search');
  localStorage.removeItem('et_active_booking');
  localStorage.removeItem('et_draft_passengers');

  state.token = null;
  state.user = null;
  state.selectedSeats = [];
  state.currentSchedule = null;
  clearSeatTimer();

  // Reset all forms in page
  document.querySelectorAll('form').forEach((f) => f.reset());
  updateAuthUI();
  showToast('All locally stored data has been cleared and session reset.', 'success');
  navigateTo('home');
}

// ============================================================================
// 2. Popular Routes
// ============================================================================
async function loadPopularRoutesPreview() {
  const container = document.getElementById('home-popular-routes');
  if (!container) return;

  try {
    const routes = await apiCall('/api/routes/popular', 'GET', null, false, true);
    const previewList = (routes || []).slice(0, 4);

    if (previewList.length === 0) {
      container.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;"><div class="empty-icon">🚌</div><h3>Discover Intercity Travel</h3><p>Select departure and destination above to find scheduled buses.</p></div>';
      return;
    }

    container.innerHTML = previewList.map((r) => `
      <div class="route-card" onclick="selectPopularRoute('${escapeHtml(r.from)}', '${escapeHtml(r.to)}', '${escapeHtml(r.category || 'Any')}', '${escapeHtml(r.layout || 'Any')}')">
        <img class="route-card-img" src="${r.image || '/assets/images/al-munir.jpg'}" alt="${escapeHtml(r.from)} to ${escapeHtml(r.to)}" onerror="this.src='/assets/images/shandar-daiwoo.jpg'">
        <div class="route-card-body">
          <div style="display: flex; gap: 0.4rem; margin-bottom: 0.5rem;">
            <span class="badge ${r.category === 'Sleeper' ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(r.category || 'Bus')}</span>
            <span class="badge badge-layout">${escapeHtml(r.layout || 'Standard')}</span>
          </div>
          <div class="route-cities">
            <span>${escapeHtml(r.from)}</span>
            <span style="color: var(--primary);">→</span>
            <span>${escapeHtml(r.to)}</span>
          </div>
          <p class="route-meta">${escapeHtml(r.operator || 'Verified Fleet')} · via ${escapeHtml(r.via || 'Direct Highway')}</p>
          <div class="route-footer">
            <div>
              <span class="price-sub">Fares from</span>
              <span class="price-tag">${formatPrice(r.price)}</span>
            </div>
            <button class="btn btn-primary btn-sm">Book Route</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;"><div class="empty-icon">🚌</div><h3>Discover Intercity Travel</h3><p>Select departure and destination above to find scheduled buses.</p></div>';
  }
}

async function loadPopularRoutesFull() {
  const container = document.getElementById('popular-routes-grid');
  if (!container) return;

  container.innerHTML = '<div class="spinner"></div>';

  try {
    const routes = await apiCall('/api/routes/popular', 'GET', null, false, true);
    if (!routes || routes.length === 0) {
      container.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;"><h3>No popular routes found</h3></div>';
      return;
    }
    container.innerHTML = routes.map((r) => `
      <div class="route-card" onclick="selectPopularRoute('${escapeHtml(r.from)}', '${escapeHtml(r.to)}', '${escapeHtml(r.category || 'Any')}', '${escapeHtml(r.layout || 'Any')}')">
        <img class="route-card-img" src="${r.image || '/assets/images/al-munir.jpg'}" alt="${escapeHtml(r.from)} to ${escapeHtml(r.to)}" onerror="this.src='/assets/images/shandar-daiwoo.jpg'">
        <div class="route-card-body">
          <div style="display: flex; gap: 0.4rem; margin-bottom: 0.5rem;">
            <span class="badge ${r.category === 'Sleeper' ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(r.category || 'Bus')}</span>
            <span class="badge badge-layout">${escapeHtml(r.layout || 'Standard')}</span>
          </div>
          <div class="route-cities">
            <span>${escapeHtml(r.from)}</span>
            <span style="color: var(--primary);">→</span>
            <span>${escapeHtml(r.to)}</span>
          </div>
          <p class="route-meta">${escapeHtml(r.operator)} · via ${escapeHtml(r.via || 'Highway')} · Departures: ${escapeHtml(r.departure_time || 'Daily')}</p>
          <div class="route-footer">
            <div>
              <span class="price-sub">Fixed Fare</span>
              <span class="price-tag">${formatPrice(r.price)}</span>
            </div>
            <button class="btn btn-primary btn-sm">Select Route</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state">Error loading popular routes list.</div>';
  }
}

window.selectPopularRoute = function(from, to, category, layout) {
  const fromEl = document.getElementById('search-from');
  const toEl = document.getElementById('search-to');
  const catEl = document.getElementById('search-category');
  const layEl = document.getElementById('search-layout');

  if (fromEl) fromEl.value = from;
  if (toEl) toEl.value = to;
  if (catEl && category) catEl.value = category;
  if (layEl && layout) layEl.value = layout;

  navigateTo('search');
};

// ============================================================================
// 3. Search Results
// ============================================================================
async function executeSearchFromInputs() {
  const container = document.getElementById('search-results-container');
  const summaryEl = document.getElementById('search-results-summary');
  if (!container) return;

  const from = document.getElementById('search-from').value;
  const to = document.getElementById('search-to').value;
  const date = document.getElementById('search-date').value;
  const category = document.getElementById('search-category').value;
  const layout = document.getElementById('search-layout').value;

  if (summaryEl) {
    summaryEl.textContent = `${from || 'All Cities'} → ${to || 'All Destinations'} · Date: ${formatDate(date) || 'Today'}`;
  }

  container.innerHTML = '<div class="spinner"></div>';

  try {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (date) params.set('date', date);
    if (category) params.set('category', category);
    if (layout) params.set('layout', layout);

    const trips = await apiCall(`/api/trips/search?${params.toString()}`);

    if (!trips || trips.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🚌</div>
          <h3>No Buses Found</h3>
          <p>We could not find scheduled buses matching your search criteria. Please try another date or route.</p>
          <button onclick="navigateTo('home')" class="btn btn-primary" style="margin-top: 1rem;">Back to Search</button>
        </div>
      `;
      return;
    }

    container.innerHTML = trips.map((trip) => `
      <div class="trip-card">
        <div>
          <div class="trip-operator">
            <span class="trip-operator-name">${escapeHtml(trip.operator)}</span>
            <span class="trip-bus-name">· ${escapeHtml(trip.bus_name)}</span>
            <span class="badge ${trip.category === 'Sleeper' ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(trip.category)}</span>
            <span class="badge badge-layout">${escapeHtml(trip.seat_layout)}</span>
          </div>

          <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.5rem;">
            Type: <strong>${escapeHtml(trip.bus_type)}</strong>
          </div>

          <div class="trip-timeline">
            <div class="time-box">
              <h4>${escapeHtml(trip.departure_time)}</h4>
              <div class="terminal-name">${escapeHtml(trip.from_terminal)}</div>
            </div>

            <div class="trip-duration-indicator">
              <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 600;">Intercity</span>
              <div class="trip-line"></div>
            </div>

            <div class="time-box">
              <h4>${escapeHtml(trip.arrival_time)}</h4>
              <div class="terminal-name">${escapeHtml(trip.to_terminal)}</div>
            </div>
          </div>
        </div>

        <div class="trip-card-right">
          <span class="seats-avail-badge">💺 ${trip.seats_available} Seats Available</span>
          <div>
            <span class="price-sub">Ticket Fare</span>
            <div style="font-size: 1.45rem; font-weight: 800; color: var(--primary);">${formatPrice(trip.ticket_price)}</div>
          </div>
          <button class="btn btn-primary" onclick="initiateSeatSelection('${escapeHtml(trip.schedule_id)}')">
            Select Seats →
          </button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state">Unable to load departures. Please retry.</div>';
  }
}

window.initiateSeatSelection = function(scheduleId) {
  navigateTo(`seats/${scheduleId}`);
};

// ============================================================================
// 4. Find Rides
// ============================================================================
async function loadUpcomingRidesAndCars() {
  const tripsContainer = document.getElementById('upcoming-trips-list');
  const carsContainer = document.getElementById('upcoming-cars-list');

  if (tripsContainer) {
    tripsContainer.innerHTML = '<div class="spinner"></div>';
    try {
      const trips = await apiCall('/api/trips/upcoming', 'GET', null, false, true);
      const list = trips || [];
      if (list.length === 0) {
        tripsContainer.innerHTML = '<div class="empty-state"><h3>No immediate departures scheduled</h3><p>Please search by date or check back later.</p></div>';
      } else {
        tripsContainer.innerHTML = list.slice(0, 4).map((trip) => `
          <div class="trip-card">
            <div>
              <div class="trip-operator">
                <span class="trip-operator-name">${escapeHtml(trip.operator)}</span>
                <span class="badge ${trip.category === 'Sleeper' ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(trip.category)}</span>
                <span class="badge badge-layout">${escapeHtml(trip.seat_layout)}</span>
              </div>
              <div class="trip-timeline">
                <div class="time-box">
                  <h4>${escapeHtml(trip.departure_time)}</h4>
                  <div class="terminal-name">${escapeHtml(trip.from_city)}</div>
                </div>
                <div class="trip-duration-indicator">
                  <div class="trip-line"></div>
                </div>
                <div class="time-box">
                  <h4>${escapeHtml(trip.arrival_time)}</h4>
                  <div class="terminal-name">${escapeHtml(trip.to_city)}</div>
                </div>
              </div>
            </div>
            <div class="trip-card-right">
              <div style="font-size: 1.3rem; font-weight: 800; color: var(--primary);">${formatPrice(trip.ticket_price)}</div>
              <button class="btn btn-primary btn-sm" onclick="initiateSeatSelection('${escapeHtml(trip.schedule_id)}')">
                Select Seats
              </button>
            </div>
          </div>
        `).join('');
      }
    } catch (e) {
      tripsContainer.innerHTML = '<div class="empty-state"><h3>No scheduled departures found</h3><p>Select your route above to view buses.</p></div>';
    }
  }

  if (carsContainer) {
    carsContainer.innerHTML = '<div class="spinner"></div>';
    try {
      const cars = await apiCall('/api/cars', 'GET', null, false, true);
      const list = cars || [];
      if (list.length === 0) {
        carsContainer.innerHTML = '<div class="empty-state"><h3>No cars currently available</h3></div>';
      } else {
        carsContainer.innerHTML = list.slice(0, 3).map((car) => renderCarCardHtml(car)).join('');
      }
    } catch (e) {
      carsContainer.innerHTML = '<div class="empty-state"><h3>No rental cars available</h3><p>Please check back shortly.</p></div>';
    }
  }
}

// ============================================================================
// 5. Seat Selection
// ============================================================================
async function loadSeatSelection(scheduleId) {
  const gridContainer = document.getElementById('bus-grid-container');
  if (!gridContainer) return;

  gridContainer.innerHTML = '<div class="spinner"></div>';

  try {
    const data = await apiCall(`/api/trips/${scheduleId}/seats`);
    state.seatMap = data;
    state.currentSchedule = {
      schedule_id: scheduleId,
      ...data,
    };

    updateSeatSummary();
    renderBusGrid(data);
  } catch (err) {
    gridContainer.innerHTML = '<div class="empty-state">Unable to load seat map for this bus.</div>';
  }
}

function renderBusGrid(seatMap) {
  const container = document.getElementById('bus-grid-container');
  if (!container) return;

  const isSleeper = seatMap.bus_category === 'Sleeper';
  const is2x1 = seatMap.seat_layout === '2x1';

  // Group seats by row_no
  const rowsMap = new Map();
  seatMap.seats.forEach((seat) => {
    if (!rowsMap.has(seat.row_no)) {
      rowsMap.set(seat.row_no, []);
    }
    rowsMap.get(seat.row_no).push(seat);
  });

  const sortedRows = Array.from(rowsMap.entries()).sort((a, b) => a[0] - b[0]);

  let html = '';

  sortedRows.forEach(([rowNum, rowSeats]) => {
    html += `<div class="bus-row">`;
    html += `<span class="bus-row-num">R${rowNum}</span>`;

    if (isSleeper) {
      // Group by column identifier
      const leftColA = rowSeats.filter((s) => s.seat_id.includes('A'));
      const leftColB = is2x1 ? [] : rowSeats.filter((s) => s.seat_id.includes('B'));
      const rightCol = is2x1 ? rowSeats.filter((s) => s.seat_id.includes('B') || s.seat_id.includes('C')) : rowSeats.filter((s) => s.seat_id.includes('C') || s.seat_id.includes('D'));

      // Left side pair
      html += renderSleeperPairHtml(leftColA);
      if (!is2x1 && leftColB.length) {
        html += renderSleeperPairHtml(leftColB);
      }

      html += `<div class="aisle-gap">aisle</div>`;

      // Right side
      html += renderSleeperPairHtml(rightCol);

    } else {
      // Seater bus: 2x1 or 2x2
      const leftSeats = rowSeats.slice(0, 2);
      const rightSeats = rowSeats.slice(2);

      leftSeats.forEach((seat) => {
        html += renderSeatButtonHtml(seat);
      });

      html += `<div class="aisle-gap">aisle</div>`;

      rightSeats.forEach((seat) => {
        html += renderSeatButtonHtml(seat);
      });
    }

    html += `</div>`;
  });

  container.innerHTML = html;
}

function renderSeatButtonHtml(seat) {
  const isMine = state.selectedSeats.includes(seat.seat_id) || seat.seat_status === 'Mine';
  const isBooked = seat.seat_status === 'Booked';
  const isHeld = seat.seat_status === 'Held';

  let statusClass = 'seat-available';
  let disabledAttr = '';

  if (isMine) {
    statusClass = 'seat-mine';
  } else if (isBooked) {
    statusClass = 'seat-booked';
    disabledAttr = 'disabled';
  } else if (isHeld) {
    statusClass = 'seat-held';
    disabledAttr = 'disabled';
  }

  return `
    <button type="button"
      class="seat-btn ${statusClass}"
      ${disabledAttr}
      onclick="handleSeatClick('${escapeHtml(seat.seat_id)}', '${escapeHtml(seat.seat_status)}')">
      <span>${escapeHtml(seat.seat_number)}</span>
    </button>
  `;
}

function renderSleeperPairHtml(pair) {
  const lower = pair.find((s) => s.seat_id.endsWith('-L'));
  const upper = pair.find((s) => s.seat_id.endsWith('-U'));

  return `
    <div class="sleeper-pair">
      ${upper ? renderSleeperButtonHtml(upper, 'Upper') : ''}
      ${lower ? renderSleeperButtonHtml(lower, 'Lower') : ''}
    </div>
  `;
}

function renderSleeperButtonHtml(seat, berth) {
  const isMine = state.selectedSeats.includes(seat.seat_id) || seat.seat_status === 'Mine';
  const isBooked = seat.seat_status === 'Booked';
  const isHeld = seat.seat_status === 'Held';

  let statusClass = 'seat-available';
  let disabledAttr = '';

  if (isMine) {
    statusClass = 'seat-mine';
  } else if (isBooked) {
    statusClass = 'seat-booked';
    disabledAttr = 'disabled';
  } else if (isHeld) {
    statusClass = 'seat-held';
    disabledAttr = 'disabled';
  }

  return `
    <button type="button"
      class="seat-btn sleeper-btn ${statusClass}"
      ${disabledAttr}
      onclick="handleSeatClick('${escapeHtml(seat.seat_id)}', '${escapeHtml(seat.seat_status)}')">
      <span class="berth-label">${berth[0]}</span>
      <span>${escapeHtml(seat.seat_number)}</span>
    </button>
  `;
}

// Seat Click Handler
window.handleSeatClick = async function(seatId, currentStatus) {
  const scheduleId = state.currentSchedule ? state.currentSchedule.schedule_id : null;
  if (!scheduleId) return;

  const isMine = state.selectedSeats.includes(seatId);

  if (isMine) {
    // Unlock seat
    try {
      await apiCall(`/api/trips/${scheduleId}/seats/${seatId}/lock`, 'DELETE', null, true);
      state.selectedSeats = state.selectedSeats.filter((s) => s !== seatId);
      showToast(`Seat ${seatId} removed from selection.`, 'success');
      if (state.selectedSeats.length === 0) {
        clearSeatTimer();
      }
    } catch (e) {
      // Handled in apiCall
    }
  } else {
    // Max 6 seats check
    if (state.selectedSeats.length >= 6) {
      showToast('Maximum 6 seats can be selected per journey.', 'error');
      return;
    }

    // Must be logged in to lock
    if (!state.token) {
      openAuthModal('login');
      showToast('Please sign in to lock and reserve seats.', 'error');
      return;
    }

    try {
      const res = await apiCall(`/api/trips/${scheduleId}/seats/${seatId}/lock`, 'POST', {}, true);
      state.selectedSeats.push(seatId);
      showToast(`Seat ${seatId} locked for 10 minutes.`, 'success');

      // Start 10 min countdown if not already running
      if (!state.countdownInterval) {
        startSeatCountdown();
      }
    } catch (e) {
      // Conflict or auth error shown in toast
    }
  }

  // Refresh map representation
  if (state.seatMap) {
    renderBusGrid(state.seatMap);
  }
  updateSeatSummary();
};

function startSeatCountdown() {
  clearSeatTimer();
  state.countdownSeconds = 600; // 10 minutes

  const banner = document.getElementById('seat-timer-banner');
  const timerDisplay = document.getElementById('seat-countdown');
  if (banner) banner.style.display = 'flex';

  state.countdownInterval = setInterval(() => {
    state.countdownSeconds--;
    if (state.countdownSeconds <= 0) {
      clearSeatTimer();
      state.selectedSeats = [];
      updateSeatSummary();
      if (state.seatMap) renderBusGrid(state.seatMap);
      showToast('Your 10-minute seat lock has expired. Please reselect your seats.', 'error');
      return;
    }

    const mins = Math.floor(state.countdownSeconds / 60);
    const secs = state.countdownSeconds % 60;
    if (timerDisplay) {
      timerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
  }, 1000);
}

function clearSeatTimer() {
  if (state.countdownInterval) {
    clearInterval(state.countdownInterval);
    state.countdownInterval = null;
  }
  const banner = document.getElementById('seat-timer-banner');
  if (banner) banner.style.display = 'none';
}

function updateSeatSummary() {
  const sched = state.currentSchedule;
  const count = state.selectedSeats.length;
  const unitPrice = sched ? (sched.ticket_price || 0) : 0;
  const total = unitPrice * count;

  const countEl = document.getElementById('summary-seat-count');
  const fareEl = document.getElementById('summary-fare');
  const totalEl = document.getElementById('summary-total-price');
  const pillsEl = document.getElementById('summary-selected-seats-pills');
  const proceedBtn = document.getElementById('btn-proceed-passengers');

  if (countEl) countEl.textContent = `${count} / 6`;
  if (fareEl) fareEl.textContent = formatPrice(unitPrice);
  if (totalEl) totalEl.textContent = formatPrice(total);

  if (pillsEl) {
    if (count === 0) {
      pillsEl.innerHTML = '<span class="text-muted" style="font-size: 0.8rem;">No seats selected yet.</span>';
    } else {
      pillsEl.innerHTML = state.selectedSeats.map((s) => `
        <span class="badge badge-active" style="font-size: 0.85rem;">Seat ${escapeHtml(s)}</span>
      `).join('');
    }
  }

  if (proceedBtn) {
    proceedBtn.disabled = count === 0;
  }
}

// ============================================================================
// 6. Passenger & Payment
// ============================================================================
function renderPassengerForm() {
  const sched = state.currentSchedule;
  const seats = state.selectedSeats;

  if (!sched || seats.length === 0) {
    navigateTo('search');
    return;
  }

  const container = document.getElementById('passengers-inputs-container');
  const checkoutOp = document.getElementById('checkout-operator');
  const checkoutRoute = document.getElementById('checkout-route');
  const checkoutTime = document.getElementById('checkout-time');
  const checkoutSeats = document.getElementById('checkout-seats');
  const checkoutTotal = document.getElementById('checkout-total');

  const unitPrice = sched.ticket_price || 0;
  const total = unitPrice * seats.length;

  if (checkoutOp) checkoutOp.textContent = sched.operator || 'EaseTraveling Partner';
  if (checkoutRoute) checkoutRoute.textContent = `${sched.from_city || 'Quetta'} → ${sched.to_city || 'Karachi'}`;
  if (checkoutTime) checkoutTime.textContent = sched.departure_time || '07:30 AM';
  if (checkoutSeats) checkoutSeats.textContent = seats.join(', ');
  if (checkoutTotal) checkoutTotal.textContent = formatPrice(total);

  // Generate passenger inputs per seat
  container.innerHTML = seats.map((seatId, idx) => `
    <div class="passenger-box">
      <div style="font-size: 0.95rem; font-weight: 700; margin-bottom: 0.75rem; color: var(--primary);">
        Passenger ${idx + 1} (Seat ${escapeHtml(seatId)})
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem;">
        <div class="form-group">
          <label class="form-label" for="pass-name-${idx}">Full Name</label>
          <input type="text" id="pass-name-${idx}" class="form-control"
            value="${idx === 0 && state.user ? escapeHtml(state.user.name) : ''}"
            placeholder="e.g. Muhammad Ali" required minlength="2">
        </div>
        <div class="form-group">
          <label class="form-label" for="pass-cnic-${idx}">CNIC (13 digits)</label>
          <input type="text" id="pass-cnic-${idx}" class="form-control"
            value="${idx === 0 && state.user ? escapeHtml(state.user.cnic) : ''}"
            placeholder="12345-1234567-1" required pattern="^[0-9]{5}-[0-9]{7}-[0-9]$">
          <small style="font-size: 0.72rem; color: var(--text-muted);">Format: 12345-1234567-1</small>
        </div>
      </div>
  `).join('');

  // Attach CNIC auto-masking to passenger inputs
  seats.forEach((_, idx) => {
    const cnicInput = document.getElementById(`pass-cnic-${idx}`);
    if (cnicInput) attachCNICMask(cnicInput);
  });
}

async function handlePassengerPaymentSubmit(e) {
  e.preventDefault();
  const sched = state.currentSchedule;
  const seats = state.selectedSeats;

  if (!sched || seats.length === 0) {
    showToast('Please select seats first', 'error');
    navigateTo('search');
    return;
  }

  // Validate passenger inputs
  const passengers = [];
  const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;

  for (let i = 0; i < seats.length; i++) {
    const nameInput = document.getElementById(`pass-name-${i}`);
    const cnicInput = document.getElementById(`pass-cnic-${i}`);

    const name = nameInput ? nameInput.value.trim() : '';
    const cnic = cnicInput ? cnicInput.value.trim() : '';

    if (!name || name.length < 2) {
      showToast(`Please enter a valid name for Passenger ${i + 1}`, 'error');
      if (nameInput) nameInput.focus();
      return;
    }

    if (!cnic || !cnicRegex.test(cnic)) {
      showToast(`Invalid CNIC for Passenger ${i + 1}. Format required: 12345-1234567-1`, 'error');
      if (cnicInput) cnicInput.focus();
      return;
    }

    passengers.push({
      seatId: seats[i],
      name,
      cnic,
    });
  }

  const selectedPaymentRadio = document.querySelector('input[name="payment_method"]:checked');
  const paymentMethod = selectedPaymentRadio ? selectedPaymentRadio.value : 'EasyPaisa';
  const transIdInput = document.getElementById('pay-trans-id');
  const transactionId = transIdInput ? transIdInput.value.trim() : null;

  const submitBtn = document.getElementById('btn-submit-booking');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Processing Payment & Issuing Ticket...';
  }

  try {
    const bookingPayload = {
      scheduleId: sched.schedule_id,
      passengers,
      paymentMethod,
      transactionId,
    };

    const res = await apiCall('/api/bookings/bus', 'POST', bookingPayload, false);

    clearSeatTimer();
    state.selectedSeats = [];
    state.lastBooking = {
      ...res,
      passengers,
      paymentMethod,
      schedule: sched,
    };
    localStorage.setItem('et_active_booking', JSON.stringify(state.lastBooking));

    showToast('Booking Confirmed! Your E-Ticket has been issued.', 'success');
    navigateTo('ticket');
  } catch (err) {
    // Error toast shown by apiCall
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Pay Now & Confirm Booking';
    }
  }
}

// ============================================================================
// 7. E-Ticket View
// ============================================================================
function renderTicketView() {
  let booking = state.lastBooking;
  if (!booking) {
    try {
      const saved = localStorage.getItem('et_active_booking');
      if (saved) booking = JSON.parse(saved);
    } catch (e) {}
  }

  if (!booking) {
    navigateTo('find-booking');
    return;
  }

  document.getElementById('ticket-ref-val').textContent = booking.bookingRef || 'ET-000000';
  document.getElementById('ticket-number-val').textContent = booking.ticketNumber || 'TKT-2026-00000';
  document.getElementById('ticket-amount-val').textContent = formatPrice(booking.totalAmount || 0);
  document.getElementById('ticket-method-val').textContent = booking.paymentMethod || 'EasyPaisa';

  const routeStr = booking.sourceCity && booking.destinationCity
    ? `${booking.sourceCity} → ${booking.destinationCity}`
    : (booking.schedule ? `${booking.schedule.from_city} → ${booking.schedule.to_city}` : 'Intercity Express');
  document.getElementById('ticket-route-val').textContent = routeStr;

  const timeStr = booking.departureTime || (booking.schedule ? booking.schedule.departure_time : '07:30 AM');
  document.getElementById('ticket-time-val').textContent = timeStr;

  const listContainer = document.getElementById('ticket-passenger-list');
  if (listContainer) {
    const pList = booking.passengers || [];
    listContainer.innerHTML = pList.map((p, i) => `
      <div style="display: flex; justify-content: space-between; padding: 0.45rem 0; border-bottom: 1px solid var(--border);">
        <span><strong>${i + 1}. ${escapeHtml(p.name)}</strong> (CNIC: ${escapeHtml(p.cnic)})</span>
        <strong style="color: var(--primary);">Seat ${escapeHtml(p.seatId)}</strong>
      </div>
    `).join('');
  }
}

// ============================================================================
// 8. 2D Cars
// ============================================================================
async function loadCars(startDate = null, endDate = null) {
  const container = document.getElementById('cars-grid-container');
  if (!container) return;

  container.innerHTML = '<div class="spinner"></div>';

  try {
    const params = new URLSearchParams();
    if (startDate) params.set('start', startDate);
    if (endDate) params.set('end', endDate);

    const cars = await apiCall(`/api/cars?${params.toString()}`, 'GET', null, false, true);

    if (!cars || cars.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-icon">🚗</div>
          <h3>No Cars Available</h3>
          <p>All vehicles are currently booked for the selected dates. Please adjust your dates.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = cars.map((car) => renderCarCardHtml(car)).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;">Failed to load rental cars.</div>';
  }
}

function renderCarCardHtml(car) {
  const featuresHtml = (car.features || []).map((f) => `
    <span class="car-feature-pill">${escapeHtml(f)}</span>
  `).join('');

  return `
    <div class="car-card">
      <div class="car-image-box">
        <img class="car-image" src="${escapeHtml(car.image_2d_url)}" alt="${escapeHtml(car.model)}"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
        <div class="car-fallback-icon" style="display: none;">🚗</div>
      </div>
      <div class="car-card-body">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
          <div>
            <h3 style="font-size: 1.25rem;">${escapeHtml(car.model)}</h3>
            <span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(car.type)}</span>
          </div>
          <span class="badge badge-seater">💺 ${car.seats} Seats</span>
        </div>

        <div class="car-features-list">
          ${featuresHtml}
        </div>

        <div style="margin-top: auto; display: flex; align-items: center; justify-content: space-between; padding-top: 1rem; border-top: 1px solid var(--border);">
          <div>
            <span class="price-sub">Daily Rate</span>
            <span class="price-tag">${formatPrice(car.daily_rate)}</span>
          </div>
          <button class="btn btn-primary btn-sm" onclick="openCarModal('${escapeHtml(car.car_id)}')">
            Book Car →
          </button>
        </div>
      </div>
    </div>
  `;
}

window.openCarModal = async function(carId) {
  try {
    const cars = await apiCall('/api/cars', 'GET', null, false, true);
    const car = cars.find((c) => c.car_id === carId);
    if (!car) return;

    state.currentCar = car;

    const modal = document.getElementById('car-modal');
    document.getElementById('car-modal-id').value = car.car_id;
    document.getElementById('car-modal-model').textContent = car.model;
    document.getElementById('car-modal-type').textContent = car.type;
    document.getElementById('car-modal-rate').textContent = formatPrice(car.daily_rate);

    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

    const startInput = document.getElementById('car-book-start');
    const endInput = document.getElementById('car-book-end');

    startInput.min = today;
    startInput.value = today;
    endInput.min = today;
    endInput.value = tomorrow;

    updateCarCalculation();
    modal.classList.add('open');
  } catch (err) {
    showToast('Failed to initialize car booking', 'error');
  }
};

function updateCarCalculation() {
  const car = state.currentCar;
  if (!car) return;

  const startVal = document.getElementById('car-book-start').value;
  const endVal = document.getElementById('car-book-end').value;

  const start = new Date(startVal);
  const end = new Date(endVal);

  let days = 1;
  if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start) {
    const diff = end.getTime() - start.getTime();
    days = Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  const total = days * car.daily_rate;
  document.getElementById('car-calc-days').textContent = `${days} day${days > 1 ? 's' : ''}`;
  document.getElementById('car-calc-total').textContent = formatPrice(total);
}

async function handleCarBookingSubmit(e) {
  e.preventDefault();
  const carId = document.getElementById('car-modal-id').value;
  const startDate = document.getElementById('car-book-start').value;
  const endDate = document.getElementById('car-book-end').value;
  const paymentMethod = document.getElementById('car-payment-method').value;
  const transactionId = document.getElementById('car-trans-id').value;

  try {
    const res = await apiCall('/api/cars/book', 'POST', {
      carId,
      startDate,
      endDate,
      paymentMethod,
      transactionId,
    });

    const modal = document.getElementById('car-modal');
    modal.classList.remove('open');

    showToast(`Car booking confirmed! Ref: ${res.bookingRef}`, 'success');

    // Display receipt inside Find Booking / Alert
    navigateTo('my-bookings');
  } catch (err) {
    // Handled in apiCall
  }
}

// ============================================================================
// 9. Find Another Booking
// ============================================================================
async function handleFindBookingSubmit(e) {
  e.preventDefault();
  const ref = document.getElementById('find-ref').value.trim();
  const email = document.getElementById('find-email').value.trim();
  const resultsContainer = document.getElementById('find-booking-results');

  resultsContainer.innerHTML = '<div class="spinner"></div>';

  try {
    const params = new URLSearchParams();
    if (ref) params.set('reference', ref);
    if (email) params.set('email', email);

    const bookings = await apiCall(`/api/bookings/find?${params.toString()}`);

    if (!bookings || bookings.length === 0) {
      resultsContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🔎</div>
          <h3>No Booking Found</h3>
          <p>Please double-check your booking reference/ticket number and email.</p>
        </div>
      `;
      return;
    }

    resultsContainer.innerHTML = bookings.map((b) => renderBookingCardHtml(b, false)).join('');
  } catch (err) {
    resultsContainer.innerHTML = '<div class="empty-state">No matching booking found.</div>';
  }
}

function renderBookingCardHtml(b, showCancelAction = false) {
  const isBus = b.booking_type === 'bus';
  const isActive = b.ticket_status === 'Active';
  const canCancel = isBus && isActive && b.minutes_to_departure !== undefined && b.minutes_to_departure >= 60;

  const itemsHtml = (b.items || []).map((item) => {
    if (isBus) {
      return `
        <div style="font-size: 0.88rem; padding: 0.35rem 0; border-bottom: 1px dashed var(--border); display: flex; justify-content: space-between;">
          <span><strong>${escapeHtml(item.passenger_name)}</strong> · ${escapeHtml(item.source_city || '')} → ${escapeHtml(item.destination_city || '')} (${escapeHtml(item.departure_time || '')})</span>
          <strong style="color: var(--primary);">Seat ${escapeHtml(item.seat_number)}</strong>
        </div>
      `;
    } else {
      return `
        <div style="font-size: 0.88rem; padding: 0.35rem 0; border-bottom: 1px dashed var(--border); display: flex; justify-content: space-between;">
          <span><strong>${escapeHtml(item.car_model)}</strong> (${escapeHtml(item.rental_start_date)} to ${escapeHtml(item.rental_end_date)})</span>
          <strong>${formatPrice(item.price)}</strong>
        </div>
      `;
    }
  }).join('');

  let cancelBlock = '';
  if (showCancelAction && isBus) {
    if (isActive) {
      if (canCancel) {
        cancelBlock = `
          <button class="btn btn-danger btn-sm" onclick="promptCancelTicket('${escapeHtml(b.ticket_number)}')">
            Cancel Ticket (10% Fee)
          </button>
        `;
      } else {
        cancelBlock = `
          <span style="font-size: 0.78rem; color: var(--danger); font-weight: 600;">
            Non-refundable: Departure is in less than 1 hour (${b.minutes_to_departure || 0} mins left).
          </span>
        `;
      }
    }
  }

  return `
    <div class="booking-item-card">
      <div class="booking-item-header">
        <div>
          <span class="badge ${b.booking_type === 'bus' ? 'badge-seater' : 'badge-sleeper'}">${escapeHtml(b.booking_type)}</span>
          <span style="font-weight: 800; font-family: monospace; margin-left: 0.5rem; font-size: 1.05rem;">${escapeHtml(b.booking_ref)}</span>
          ${b.ticket_number ? `<span style="color: var(--text-muted); font-size: 0.85rem; margin-left: 0.5rem;">(${escapeHtml(b.ticket_number)})</span>` : ''}
        </div>
        <div>
          <span class="badge ${isActive ? 'badge-active' : 'badge-cancelled'}">${escapeHtml(b.ticket_status || b.booking_status)}</span>
        </div>
      </div>

      <div style="margin-bottom: 1rem;">
        ${itemsHtml}
      </div>

      <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 0.75rem;">
        <div>
          <span style="font-size: 0.75rem; color: var(--text-muted); display: block;">Booked on ${formatDateTime(b.created_at)}</span>
          <strong style="font-size: 1.25rem; color: var(--primary);">${formatPrice(b.total_amount)}</strong>
        </div>

        <div>
          ${cancelBlock}
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// 10. My Bookings (Logged In)
// ============================================================================
async function loadMyBookings() {
  const container = document.getElementById('my-bookings-container');
  if (!container) return;

  container.innerHTML = '<div class="spinner"></div>';

  try {
    const bookings = await apiCall('/api/bookings/mine', 'GET', null, true);

    if (!bookings || bookings.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎟️</div>
          <h3>No Bookings Found</h3>
          <p>You have not made any bookings with this account yet.</p>
          <button onclick="navigateTo('home')" class="btn btn-primary" style="margin-top: 1rem;">Book a Journey</button>
        </div>
      `;
      return;
    }

    container.innerHTML = bookings.map((b) => renderBookingCardHtml(b, true)).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state">Please sign in to view your bookings.</div>';
  }
}

window.promptCancelTicket = async function(ticketNumber) {
  const confirmed = window.confirm(`Are you sure you want to cancel ticket ${ticketNumber}?\n\nA 10% cancellation fee will be deducted and the remaining 90% refunded.`);
  if (!confirmed) return;

  try {
    const res = await apiCall('/api/bookings/cancel', 'POST', {
      ticketNumber,
      reason: 'Customer initiated online cancellation',
    }, true);

    showToast(`Ticket cancelled. Refund amount: ${formatPrice(res.refund_amount)} (Fee: ${formatPrice(res.cancellation_fee)})`, 'success');
    loadMyBookings();
  } catch (err) {
    // Handled in apiCall
  }
};

// ============================================================================
// 11. Login / Register Forms
// ============================================================================
async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    const res = await apiCall('/api/auth/login', 'POST', { email, password });
    state.token = res.token;
    state.user = res.user;

    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));

    updateAuthUI();
    closeAuthModal();
    showToast(`Welcome back, ${res.user.name}!`, 'success');

    // If on my bookings, refresh
    if (window.location.hash === '#my-bookings') {
      loadMyBookings();
    }
  } catch (err) {
    // Handled in apiCall
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const phone = document.getElementById('reg-phone').value.trim();
  const cnic = document.getElementById('reg-cnic').value.trim();
  const currentAddress = document.getElementById('reg-address').value.trim();

  const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
  if (!cnicRegex.test(cnic)) {
    showToast('Invalid CNIC format. Please use 12345-1234567-1', 'error');
    return;
  }

  if (password.length < 8) {
    showToast('Password must be at least 8 characters long', 'error');
    return;
  }

  try {
    const res = await apiCall('/api/auth/register', 'POST', {
      name,
      email,
      password,
      phone,
      cnic,
      currentAddress,
    });

    state.token = res.token;
    state.user = res.user;

    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));

    updateAuthUI();
    closeAuthModal();
    showToast(`Account created successfully! Welcome, ${res.user.name}.`, 'success');
  } catch (err) {
    // Handled in apiCall
  }
}

// ============================================================================
// 12. Contact Form
// ============================================================================
async function handleContactSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('contact-name').value.trim();
  const email = document.getElementById('contact-email').value.trim();
  const message = document.getElementById('contact-message').value.trim();

  try {
    await apiCall('/api/contact', 'POST', { name, email, message });
    showToast('Thank you! Your message has been sent to our customer care team.', 'success');
    document.getElementById('contact-form').reset();
  } catch (err) {
    // Handled in apiCall
  }
}

// ============================================================================
// 13. Groq AI Travel Assistant & Natural Language Search
// ============================================================================
function setupCitySwap() {
  const swapBtn = document.getElementById('btn-city-swap');
  const fromSelect = document.getElementById('search-from');
  const toSelect = document.getElementById('search-to');
  if (swapBtn && fromSelect && toSelect) {
    swapBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const temp = fromSelect.value;
      fromSelect.value = toSelect.value;
      toSelect.value = temp;
      swapBtn.style.transform = 'rotate(180deg)';
      setTimeout(() => { swapBtn.style.transform = ''; }, 250);
    });
  }
}

const AIChat = {
  isOpen: false,
  history: [],

  init() {
    const fab = document.getElementById('btn-ai-fab');
    const navBtn = document.getElementById('btn-open-ai-nav');
    const mobileBtn = document.getElementById('btn-open-ai-mobile');
    const closeBtn = document.getElementById('btn-close-ai');
    const backdrop = document.getElementById('ai-modal-backdrop');
    const form = document.getElementById('ai-chat-form');
    const nlBtn = document.getElementById('btn-nl-search');
    const nlInput = document.getElementById('nl-query-input');

    if (fab) fab.addEventListener('click', () => this.open());
    if (navBtn) navBtn.addEventListener('click', () => this.open());
    if (mobileBtn) mobileBtn.addEventListener('click', () => this.open());
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    if (backdrop) backdrop.addEventListener('click', () => this.close());

    // Prompt chips
    document.querySelectorAll('.ai-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prompt = chip.getAttribute('data-prompt');
        if (prompt) {
          const input = document.getElementById('ai-chat-input');
          if (input) input.value = prompt;
          this.submitMessage(prompt);
        }
      });
    });

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('ai-chat-input');
        const q = input ? input.value.trim() : '';
        if (q) {
          this.submitMessage(q);
          if (input) input.value = '';
        }
      });
    }

    // Natural Language Search bar
    if (nlBtn && nlInput) {
      const executeNL = async () => {
        const query = nlInput.value.trim();
        if (!query) {
          showToast('Please type your travel request (e.g. Quetta to Karachi tomorrow sleeper)', 'error');
          return;
        }

        setButtonLoading(nlBtn, true, 'Analyzing...');
        try {
          const res = await apiCall('/api/ai/search', 'POST', { query }, false, true);
          if (res && res.success && res.search_params) {
            const p = res.search_params;
            const fromEl = document.getElementById('search-from');
            const toEl = document.getElementById('search-to');
            const dateEl = document.getElementById('search-date');
            const catEl = document.getElementById('search-category');

            if (p.from_city && fromEl) fromEl.value = p.from_city;
            if (p.to_city && toEl) toEl.value = p.to_city;
            if (p.travel_date && dateEl) dateEl.value = p.travel_date;
            if (p.category && catEl) catEl.value = p.category;

            showToast(`AI Trip Match: ${p.from_city || 'Departure'} to ${p.to_city || 'Arrival'}`, 'success');

            const searchForm = document.getElementById('bus-search-form');
            if (searchForm) {
              searchForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
            }
          } else {
            showToast('Could not extract search criteria. Please select cities manually.', 'error');
          }
        } catch (err) {
          showToast('Natural language search is momentarily unavailable.', 'error');
        } finally {
          setButtonLoading(nlBtn, false);
        }
      };

      nlBtn.addEventListener('click', executeNL);
      nlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          executeNL();
        }
      });
    }
  },

  open() {
    const modal = document.getElementById('ai-modal');
    if (modal) {
      modal.style.display = 'flex';
      this.isOpen = true;
      const input = document.getElementById('ai-chat-input');
      if (input) setTimeout(() => input.focus(), 150);
    }
  },

  close() {
    const modal = document.getElementById('ai-modal');
    if (modal) {
      modal.style.display = 'none';
      this.isOpen = false;
    }
  },

  async submitMessage(text) {
    const container = document.getElementById('ai-chat-messages');
    if (!container) return;

    // Append user message
    const userBubble = document.createElement('div');
    userBubble.className = 'ai-msg ai-msg-user';
    userBubble.textContent = text;
    container.appendChild(userBubble);
    this.history.push({ role: 'user', content: text });

    // Append assistant typing placeholder
    const botBubble = document.createElement('div');
    botBubble.className = 'ai-msg ai-msg-assistant';
    botBubble.innerHTML = '<span style="opacity: 0.7;">Ease Travels AI is checking schedules and policies...</span>';
    container.appendChild(botBubble);
    container.scrollTop = container.scrollHeight;

    const sendBtn = document.getElementById('btn-ai-send');
    if (sendBtn) sendBtn.disabled = true;

    try {
      const res = await apiCall('/api/ai/chat', 'POST', {
        message: text,
        history: this.history.slice(-8),
      }, false, true);

      const reply = res && res.response ? res.response : 'I am here to assist with your journey across Pakistan.';
      botBubble.innerHTML = escapeHtml(reply)
        .replace(/\n\n/g, '<br><br>')
        .replace(/\n/g, '<br>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      this.history.push({ role: 'assistant', content: reply });
    } catch (err) {
      botBubble.innerHTML = '<span style="color:#e11d48;">Could not reach AI assistant. Please check your connection.</span>';
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      container.scrollTop = container.scrollHeight;
    }
  }
};

// ============================================================================
// Event Listeners Initialization
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  updateAuthUI();

  // Initialize AI assistant and search helpers
  AIChat.init();
  setupCitySwap();

  // Attach CNIC mask to register form
  const regCnic = document.getElementById('reg-cnic');
  if (regCnic) attachCNICMask(regCnic);

  // Search form
  const busSearchForm = document.getElementById('bus-search-form');
  if (busSearchForm) busSearchForm.addEventListener('submit', handleSearchFormSubmit);

  // Clear save data button
  const clearSaveBtn = document.getElementById('btn-clear-save-data');
  if (clearSaveBtn) clearSaveBtn.addEventListener('click', handleClearSaveData);

  // Modify search button
  const modifyBtn = document.getElementById('btn-modify-search');
  if (modifyBtn) modifyBtn.addEventListener('click', () => navigateTo('home'));

  // Seat navigation buttons
  const backToSearchBtn = document.getElementById('btn-back-to-search');
  if (backToSearchBtn) backToSearchBtn.addEventListener('click', () => navigateTo('search'));

  const proceedPassBtn = document.getElementById('btn-proceed-passengers');
  if (proceedPassBtn) proceedPassBtn.addEventListener('click', () => navigateTo('payment'));

  const backToSeatsBtn = document.getElementById('btn-back-to-seats');
  if (backToSeatsBtn) backToSeatsBtn.addEventListener('click', () => {
    if (state.currentSchedule) {
      navigateTo(`seats/${state.currentSchedule.schedule_id}`);
    } else {
      navigateTo('search');
    }
  });

  // Passenger & Payment form
  const passPaymentForm = document.getElementById('passenger-payment-form');
  if (passPaymentForm) passPaymentForm.addEventListener('submit', handlePassengerPaymentSubmit);

  // Payment radio styling
  document.querySelectorAll('input[name="payment_method"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      document.querySelectorAll('.payment-method-card').forEach((card) => {
        card.classList.remove('selected');
      });
      if (radio.checked) {
        radio.closest('.payment-method-card').classList.add('selected');
      }
    });
  });

  // E-ticket print button
  const printBtn = document.getElementById('btn-print-ticket');
  if (printBtn) printBtn.addEventListener('click', () => window.print());

  // Car filter form
  const carFilterForm = document.getElementById('car-filter-form');
  if (carFilterForm) {
    carFilterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const start = document.getElementById('car-start-date').value;
      const end = document.getElementById('car-end-date').value;
      loadCars(start, end);
    });
  }

  const resetCarFilterBtn = document.getElementById('btn-reset-car-filter');
  if (resetCarFilterBtn) {
    resetCarFilterBtn.addEventListener('click', () => {
      if (carFilterForm) carFilterForm.reset();
      loadCars();
    });
  }

  // Car modal interactions
  const carModal = document.getElementById('car-modal');
  const closeCarModalBtn = document.getElementById('btn-close-car-modal');
  if (closeCarModalBtn && carModal) {
    closeCarModalBtn.addEventListener('click', () => carModal.classList.remove('open'));
  }

  const carBookStart = document.getElementById('car-book-start');
  const carBookEnd = document.getElementById('car-book-end');
  if (carBookStart) carBookStart.addEventListener('change', updateCarCalculation);
  if (carBookEnd) carBookEnd.addEventListener('change', updateCarCalculation);

  const carBookingForm = document.getElementById('car-booking-form');
  if (carBookingForm) carBookingForm.addEventListener('submit', handleCarBookingSubmit);

  // Find booking form
  const findBookingForm = document.getElementById('find-booking-form');
  if (findBookingForm) findBookingForm.addEventListener('submit', handleFindBookingSubmit);

  // Auth modal interactions
  const openLoginBtn = document.getElementById('btn-open-login');
  if (openLoginBtn) openLoginBtn.addEventListener('click', () => openAuthModal('login'));

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

  const closeAuthModalBtn = document.getElementById('btn-close-auth-modal');
  if (closeAuthModalBtn) closeAuthModalBtn.addEventListener('click', closeAuthModal);

  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  if (tabLogin) tabLogin.addEventListener('click', () => openAuthModal('login'));
  if (tabReg) tabReg.addEventListener('click', () => openAuthModal('register'));

  const loginForm = document.getElementById('login-form');
  if (loginForm) loginForm.addEventListener('submit', handleLoginSubmit);

  const registerForm = document.getElementById('register-form');
  if (registerForm) registerForm.addEventListener('submit', handleRegisterSubmit);

  // Contact form
  const contactForm = document.getElementById('contact-form');
  if (contactForm) contactForm.addEventListener('submit', handleContactSubmit);

  // Mobile menu toggle
  const mobileToggle = document.getElementById('mobile-toggle');
  const mobileNav = document.getElementById('mobile-nav');
  if (mobileToggle && mobileNav) {
    mobileToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      mobileNav.classList.toggle('open');
    });
    // Close when clicking any nav link inside drawer
    mobileNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileNav.classList.remove('open');
      });
    });
    // Close on click outside
    document.addEventListener('click', (e) => {
      if (!mobileNav.contains(e.target) && !mobileToggle.contains(e.target)) {
        mobileNav.classList.remove('open');
      }
    });
  }

  // Handle initial route
  handleRoute();
});
