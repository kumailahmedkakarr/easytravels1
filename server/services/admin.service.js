'use strict';

const catalog = require('../data/catalog');
const { todayPk } = require('../utils/dates');
const { uid } = require('../utils/ids');
const portal = require('../controllers/portal.controller');

/** Last 7 days as YYYY-MM-DD (UTC, today last). Bookings are stored with UTC timestamps. */
const lastDays = (n = 7) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10));

// Default Pakistani Bus & Car companies
const DEFAULT_COMPANIES = [
  { id: 'comp-1', name: 'Al Munir', type: 'Bus Service', phone: '081-2839201', email: 'info@almunir.pk', cityHeadquarters: 'Quetta', status: 'Active', description: 'Luxury Royal Sleeper & VIP Executive Coaches connecting Quetta and Karachi' },
  { id: 'comp-2', name: 'Shandar Daiwoo', type: 'Bus Service', phone: '081-2849900', email: 'support@shandardaiwoo.pk', cityHeadquarters: 'Quetta', status: 'Active', description: 'Premium Business Class 2/1 and 2/2 intercity highway service' },
  { id: 'comp-3', name: 'Faisal Movers', type: 'Bus Service', phone: '042-111224488', email: 'info@faisalmovers.com', cityHeadquarters: 'Lahore', status: 'Active', description: 'Titanium Sleeper & Super Luxury nationwide fleet' },
  { id: 'comp-4', name: 'Daewoo Express', type: 'Bus Service', phone: '051-111007008', email: 'info@daewoo.com.pk', cityHeadquarters: 'Lahore', status: 'Active', description: 'Gold Class and Executive Plus motorway network' },
  { id: 'comp-5', name: 'AZ Movers', type: '2D Car Rental', phone: '0300-9988771', email: 'rentals@azmovers.pk', cityHeadquarters: 'Quetta', status: 'Active', description: 'Safe Journey Together - 2D intercity car pooling & chauffeur rentals' },
  { id: 'comp-6', name: 'PAKISTAN 2D', type: '2D Car Rental', phone: '0321-4455667', email: 'contact@pakistan2d.pk', cityHeadquarters: 'Karachi', status: 'Active', description: 'Comfortable Rides, Better Journeys between major cities' },
  { id: 'comp-7', name: 'ASIA 2D', type: '2D Car Rental', phone: '0333-1122334', email: 'info@asia2d.pk', cityHeadquarters: 'Islamabad', status: 'Active', description: 'Travel Different - Reliable point-to-point sedans' },
];

// Default Terminals per Company across Pakistani Cities
const DEFAULT_TERMINALS = [
  { id: 'term-1', company: 'Al Munir', city: 'Quetta', name: 'Saryab Road Terminal', address: 'Saryab Road Near Custom Mor, Quetta', phone: '081-2839201', status: 'Active' },
  { id: 'term-2', company: 'Al Munir', city: 'Quetta', name: 'Zarghoon Road Terminal', address: 'Zarghoon Road Railway Station Gate, Quetta', phone: '081-2824100', status: 'Active' },
  { id: 'term-3', company: 'Al Munir', city: 'Karachi', name: 'Cantt Station Terminal', address: 'Cantt Station Bus Stand, Karachi', phone: '021-35682211', status: 'Active' },
  { id: 'term-4', company: 'Al Munir', city: 'Karachi', name: 'Sohrab Goth Terminal', address: 'Super Highway Sohrab Goth, Karachi', phone: '021-36839210', status: 'Active' },
  { id: 'term-5', company: 'Shandar Daiwoo', city: 'Quetta', name: 'Saryab Road Terminal', address: 'Opposite Bus Terminal Saryab, Quetta', phone: '081-2849900', status: 'Active' },
  { id: 'term-6', company: 'Shandar Daiwoo', city: 'Karachi', name: 'Saddar Terminal', address: 'Preedy Street Saddar, Karachi', phone: '021-32789901', status: 'Active' },
  { id: 'term-7', company: 'Shandar Daiwoo', city: 'Karachi', name: 'Sohrab Goth Terminal', address: 'Super Highway Sohrab Goth, Karachi', phone: '021-36839215', status: 'Active' },
  { id: 'term-8', company: 'Faisal Movers', city: 'Lahore', name: 'Thokar Niaz Baig Terminal', address: 'Thokar Niaz Baig Interchange, Lahore', phone: '042-111224488', status: 'Active' },
  { id: 'term-9', company: 'Faisal Movers', city: 'Quetta', name: 'Zarghoon Road Terminal', address: 'Zarghoon Road, Quetta', phone: '081-2824105', status: 'Active' },
  { id: 'term-10', company: 'Daewoo Express', city: 'Islamabad', name: 'Faizabad Terminal', address: 'Faizabad Bus Terminal, IJP Road, Islamabad', phone: '051-111007008', status: 'Active' },
  { id: 'term-11', company: 'Daewoo Express', city: 'Lahore', name: 'Kalma Chowk Terminal', address: 'Ferozepur Road Kalma Chowk, Lahore', phone: '042-111007008', status: 'Active' },
];

