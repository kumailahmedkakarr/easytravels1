'use strict';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { createMemoryStore } = require('../server/db/memory-store');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const config = require('../server/config');
const { todayPk } = require('../server/utils/dates');

const drivers = [['memory store (no database)', () => createMemoryStore()]];
try {
  require('node:sqlite');
  drivers.push(['SQL store (SQLite, same schema as Postgres/MySQL)', () => createSqlStore(createSqlite())]);
} catch {
  /* Node < 22: SQL store tests skipped */
}

for (const [driverName, make] of drivers) {
  describe(`${driverName} — Multi-Company, Visual Seat Builder, Fleet, Payments & Sub-Admin RBAC`, () => {
    let server;
    let base;

    before(async () => {
      ({ server } = await createApp({ store: make() }));
      await new Promise((r) => server.listen(0, r));
      base = `http://127.0.0.1:${server.address().port}`;
    });

    after(() => new Promise((r) => server.close(r)));

    async function api(method, url, { body, token } = {}) {
      const res = await fetch(base + url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text().catch(() => '');
      return { status: res.status, data };
    }

    const superLogin = async () => {
      const res = await api('POST', '/api/admin/login', {
        body: { email: config.adminEmail, password: config.adminPassword },
      });
      assert.equal(res.status, 200);
      return res.data;
    };

    test('public realtime config never exposes database URLs or service-role keys, and public catalog loads cleanly', async () => {
      const rt = await api('GET', '/api/realtime/config');
      assert.equal(rt.status, 200);
      assert.equal(typeof rt.data.enabled, 'boolean');
      assert.equal(rt.data.serviceRoleKey, undefined);
      assert.equal(rt.data.databaseUrl, undefined);

      const companies = await api('GET', '/api/companies');
      assert.equal(companies.status, 200);
      assert.ok(Array.isArray(companies.data) && companies.data.length >= 2);

      const busTypes = await api('GET', '/api/bus-types');
      assert.equal(busTypes.status, 200);
      assert.ok(Array.isArray(busTypes.data) && busTypes.data.some((bt) => /sleeper/i.test(bt.name)));
    });

    test('multi-company CRUD, inactive exclusion from booking, and dependency-safe delete guard', async () => {
      const { token: superToken } = await superLogin();

      // 1. Create empty company & verify deletion succeeds when unreferenced
      const emptyComp = await api('POST', '/api/admin/companies', {
        token: superToken,
        body: {
          name: 'Temporary Express Co',
          type: 'Bus Service',
          phone: '0300-5550001',
          email: 'temp@express.pk',
          cityHeadquarters: 'Quetta',
          address: 'Saryab Rd, Quetta',
          description: 'Short-lived test operator',
        },
      });
      assert.equal(emptyComp.status, 200);
      const emptyId = emptyComp.data.company.id;

      const delEmpty = await api('DELETE', `/api/admin/companies/${emptyId}`, { token: superToken });
      assert.equal(delEmpty.status, 200);

      // 2. Create real company, edit it, attach a bus + schedule + booking, then verify delete guard & inactive blocking
      const compRes = await api('POST', '/api/admin/companies', {
        token: superToken,
        body: {
          name: 'Balochistan Star Coaches',
          type: 'Bus Service',
          phone: '0333-9001122',
          email: 'ops@bstar.pk',
          cityHeadquarters: 'Quetta',
          address: 'Airport Rd, Quetta',
          logoUrl: '/assets/images/logo.png',
          description: 'Luxury coach operator',
        },
      });
      assert.equal(compRes.status, 200);
      const compId = compRes.data.company.id;

      const updComp = await api('PUT', `/api/admin/companies/${compId}`, {
        token: superToken,
        body: { description: 'Premium executive intercity coaches' },
      });
      assert.equal(updComp.status, 200);
      assert.equal(updComp.data.company.description, 'Premium executive intercity coaches');

      // Custom bus type + fleet bus + schedule
      const btRes = await api('POST', '/api/admin/bus-types', {
        token: superToken,
        body: {
          name: 'Royal Maharaja 2x1',
          defaultLayoutType: '2x1',
          defaultRows: 6,
          defaultCols: 3,
          description: 'Single + double recliner coach',
        },
      });
      assert.equal(btRes.status, 200);
      assert.equal(btRes.data.busType.name, 'Royal Maharaja 2x1');

      const busRes = await api('POST', '/api/admin/buses', {
        token: superToken,
        body: {
          companyId: compId,
          busName: 'BStar Cruiser 01',
          registrationNumber: 'QTA-9901',
          model: 'Yutong ZK6128',
          type: 'Royal Maharaja 2x1',
          arrangement: '2x1',
          rowsCount: 5,
          colsCount: 3,
          from: 'Quetta',
          to: 'Lahore',
          via: 'Multan',
          price: 5200,
          facilities: ['LED TV', 'Air Conditioning (AC)', 'Wi-Fi'],
        },
      });
      assert.equal(busRes.status, 200);
      const busId = busRes.data.bus.id;
      const layoutId = busRes.data.bus.seatLayoutId;
      assert.ok(layoutId);

      // Route with ordered stops + schedule
      const routeRes = await api('POST', '/api/admin/routes', {
        token: superToken,
        body: {
          companyId: compId,
          fromCity: 'Quetta',
          toCity: 'Lahore',
          distanceKm: 920,
          estimatedDuration: '13h 30m',
          basePrice: 5200,
          stops: [
            { stopOrder: 1, cityName: 'Quetta', terminalName: 'BStar Quetta Terminal', stopoverMinutes: 0, offsetMinutes: 0 },
            { stopOrder: 2, cityName: 'Multan', terminalName: 'Vehari Chowk Stop', stopoverMinutes: 25, offsetMinutes: 540 },
            { stopOrder: 3, cityName: 'Lahore', terminalName: 'Thokar Niaz Baig', stopoverMinutes: 0, offsetMinutes: 810 },
          ],
        },
      });
      assert.equal(routeRes.status, 200);
      const routeId = routeRes.data.route.id;
      assert.equal(routeRes.data.route.stops.length, 3);

      const schRes = await api('POST', '/api/admin/schedules', {
        token: superToken,
        body: {
          companyId: compId,
          busId,
          seatLayoutId: layoutId,
          routeId,
          from_city: 'Quetta',
          to_city: 'Lahore',
          via: 'Multan',
          departure_time: '09:00 AM',
          arrival_time: '10:30 PM',
          ticket_price: 5200,
        },
      });
      assert.equal(schRes.status, 200);
      const schId = schRes.data.schedule.schedule_id;

      // Overlapping schedule on same bus -> 409; non-overlapping -> 200
      const overlapRes = await api('POST', '/api/admin/schedules', {
        token: superToken,
        body: {
          companyId: compId,
          busId,
          routeId,
          from_city: 'Quetta',
          to_city: 'Lahore',
          departure_time: '11:00 AM',
          arrival_time: '11:55 PM',
          ticket_price: 5200,
        },
      });
      assert.equal(overlapRes.status, 409);

      // Deactivating company hides it from /api/companies & /api/trips/search and blocks POST /api/bookings/bus with 400
      const deact = await api('PATCH', `/api/admin/companies/${compId}/status`, {
        token: superToken,
        body: { status: 'Inactive' },
      });
      assert.equal(deact.status, 200);
      assert.equal(deact.data.company.status, 'Inactive');

      const pubCompanies = await api('GET', '/api/companies');
      assert.ok(!pubCompanies.data.some((c) => c.id === compId), 'Inactive company must not appear in public /api/companies');

      const pubSearchInactive = await api('GET', `/api/trips/search?companyId=${compId}`);
      assert.equal(pubSearchInactive.status, 200);
      assert.equal(pubSearchInactive.data.length, 0);

      const inactiveBook = await api('POST', '/api/bookings/bus', {
        body: {
          scheduleId: schId,
          travelDate: todayPk(),
          paymentMethod: 'EasyPaisa',
          transactionId: `EP-INACT-${Date.now()}`,
          passengers: [{ seatId: '1A', name: 'Test User', cnic: '54400-1234567-1', phone: '0300-1234567' }],
        },
      });
      assert.equal(inactiveBook.status, 400);

      // Re-activate company -> visible & bookable again
      await api('PATCH', `/api/admin/companies/${compId}/status`, {
        token: superToken,
        body: { status: 'Active' },
      });
      const activeSearch = await api('GET', `/api/trips/search?from=Quetta&to=Lahore&companyId=${compId}`);
      assert.equal(activeSearch.status, 200);
      assert.equal(activeSearch.data.length, 1);
      assert.equal(activeSearch.data[0].stops.length, 3);
      assert.equal(activeSearch.data[0].registration_number, 'QTA-9901');

      // Maintenance mode on bus hides its trips & rejects bookings
      await api('PUT', `/api/admin/buses/${busId}`, {
        token: superToken,
        body: { maintenanceStatus: 'Maintenance' },
      });
      const maintSearch = await api('GET', `/api/trips/search?companyId=${compId}`);
      assert.equal(maintSearch.data.length, 0);
      const maintBook = await api('POST', '/api/bookings/bus', {
        body: {
          scheduleId: schId,
          travelDate: todayPk(),
          paymentMethod: 'EasyPaisa',
          transactionId: `EP-MAINT-${Date.now()}`,
          passengers: [{ seatId: '1A', name: 'Test User', cnic: '54400-1234567-1', phone: '0300-1234567' }],
        },
      });
      assert.equal(maintBook.status, 400);

      await api('PUT', `/api/admin/buses/${busId}`, {
        token: superToken,
        body: { maintenanceStatus: 'Operational' },
      });

      // Dependency-safe delete guard on company with buses/schedules -> 409
      const delBusyComp = await api('DELETE', `/api/admin/companies/${compId}`, { token: superToken });
      assert.equal(delBusyComp.status, 409);

      // Company revenue report works
      const rep = await api('GET', `/api/admin/companies/${compId}/report`, { token: superToken });
      assert.equal(rep.status, 200);
      assert.equal(rep.data.company.id, compId);
      assert.equal(rep.data.busesCount, 1);
      assert.equal(rep.data.schedulesCount, 1);
    });

    test('visual seat layout builder, custom pricing, per-seat blocking, overwrite guard, and payment ledger verification', async () => {
      const { token: superToken } = await superLogin();
      const date = todayPk();

      // Create dedicated company, bus, and custom visual layout (right driver, left door, 2x2 with aisle after col 2)
      const comp = (await api('POST', '/api/admin/companies', {
        token: superToken,
        body: { name: 'Khyber VIP Transport', cityHeadquarters: 'Peshawar' },
      })).data.company;

      const bus = (await api('POST', '/api/admin/buses', {
        token: superToken,
        body: {
          companyId: comp.id,
          busName: 'Khyber Gold Liner',
          registrationNumber: 'PEW-4421',
          model: 'Daewoo BH116',
          type: 'VIP Executive',
          arrangement: '2x2',
          rowsCount: 4,
          colsCount: 4,
          driverPosition: 'right',
          doorPosition: 'left',
          from: 'Peshawar',
          to: 'Islamabad',
          price: 2500,
        },
      })).data.bus;

      const layoutId = bus.seatLayoutId;
      const layoutUpdate = await api('PUT', `/api/admin/seat-layouts/${layoutId}`, {
        token: superToken,
        body: {
          busId: bus.id,
          companyId: comp.id,
          name: 'Khyber Gold VIP 4x4',
          arrangement: '2x2',
          rowsCount: 4,
          colsCount: 4,
          aisleAfterCols: [2],
          driverPosition: 'right',
          doorPosition: 'left',
        },
      });
      assert.equal(layoutUpdate.status, 200);
      assert.equal(layoutUpdate.data.layout.driverPosition, 'right');
      assert.equal(layoutUpdate.data.layout.doorPosition, 'left');

      // Mark 1A as Unavailable and customize 1B fareOverride = 3900 (VIP) + 2A as Reserved
      const block1A = await api('PATCH', `/api/admin/seat-layouts/${layoutId}/seats/1A/status`, {
        token: superToken,
        body: { status: 'Unavailable', lockReason: 'Crew rest seat' },
      });
      assert.equal(block1A.status, 200);
      assert.equal(block1A.data.seat.status, 'Unavailable');

      const vip1B = await api('PATCH', `/api/admin/seat-layouts/${layoutId}/seats/1B/status`, {
        token: superToken,
        body: { category: 'VIP', fareOverride: 3900 },
      });
      assert.equal(vip1B.status, 200);
      assert.equal(vip1B.data.seat.fareOverride, 3900);

      const res2A = await api('PATCH', `/api/admin/seat-layouts/${layoutId}/seats/2A/status`, {
        token: superToken,
        body: { status: 'Reserved' },
      });
      assert.equal(res2A.status, 200);

      const sch = (await api('POST', '/api/admin/schedules', {
        token: superToken,
        body: {
          companyId: comp.id,
          busId: bus.id,
          seatLayoutId: layoutId,
          from_city: 'Peshawar',
          to_city: 'Islamabad',
          departure_time: '08:00 AM',
          arrival_time: '10:30 AM',
          ticket_price: 2500,
        },
      })).data.schedule;

      // Public seat map reflects exact builder geometry & seat statuses/fares
      const seatMap = await api('GET', `/api/trips/${sch.schedule_id}/seats?date=${date}`);
      assert.equal(seatMap.status, 200);
      assert.equal(seatMap.data.driver_position, 'right');
      assert.equal(seatMap.data.door_position, 'left');
      assert.deepEqual(seatMap.data.aisle_after_cols, [2]);
      assert.equal(seatMap.data.seats.find((s) => s.seat_id === '1A').seat_status, 'Unavailable');
      assert.equal(seatMap.data.seats.find((s) => s.seat_id === '2A').seat_status, 'Reserved');
      const seat1B = seatMap.data.seats.find((s) => s.seat_id === '1B');
      assert.equal(seat1B.category, 'VIP');
      assert.equal(seat1B.unit_fare, 3900);

      // Booking Unavailable or Reserved seat returns 409
      const bookUnavailable = await api('POST', '/api/bookings/bus', {
        body: {
          scheduleId: sch.schedule_id,
          travelDate: date,
          paymentMethod: 'EasyPaisa',
          transactionId: `EP-UNAV-${Date.now()}`,
          passengers: [{ seatId: '1A', name: 'Blocked Try', cnic: '17301-1234567-1', phone: '0300-5551122' }],
        },
      });
      assert.equal(bookUnavailable.status, 409);

      const bookReserved = await api('POST', '/api/bookings/bus', {
        body: {
          scheduleId: sch.schedule_id,
          travelDate: date,
          paymentMethod: 'EasyPaisa',
          transactionId: `EP-RESV-${Date.now()}`,
          passengers: [{ seatId: '2A', name: 'Reserved Try', cnic: '17301-1234567-1', phone: '0300-5551122' }],
        },
      });
      assert.equal(bookReserved.status, 409);

      // Register customer and book VIP seat 1B (3900) + Standard seat 2B (2500) => total 6400
      const cust = await api('POST', '/api/auth/register', {
        body: {
          name: 'Usman Afridi',
          email: `usman_${Date.now()}@example.com`,
          password: 'Password@123',
          phone: '0312-9008877',
          cnic: '17301-5556667-1',
        },
      });
      assert.equal(cust.status, 201);

      const bookVip = await api('POST', '/api/bookings/bus', {
        token: cust.data.token,
        body: {
          scheduleId: sch.schedule_id,
          travelDate: date,
          paymentMethod: 'Bank Alfalah',
          transactionId: `BAF-VIP-${Date.now()}`,
          passengers: [
            { seatId: '1B', name: 'Usman Afridi', cnic: '17301-5556667-1', phone: '0312-9008877' },
            { seatId: '2B', name: 'Zaid Afridi', cnic: '17301-5556668-3' },
          ],
        },
      });
      assert.equal(bookVip.status, 201);
      assert.equal(bookVip.data.totalAmount, 6400);
      assert.equal(bookVip.data.status, 'Pending Verification');
      assert.equal(bookVip.data.paymentVerified, false);
      assert.equal(bookVip.data.downloadable, false);

      // Bus booking history includes booking & bus cannot be deleted while referenced
      const hist = await api('GET', `/api/admin/buses/${bus.id}/history`, { token: superToken });
      assert.equal(hist.status, 200);
      assert.ok(hist.data.bookings.some((b) => b.id === bookVip.data.bookingRef));
      assert.equal((await api('DELETE', `/api/admin/buses/${bus.id}`, { token: superToken })).status, 409);

      // Ticket download blocked before payment verification
      assert.equal((await api('GET', `/api/tickets/${bookVip.data.bookingRef}/download`, { token: cust.data.token })).status, 403);

      // Admin verifies payment via dedicated Payments Ledger -> booking confirmed & ticket downloadable
      const payList = await api('GET', `/api/admin/payments?companyId=${comp.id}`, { token: superToken });
      assert.equal(payList.status, 200);
      assert.ok(payList.data.payments.some((p) => p.bookingId === bookVip.data.bookingRef && p.status === 'Pending Verification'));

      const verifyPay = await api('PATCH', `/api/admin/payments/${bookVip.data.bookingRef}/verify`, {
        token: superToken,
        body: { paymentStatus: 'Verified', note: 'Bank Alfalah receipt verified' },
      });
      assert.equal(verifyPay.status, 200);
      assert.equal(verifyPay.data.paymentStatus, 'Verified');
      assert.equal(verifyPay.data.bookingStatus, 'Confirmed');

      const dlOk = await api('GET', `/api/tickets/${bookVip.data.bookingRef}/download`, { token: cust.data.token });
      assert.equal(dlOk.status, 200);

      // Layout overwrite guard: changing rows/cols on layout with active bookings requires confirmOverride: true
      const guardBlock = await api('PUT', `/api/admin/seat-layouts/${layoutId}`, {
        token: superToken,
        body: {
          busId: bus.id,
          companyId: comp.id,
          rowsCount: 6,
          colsCount: 4,
          arrangement: '2x2',
        },
      });
      assert.equal(guardBlock.status, 409);
      assert.equal(guardBlock.data.details.requiresConfirmation, true);

      const guardConfirm = await api('PUT', `/api/admin/seat-layouts/${layoutId}`, {
        token: superToken,
        body: {
          busId: bus.id,
          companyId: comp.id,
          rowsCount: 6,
          colsCount: 4,
          arrangement: '2x2',
          confirmOverride: true,
        },
      });
      assert.equal(guardConfirm.status, 200);

      // Concurrent double-booking check on seat 3C
      const race = await Promise.all([1, 2, 3].map((idx) => api('POST', '/api/bookings/bus', {
        body: {
          scheduleId: sch.schedule_id,
          travelDate: date,
          paymentMethod: 'EasyPaisa',
          transactionId: `EP-CONC-${Date.now()}-${idx}`,
          passengers: [{ seatId: '3C', name: `Race Passenger ${idx}`, cnic: `17301-111111${idx}-1`, phone: `0312-111223${idx}` }],
        },
      })));
      assert.deepEqual(race.map((r) => r.status).sort(), [201, 409, 409]);
    });

    test('strict Sub-Admin company isolation, 20-permission enforcement, and anti-escalation controls', async () => {
      const { token: superToken } = await superLogin();

      const companies = (await api('GET', '/api/admin/companies', { token: superToken })).data.companies;
      const comp1 = companies.find((c) => c.id === 'comp-1') || companies[0];
      const comp2 = companies.find((c) => c.id === 'comp-2') || companies[1];
      assert.ok(comp1 && comp2 && comp1.id !== comp2.id);

      // Verify 20-permission catalog
      const permCat = await api('GET', '/api/admin/permissions', { token: superToken });
      assert.equal(permCat.status, 200);
      assert.equal(permCat.data.permissions.length, 20);

      // Create dedicated Sub-Admin assigned ONLY to comp1
      const subEmail = `sub_c1_${Date.now()}@easetraveling.pk`;
      const createdSub = await api('POST', '/api/admin/subadmins', {
        token: superToken,
        body: {
          name: 'Comp1 Operations Manager',
          email: subEmail,
          password: 'SubPassword@123',
          role: 'sub_admin',
          companyIds: [comp1.id],
          terminal: 'Quetta Terminal',
          phone: '0300-8881122',
        },
      });
      assert.equal(createdSub.status, 200);
      const subId = createdSub.data.admin.id;
      assert.deepEqual(createdSub.data.admin.companyIds, [comp1.id]);

      // Create a bus in comp2 as Super Admin to test cross-company isolation
      const comp2Bus = (await api('POST', '/api/admin/buses', {
        token: superToken,
        body: {
          companyId: comp2.id,
          busName: 'Comp2 Secret Coach',
          type: 'Business Class',
          from: 'Karachi',
          to: 'Quetta',
          price: 3600,
        },
      })).data.bus;

      // Sub-Admin logs in
      const subLogin = await api('POST', '/api/admin/login', {
        body: { email: subEmail, password: 'SubPassword@123' },
      });
      assert.equal(subLogin.status, 200);
      const subToken = subLogin.data.token;

      // 1. Sub-Admin sees ONLY comp1 companies/buses and NEVER sees comp2 buses or Super Admin accounts
      const subCompanies = await api('GET', '/api/admin/companies', { token: subToken });
      assert.equal(subCompanies.status, 200);
      assert.ok(subCompanies.data.companies.every((c) => c.id === comp1.id));

      const subBuses = await api('GET', '/api/admin/buses', { token: subToken });
      assert.equal(subBuses.status, 200);
      assert.ok(!subBuses.data.buses.some((b) => b.companyId === comp2.id));

      // By default manage_staff is not granted to sub_admin -> 403; once Super Admin grants manage_staff, sub-admin sees ONLY own-company staff
      assert.equal((await api('GET', '/api/admin/subadmins', { token: subToken })).status, 403);
      await api('PUT', `/api/admin/subadmins/${subId}/permissions`, {
        token: superToken,
        body: { permissions: { ...createdSub.data.admin.permissions, manage_staff: true } },
      });

      const subAdminsList = await api('GET', '/api/admin/subadmins', { token: subToken });
      assert.equal(subAdminsList.status, 200);
      assert.ok(!subAdminsList.data.admins.some((a) => a.role === 'super_admin' || (a.companyIds || []).includes(comp2.id)));

      // 2. Sub-Admin gets 403 trying to edit comp2 bus, update comp2 layout, or create a bus under comp2
      assert.equal((await api('PUT', `/api/admin/buses/${comp2Bus.id}`, { token: subToken, body: { busName: 'Hacked' } })).status, 403);
      assert.equal((await api('GET', `/api/admin/seat-layouts/${comp2Bus.seatLayoutId}`, { token: subToken })).status, 403);
      assert.equal((await api('POST', '/api/admin/buses', {
        token: subToken,
        body: { companyId: comp2.id, busName: 'Cross Co Bus', from: 'Quetta', to: 'Karachi' },
      })).status, 403);

      // 3. Sub-Admin cannot escalate permissions, assign companies, create companies, modify settings, or create bus types
      assert.equal((await api('PUT', `/api/admin/subadmins/${subId}/permissions`, {
        token: subToken,
        body: { permissions: { manage_companies: true } },
      })).status, 403);
      assert.equal((await api('PUT', `/api/admin/subadmins/${subId}/companies`, {
        token: subToken,
        body: { companyIds: [comp1.id, comp2.id] },
      })).status, 403);
      assert.equal((await api('POST', '/api/admin/companies', {
        token: subToken,
        body: { name: 'Unauthorized Co' },
      })).status, 403);
      assert.equal((await api('PUT', '/api/admin/settings', {
        token: subToken,
        body: { platformFee: 999 },
      })).status, 403);
      assert.equal((await api('POST', '/api/admin/bus-types', {
        token: subToken,
        body: { name: 'Unauthorized Type' },
      })).status, 403);

      // 4. Revoking verify_payments & manage_seat_layouts immediately returns 403 on those APIs
      const revokeRes = await api('PUT', `/api/admin/subadmins/${subId}/permissions`, {
        token: superToken,
        body: {
          permissions: {
            ...createdSub.data.admin.permissions,
            verify_payments: false,
            manage_seat_layouts: false,
          },
        },
      });
      assert.equal(revokeRes.status, 200);
      assert.equal(revokeRes.data.permissions.verify_payments, false);
      assert.equal(revokeRes.data.permissions.manage_seat_layouts, false);

      assert.equal((await api('PATCH', '/api/admin/payments/ET-000000/verify', {
        token: subToken,
        body: { paymentStatus: 'Verified' },
      })).status, 403);

      assert.equal((await api('POST', '/api/admin/seat-layouts', {
        token: subToken,
        body: { companyId: comp1.id, name: 'Blocked Layout', rowsCount: 4, colsCount: 4 },
      })).status, 403);
    });
  });
}

describe('Idempotent backfill of Al Munir & Shandar Daiwoo alongside existing operators', () => {
  test('memory store with persisted Mehran Express non-destructively adds Al Munir and Shandar Daiwoo', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'et-seed-test-'));
    const dataFile = path.join(tmpDir, 'dev-data.json');
    fs.writeFileSync(dataFile, JSON.stringify({
      companies: [{
        id: 'comp-mehran-legacy',
        name: 'Mehran Express',
        type: 'Bus Service',
        cityHeadquarters: 'Quetta',
        status: 'Active',
      }],
      schedules: [{
        schedule_id: 'sch-1320',
        operator: 'Mehran Express',
        bus_name: 'Mehran Super AC',
        category: 'Sleeper',
        seat_layout: '2x1',
        bus_type: 'Sleeper Class',
        from_city: 'Quetta',
        to_city: 'Karachi',
        from_terminal: 'Quetta Terminal',
        to_terminal: 'Karachi Terminal',
        departure_time: '09:00 PM',
        arrival_time: '08:00 AM',
        ticket_price: 4800,
        seats_available: 20,
      }],
      bookings: [],
    }));

    const store = createMemoryStore({ file: dataFile });
    const { server } = await createApp({ store });
    await new Promise((r) => server.listen(0, r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const compRes = await fetch(`${baseUrl}/api/companies?type=Bus%20Service`).then((r) => r.json());
      const compNames = compRes.map((c) => c.name);
      assert.ok(compNames.includes('Al Munir'), 'Al Munir must appear in bus companies');
      assert.ok(compNames.includes('Shandar Daiwoo'), 'Shandar Daiwoo must appear in bus companies');
      assert.ok(compNames.includes('Mehran Express'), 'Existing Mehran Express must be preserved');

      const trips = await fetch(`${baseUrl}/api/trips/upcoming`).then((r) => r.json());
      const operators = new Set(trips.map((t) => t.operator));
      assert.ok(operators.has('Al Munir'), 'Al Munir schedules must appear in available buses');
      assert.ok(operators.has('Shandar Daiwoo'), 'Shandar Daiwoo schedules must appear in available buses');
      assert.ok(operators.has('Mehran Express'), 'Existing Mehran Express schedule must remain in available buses');

      const alMunirSeats = await fetch(`${baseUrl}/api/trips/sch-101/seats`);
      assert.equal(alMunirSeats.status, 200);
      const shandarSeats = await fetch(`${baseUrl}/api/trips/sch-103/seats`);
      assert.equal(shandarSeats.status, 200);
    } finally {
      await new Promise((r) => server.close(r));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  if (drivers.length > 1) {
    test('SQL store with pre-existing Mehran Express non-destructively adds Al Munir and Shandar Daiwoo', async () => {
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'et-sql-seed-'));
      const sqliteFile = path.join(tmpDir, 'test.sqlite');
      const sqliteDb = createSqlite(sqliteFile);
      const store = createSqlStore(sqliteDb);
      await store.init();
      await sqliteDb.execute(
        'INSERT INTO companies (id, name, type, city_headquarters, status) VALUES (?, ?, ?, ?, ?)',
        ['comp-mehran-sql', 'Mehran Express', 'Bus Service', 'Quetta', 'Active'],
      );
      await sqliteDb.execute(
        `INSERT INTO schedules (schedule_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['sch-1320', 'Mehran Express', 'Mehran Super AC', 'Sleeper', '2x1', 'Sleeper Class', 'Quetta', 'Karachi', 'Quetta Terminal', 'Karachi Terminal', '09:00 PM', '08:00 AM', 4800, 20, 'Active'],
      );
      await sqliteDb.close();

      const persistedStore = createSqlStore(createSqlite(sqliteFile));
      const { server } = await createApp({ store: persistedStore });
      await new Promise((r) => server.listen(0, r));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      try {
        const compRes = await fetch(`${baseUrl}/api/companies?type=Bus%20Service`).then((r) => r.json());
        const compNames = compRes.map((c) => c.name);
        assert.ok(compNames.includes('Al Munir'), 'Al Munir must appear in SQL bus companies');
        assert.ok(compNames.includes('Shandar Daiwoo'), 'Shandar Daiwoo must appear in SQL bus companies');
        assert.ok(compNames.includes('Mehran Express'), 'Existing Mehran Express must be preserved in SQL');

        const trips = await fetch(`${baseUrl}/api/trips/search?from=Quetta&to=Karachi`).then((r) => r.json());
        const operators = new Set(trips.map((t) => t.operator));
        assert.ok(operators.has('Al Munir'));
        assert.ok(operators.has('Shandar Daiwoo'));
        assert.ok(operators.has('Mehran Express'));
      } finally {
        await new Promise((r) => server.close(r));
        await persistedStore.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  }
});

