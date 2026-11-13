# EasyTravel · Travel Easy. Reach Anywhere.

A bilingual (**English & اردو RTL**), responsive intercity Bus and 2D Car transport booking platform built for Pakistani intercity travel (`Quetta ⇄ Khuzdar ⇄ Karachi` and `Quetta ⇄ Sukkur`).

---

## 1. Key Features Implemented

### Bus Booking System
- **Corridor**: `Quetta → Khuzdar → Karachi` (and reverse).
- **Bus Types**: `Business Class` (`PKR 3,500`, 2x2 reclining seats) and `Sleeper Bus` (`PKR 4,500`, 2x1 berths).
- **Departure Times**: Morning `07:30 AM` and Evening `04:30 PM`.
- **Onboard Facilities**: LED TV, Air Conditioning (AC), Mobile Charging Ports, Meal Service, and Luggage Facility.
- **Interactive Booking**: Select bus type, departure time, travel date, live seat map, passenger CNIC/contact details, and view E-Ticket confirmation.

### 2D Car Booking System
- **Available Models**: `Toyota Corolla GLi`, `Toyota Corolla Grande`, and `Toyota Fielder` (**4 passengers** capacity).
- **Schedule Policy**: Departure time is not fixed — the journey is scheduled once the vehicle is fully booked.
- **Luggage Allowance**: One luggage item per passenger.
- **Exact PKR Fares**:
  - **Quetta ⇄ Khuzdar**: Front Seat `PKR 8,500` · Back Seat `PKR 7,500` · Complete Car `PKR 30,000`
  - **Quetta ⇄ Sukkur**: Front Seat `PKR 11,000` · Back Seat `PKR 10,000` · Complete Car `PKR 40,000`
- **Live Reserved Seat Blocking**: Interactive 2D 4-seat cabin blocks already reserved seats via `/api/cars/booked-seats`.

### Pakistan Payment Verification Workflow
- **EasyPaisa Account**: `03363739610` (with one-click copy).
- **Bank Alfalah Account**: `00601004849348` (with one-click copy).
- **Strict Verification Policy**: Submitting a transaction reference sets the booking status to **`Pending Verification`** — bookings are never automatically marked paid until an administrator approves or rejects the payment in the Admin Portal.

### Bilingual Language Support (`EN` / `اردو`)
- Default language: **English** (`LTR`).
- Instant switch to **Urdu (`اردو`)** switches `<html dir="rtl" lang="ur">` with `Noto Nastaliq Urdu` / `Noto Sans Arabic`, translating navigation, bus & car booking forms, facilities, seat statuses, payment instructions, buttons, toasts, and footer.

### Admin & Terminal Management Panel (`/secret-admin/`)
- **Booking & Payment Verification**: Filter across all 7 statuses (`Pending Verification`, `Confirmed`, `Rejected`, `Cancelled`, `Pending`, `Payment Pending`, `Completed`), inspect submitted payment references, **Approve**, **Reject**, **Cancel**, **Delete**, and export CSV manifests.
- **Fleet & Operations**: Manage companies, terminals, buses, trip schedules, 2D cars (live availability syncs to customer portal), sub-admins, and contact messages.

---

## 2. Runtime & Vercel Compatibility Note

| Folder | Purpose | Deployment Runtime |
|---|---|---|
| `/api/index.js` & `/server/` | Node.js HTTP & REST API server serving `/public/` & `/secret-admin/` | **Vercel Serverless (`vercel.json`)** and local `npm start` (Port `3000`). Supports MySQL (`mysql2`), PostgreSQL (`pg`), SQLite, or in-memory demo store. |
| `/php/` | Organized **Core PHP 8.2+ & PDO** reference backend (`Config/Database.php`, `Controllers/*`, `index.php`) | **Apache / Nginx + PHP 8.2+ + MySQL 8** (e.g., cPanel, XAMPP, VPS). Not executed natively by Vercel's default Node.js runtime unless configured with a community PHP runtime (`vercel-php`). |

---

## 3. Running Locally (Node.js)

```bash
npm install
npm test
npm start
```

- **Customer Portal**: `http://localhost:3000/`
- **Admin Panel**: `http://localhost:3000/secret-admin/`
  - **Super Admin**: `admin@easetraveling.pk` / `Admin@12345`
  - **Sub-Admin (Al Munir)**: `almunir.quetta@easetraveling.pk` / `Terminal@123`
  - **Sub-Admin (Shandar)**: `shandar.karachi@easetraveling.pk` / `Terminal@123`
- **Demo Customer**: `ahmed@easetraveling.pk` / `Pakistan@123`