function createAdminService(store) {
  let companies = [...DEFAULT_COMPANIES];
  let terminals = [...DEFAULT_TERMINALS];

  return {
    async stats(admin) {
      const s = await store.stats({ todayUtc: new Date().toISOString().slice(0, 10), todayPk: todayPk(), days: lastDays() });
      const fleetSize = catalog.buses.length + catalog.carOperators.length;
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        const all = await store.listBookings(1000);
        const scoped = all.filter((b) => b.operatorName && b.operatorName.toLowerCase().includes(comp));
        const active = scoped.filter((b) => b.status === 'Confirmed');
        const todayUtc = new Date().toISOString().slice(0, 10);
        const todayP = todayPk();
        return {
          totalRevenue: active.reduce((sum, b) => sum + (b.amount ? b.amount.total : 0), 0),
          bookingsToday: scoped.filter((b) => b.createdAt && b.createdAt.slice(0, 10) === todayUtc).length,
          completedTrips: active.filter((b) => b.date && b.date < todayP).length,
          cancelledBookings: scoped.length - active.length,
          totalBookings: scoped.length,
          fleetSize: portal.SCHEDULES.filter((sc) => sc.operator.toLowerCase().includes(comp)).length || fleetSize,
          daily: s.daily,
        };
      }
      return { ...s, fleetSize };
    },

    /** Full details for the admin: who booked, CNIC, phone, current city and pickup point. */
    async bookings(limit = 500, admin = null) {
      const list = await store.listBookings(limit);
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        return list.filter((b) => b.operatorName && b.operatorName.toLowerCase().includes(comp));
      }
      return list;
    },

    messages: () => store.listMessages(),

    routes() {
      const seen = new Map();
      catalog.buses.forEach((b) => seen.set(`${b.from}-${b.to}`, { from: b.from, to: b.to, via: b.via, kind: 'Bus' }));
      for (const a of catalog.CAR_CITIES) {
        for (const b of catalog.CAR_CITIES) {
          if (a !== b) seen.set(`car-${a}-${b}`, { from: a, to: b, via: '-', kind: '2D Car' });
        }
      }
      return [...seen.values()];
    },

    // ---------- Companies (Operators) CRUD ----------
    listCompanies(admin = null) {
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        return companies.filter((c) => c.name.toLowerCase() === comp);
      }
      return [...companies];
    },

    createCompany(data) {
      if (!data.name) throw new Error('Company name is required');
      const company = {
        id: `comp-${uid()}`,
        name: data.name.trim(),
        type: data.type || 'Bus Service',
        phone: data.phone ? data.phone.trim() : '',
        email: data.email ? data.email.trim() : '',
        cityHeadquarters: data.cityHeadquarters || data.city || 'Quetta',
        status: data.status || 'Active',
        description: data.description || '',
      };
      companies.push(company);
      if (store.saveCompany) store.saveCompany(company);
      return company;
    },

    updateCompany(id, data) {
      const idx = companies.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('Company not found');
      companies[idx] = {
        ...companies[idx],
        ...data,
        id, // ensure ID cannot be altered
      };
      if (store.saveCompany) store.saveCompany(companies[idx]);
      return companies[idx];
    },

    deleteCompany(id) {
      const idx = companies.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('Company not found');
      const removed = companies.splice(idx, 1)[0];
      if (store.deleteCompany) store.deleteCompany(id);
      return removed;
    },

    // ---------- Terminals CRUD ----------
    listTerminals(admin = null) {
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        return terminals.filter((t) => t.company.toLowerCase() === comp);
      }
      return [...terminals];
    },

    createTerminal(data) {
      if (!data.company || !data.city || !data.name) throw new Error('Company, city, and terminal name are required');
      const terminal = {
        id: `term-${uid()}`,
        company: data.company.trim(),
        city: data.city.trim(),
        name: data.name.trim(),
        address: data.address ? data.address.trim() : '',
        phone: data.phone ? data.phone.trim() : '',
        status: data.status || 'Active',
      };
      terminals.push(terminal);
      if (store.saveTerminal) store.saveTerminal(terminal);
      return terminal;
    },

    updateTerminal(id, data) {
      const idx = terminals.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Terminal not found');
      terminals[idx] = {
        ...terminals[idx],
        ...data,
        id,
      };
      if (store.saveTerminal) store.saveTerminal(terminals[idx]);
      return terminals[idx];
    },

    deleteTerminal(id) {
      const idx = terminals.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Terminal not found');
      const removed = terminals.splice(idx, 1)[0];
      if (store.deleteTerminal) store.deleteTerminal(id);
      return removed;
    },

    // ---------- Buses Fleet CRUD ----------
    listBuses(admin = null) {
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        return catalog.buses.filter((b) => b.operator.toLowerCase().includes(comp));
      }
      return [...catalog.buses];
    },

    createBus(data) {
      if (!data.operator || !data.from || !data.to) throw new Error('Operator, origin and destination are required');
      const bus = {
        id: data.id || `bus-${Date.now().toString().slice(-4)}`,
        operator: data.operator.trim(),
        type: data.type || 'Sleeper',
        from: data.from.trim(),
        to: data.to.trim(),
        via: data.via || 'Direct',
        times: Array.isArray(data.times) ? data.times : ['07:30 AM', '04:30 PM'],
        classes: Array.isArray(data.classes) ? data.classes : [{ label: data.type || 'Standard', price: Number(data.price) || 4000 }],
        image: data.image || (data.operator.toLowerCase().includes('munir') ? '/assets/images/al-munir.jpg' : '/assets/images/shandar-daiwoo.jpg'),
      };
      catalog.buses.push(bus);
      if (store.saveBus) store.saveBus(bus);
      return bus;
    },

    updateBus(id, data) {
      const idx = catalog.buses.findIndex((b) => b.id === id);
      if (idx === -1) throw new Error('Bus not found');
      catalog.buses[idx] = {
        ...catalog.buses[idx],
        ...data,
        id,
      };
      if (store.saveBus) store.saveBus(catalog.buses[idx]);
      return catalog.buses[idx];
    },

    deleteBus(id) {
      const idx = catalog.buses.findIndex((b) => b.id === id);
      if (idx === -1) throw new Error('Bus not found');
      const removed = catalog.buses.splice(idx, 1)[0];
      if (store.deleteBus) store.deleteBus(id);
      return removed;
    },

    // ---------- Schedules (Trips) CRUD ----------
    listSchedules(admin = null) {
      if (admin && admin.role === 'sub_admin' && admin.company && admin.company !== 'All') {
        const comp = admin.company.toLowerCase();
        return portal.SCHEDULES.filter((s) => s.operator.toLowerCase().includes(comp));
      }
      return [...portal.SCHEDULES];
    },

    createSchedule(data) {
      if (!data.operator || !data.from_city || !data.to_city || !data.departure_time) {
        throw new Error('Operator, departure city, destination, and departure time are required');
      }
      const schedule = {
        schedule_id: data.schedule_id || `sch-${Date.now().toString().slice(-4)}`,
        operator: data.operator.trim(),
        bus_name: data.bus_name || `${data.operator} Express`,
        category: data.category || 'Sleeper',
        seat_layout: data.seat_layout || '2x1',
        bus_type: data.bus_type || `${data.category || 'Sleeper'} Class`,
        from_city: data.from_city.trim(),
        to_city: data.to_city.trim(),
        from_terminal: data.from_terminal || `${data.from_city} Terminal`,
        to_terminal: data.to_terminal || `${data.to_city} Terminal`,
        departure_time: data.departure_time.trim(),
        arrival_time: data.arrival_time || '08:00 PM',
        ticket_price: Number(data.ticket_price) || 4500,
        seats_available: Number(data.seats_available) || (data.category === 'Sleeper' ? 16 : 28),
      };
      portal.SCHEDULES.push(schedule);
      if (store.saveSchedule) store.saveSchedule(schedule);
      return schedule;
    },

    updateSchedule(id, data) {
      const idx = portal.SCHEDULES.findIndex((s) => s.schedule_id === id);
      if (idx === -1) throw new Error('Schedule not found');
      portal.SCHEDULES[idx] = {
        ...portal.SCHEDULES[idx],
        ...data,
        schedule_id: id,
        ticket_price: data.ticket_price !== undefined ? Number(data.ticket_price) : portal.SCHEDULES[idx].ticket_price,
        seats_available: data.seats_available !== undefined ? Number(data.seats_available) : portal.SCHEDULES[idx].seats_available,
      };
      if (store.saveSchedule) store.saveSchedule(portal.SCHEDULES[idx]);
      return portal.SCHEDULES[idx];
    },

    deleteSchedule(id) {
      const idx = portal.SCHEDULES.findIndex((s) => s.schedule_id === id);
      if (idx === -1) throw new Error('Schedule not found');
      const removed = portal.SCHEDULES.splice(idx, 1)[0];
      if (store.deleteSchedule) store.deleteSchedule(id);
      return removed;
    },

    // ---------- 2D Cars CRUD ----------
    listCars() {
      return [...portal.CARS];
    },

    createCar(data) {
      if (!data.model || !data.daily_rate) throw new Error('Car model and daily rate are required');
      const car = {
        car_id: data.car_id || `car-${Date.now().toString().slice(-4)}`,
        model: data.model.trim(),
        type: data.type || 'Sedan (AC)',
        seats: Number(data.seats) || 4,
        daily_rate: Number(data.daily_rate) || 5000,
        image_2d_url: data.image_2d_url || 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=600&q=80',
        features: Array.isArray(data.features) ? data.features : (data.features ? String(data.features).split(',').map((f) => f.trim()) : ['Chilled AC', 'Fuel Efficient', 'Experienced Chauffeur']),
        available: data.available !== false,
      };
      portal.CARS.push(car);
      if (store.saveCar) store.saveCar(car);
      return car;
    },

    updateCar(id, data) {
      const idx = portal.CARS.findIndex((c) => c.car_id === id);
      if (idx === -1) throw new Error('Car not found');
      portal.CARS[idx] = {
        ...portal.CARS[idx],
        ...data,
        car_id: id,
        daily_rate: data.daily_rate !== undefined ? Number(data.daily_rate) : portal.CARS[idx].daily_rate,
        seats: data.seats !== undefined ? Number(data.seats) : portal.CARS[idx].seats,
        features: Array.isArray(data.features) ? data.features : (data.features ? String(data.features).split(',').map((f) => f.trim()) : portal.CARS[idx].features),
      };
      if (store.saveCar) store.saveCar(portal.CARS[idx]);
      return portal.CARS[idx];
    },

    deleteCar(id) {
      const idx = portal.CARS.findIndex((c) => c.car_id === id);
      if (idx === -1) throw new Error('Car not found');
      const removed = portal.CARS.splice(idx, 1)[0];
      if (store.deleteCar) store.deleteCar(id);
      return removed;
    },
  };
}

module.exports = { createAdminService, DEFAULT_COMPANIES, DEFAULT_TERMINALS };
