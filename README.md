# Ease Travels · Complete PHP 8.2+ & MySQL 8 Migration

An intercity bus ticketing and 2D car rental platform connecting major cities across Pakistan (Quetta, Karachi, Lahore, Islamabad, Multan, Faisalabad, and beyond).

---

## 1. Project Overview & Architecture

This repository contains the complete migration of **Ease Travels** to **Core PHP 8.2+ and MySQL 8.0+** using standard **PDO** (PHP Data Objects).

### Key Architectural Highlights
- **Zero Heavy Framework Overhead**: Built with clean, modern Core PHP (strict types, object-oriented controllers, PSR-4 compliant autoloading).
- **Relational Integrity**: Complete MySQL 8 database schema with foreign keys, composite unique constraints for duplicate seat prevention, indexes, and ACID transactions for seat reservations.
- **RESTful API**: Standardized JSON API endpoints with consistent response structures (`success`, `message`, `data`).
- **Role-Based Access Control (RBAC)**: Super Admin (full system access) and Sub-Admins (company/terminal managers scoped to specific operators like Al Munir or Shandar Daiwoo).
- **Seat Locking & Concurrency Protection**: 10-minute temporary seat hold system and pessimistic row locking (`FOR UPDATE`) during booking.
- **Frontend Preservation**: Preserves the responsive single-page portal, interactive seat maps (berths and reclining chairs), and the admin panel.

---

## 2. Directory Structure

```text
easytravel/
│
├── app/
│   ├── Config/
│   │   └── Database.php          # Singleton PDO connection & transaction helpers
│   ├── Controllers/
│   │   ├── AdminController.php   # Admin dashboard, stats, CRUD operations
│   │   ├── AuthController.php    # Customer registration, login, JWT/token issuance
│   │   ├── BookingController.php # Bus ticket reservations, tracking, cancellations
│   │   ├── BusController.php     # Popular routes, trip search, seat map & 10-min locking
│   │   ├── CarController.php     # 2D car listings and rental booking
│   │   ├── NotificationController.php # Customer contact messages and support
│   │   ├── PaymentController.php # Payment methods, audit logging & verification
│   │   └── UserController.php    # Profile view/update, password change, user administration
│   ├── Helpers/
│   │   └── ResponseHelper.php    # Standardized JSON response handler
│   ├── Middleware/
│   │   ├── AdminMiddleware.php   # Admin RBAC token verification
│   │   ├── AuthMiddleware.php    # Customer authentication token verification
│   │   └── CorsMiddleware.php    # CORS header handler
│   └── Validators/
│       └── Validator.php         # CNIC (XXXXX-XXXXXXX-X), email, phone, input sanitation
│
├── config/
│   └── config.php                # Environment loader and app configuration
│
├── database/
│   ├── schema.sql                # Complete MySQL 8 schema (tables, foreign keys, indexes)
│   └── seed.sql                  # Safe initial seed data (companies, terminals, routes, schedules, cars)
│
├── public/
│   ├── index.php                 # Front controller and router entry point
│   ├── .htaccess                 # Apache URL rewriting & security headers
│   ├── app.js                    # Customer frontend SPA controller
│   ├── style.css                 # Frontend styling
│   ├── assets/                   # Images and branding assets
│   └── robots.txt                # Search engine crawler policies
│
├── admin/
│   ├── index.html                # Terminal & Super Admin portal
│   └── admin.js                  # Admin management application
│
├── routes/
│   └── api.php                   # Full REST API router dispatch table
│
├── storage/
│   └── logs/                     # System logs
│
├── .env.example                  # Environment template
├── .htaccess                     # Root rewrite to public directory
└── README.md                     # Installation & documentation
```

---

## 3. Database Architecture (MySQL 8)

The schema in `database/schema.sql` defines 13 relational tables:

1. **`admins`**: Administrator accounts with roles (`super_admin`, `sub_admin`, `terminal_operator`), scoped to company and terminal.
2. **`users`**: Registered customers with verified CNIC (`12345-1234567-1`), email, and phone.
3. **`companies`**: Transport companies (Al Munir, Shandar Daiwoo, Faisal Movers, Daewoo Express, AZ Movers, etc.).
4. **`terminals`**: Physical departure and arrival terminals across Pakistani cities.
5. **`buses`**: Fleet catalog with route origins, destinations, classes, and fare brackets.
6. **`schedules`**: Live departure schedules with seat layout (`2x1` or `2x2`), category (`Sleeper` or `Seater`), departure/arrival times, and fares.
7. **`cars`**: 2D car rentals with daily rates, seating capacity, and features.
8. **`bookings`**: Master booking records (bus tickets and 2D car rentals) with passenger snapshots, payment records, and cancellation status.
9. **`booking_seats`**: Individual booked seats keyed by `slot_key` + `seat` as a composite primary key to guarantee no two passengers can book the same seat.
10. **`seat_locks`**: 10-minute temporary holds while passengers complete payment.
11. **`payments`**: Payment transaction logs (EasyPaisa, JazzCash, Bank Transfer, Cash).
12. **`messages`**: Customer inquiries from the contact form.
13. **`popular_routes`**: Featured routes displayed on the homepage.
14. **`settings`**: Dynamic system configuration key-values.

---

## 4. XAMPP Local Installation Guide

### Prerequisites
- [XAMPP for Windows / macOS / Linux](https://www.apachefriends.org/) with **PHP 8.2+** and **MySQL 8.0+** (or MariaDB 10.4+).

### Step 1: Place Files in `htdocs`
Copy or extract this project into your XAMPP web root directory:
```text
C:\xampp\htdocs\easytravel\
```

Verify that the following path exists:
```text
C:\xampp\htdocs\easytravel\public\index.php
```

### Step 2: Start Apache and MySQL
1. Open the **XAMPP Control Panel**.
2. Click **Start** next to **Apache**.
3. Click **Start** next to **MySQL**.

### Step 3: Create & Import Database via phpMyAdmin
1. Open your browser and navigate to:
   ```text
   http://localhost/phpmyadmin/
   ```
2. Click **Databases** tab.
3. In **Create database**, enter `easetraveling_db` and select `utf8mb4_unicode_ci` collation. Click **Create**.
4. Select `easetraveling_db` in the left sidebar.
5. Click the **Import** tab.
6. Click **Choose File** and select `C:\xampp\htdocs\easytravel\database\schema.sql`. Click **Import**.
7. Repeat the import step for `C:\xampp\htdocs\easytravel\database\seed.sql`.

*Alternatively via command line:*
```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS easytraveling_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p easytraveling_db < database/schema.sql
mysql -u root -p easytraveling_db < database/seed.sql
```

### Step 4: Configure Environment Variables
Copy `.env.example` to `.env` in the project root:
```bash
copy .env.example .env
```
Ensure database credentials match your local MySQL (default XAMPP user is `root` with empty password):
```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=easetraveling_db
DB_USERNAME=root
DB_PASSWORD=
APP_URL=http://localhost/easytravel
```

### Step 5: Enable Apache `mod_rewrite`
1. In XAMPP Control Panel, click **Config** next to Apache -> `httpd.conf`.
2. Ensure the following line is uncommented (no `#` in front):
   ```apache
   LoadModule rewrite_module modules/mod_rewrite.so
   ```
3. Ensure `AllowOverride All` is set for `<Directory "C:/xampp/htdocs">`.
4. Restart Apache.

### Step 6: Test Local Installation
Open your browser:
- **Customer Portal**: `http://localhost/easytravel/`
- **Admin & Terminal Portal**: `http://localhost/easytravel/secret-admin/` or `http://localhost/easytravel/admin/`
- **API Health Check**: `http://localhost/easytravel/api/health`

---

## 5. Default Credentials

### System Administrators
- **Super Admin**: `admin@easetraveling.pk` / `Admin@12345` (Full system authority)
- **Sub-Admin (Al Munir)**: `quetta.admin@almunir.pk` / `Terminal@123`
- **Sub-Admin (Shandar)**: `karachi.admin@shandardaiwoo.pk` / `Terminal@123`

### Demo Customer
- **Customer**: `ahmed@easetraveling.pk` / `Pakistan@123`

---

## 6. API Reference

All responses return standard HTTP status codes and JSON:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```

### Customer Authentication
- `POST /api/auth/register` — Register a customer with CNIC, phone, email, and password.
- `POST /api/auth/login` — Sign in and receive a secure Bearer token.
- `POST /api/auth/logout` — Invalidate user session.
- `GET /api/auth/me` — Get authenticated user details.

### Customer Account
- `GET /api/user/profile` — Fetch user profile.
- `PUT /api/user/profile` — Update name, phone, address, and city.
- `PUT /api/user/password` — Change password with current password verification.

### Bus & Schedules
- `GET /api/routes/popular` — List featured routes with fares and operator cards.
- `GET /api/trips/search?from=Quetta&to=Karachi&category=Sleeper` — Live schedule search.
- `GET /api/trips/upcoming` — List all active schedules.
- `GET /api/trips/{scheduleId}/seats` — Real-time seat status (`Available`, `Booked`, `Held`, `Mine`).
- `POST /api/trips/{scheduleId}/seats/{seatId}/lock` — Lock seat for 10 minutes.
- `DELETE /api/trips/{scheduleId}/seats/{seatId}/lock` — Release locked seat.

### 2D Cars
- `GET /api/cars` — List available 2D rental cars and daily rates.
- `POST /api/cars/book` — Reserve a 2D chauffeured car.

### Bookings & Tracking
- `POST /api/bookings/bus` — Confirm bus booking with passenger CNICs and seat selection.
- `GET /api/bookings/find?reference=ET-123456&email=user@example.com` — Find booking.
- `GET /api/bookings/mine` — Customer booking history.
- `POST /api/bookings/cancel` — Cancel booking with 10% cancellation fee deduction and instant seat release.
- `GET /api/bookings/track?number=ET-123456&phone=03001234567` — Track booking status.

### Admin Management (`Authorization: Bearer <ADMIN_TOKEN>`)
- `POST /api/admin/login` — Administrator sign-in.
- `GET /api/admin/stats` — Revenue metrics, today's bookings, active fleet, 7-day revenue chart.
- `GET /api/admin/bookings` — Filterable passenger list.
- `PATCH /api/admin/bookings/{id}/cancel` — Cancel booking and release seats.
- `GET|POST /api/admin/companies` & `PUT|DELETE /api/admin/companies/{id}` — Manage operators.
- `GET|POST /api/admin/terminals` & `PUT|DELETE /api/admin/terminals/{id}` — Manage stations.
- `GET|POST /api/admin/buses` & `PUT|DELETE /api/admin/buses/{id}` — Manage bus fleet.
- `GET|POST /api/admin/schedules` & `PUT|DELETE /api/admin/schedules/{id}` — Manage departures.
- `GET|POST /api/admin/cars` & `PUT|DELETE /api/admin/cars/{id}` — Manage 2D car fleet.
- `GET|DELETE /api/admin/messages/{id}` — Contact message inbox.
- `GET|POST /api/admin/subadmins` & `PUT|DELETE /api/admin/subadmins/{id}` — Terminal manager staff accounts.
- `GET|DELETE /api/admin/users/{id}` — Customer management.

### Groq AI Intelligence (`/api/ai/*`)
- `POST /api/ai/chat` — Contextual travel assistant answering route inquiries, sleeper vs seater layout differences, and baggage rules using Groq Llama 3 (`llama-3.3-70b-versatile`). Includes deterministic fallback for high-reliability offline environments.
- `POST /api/ai/search` — Natural Language travel search query parser converting plain Pakistani sentences (e.g., *"Find sleeper bus from Quetta to Karachi tomorrow evening"*) into structured filter parameters.
- `GET /api/ai/insights` — Admin AI intelligence generating executive fleet summaries, route demand analysis, and schedule recommendations.

---

## 7. HCI (Human-Computer Interaction) & UI/UX Upgrades

1. **Eliminated Repetitive Notification Glitch**: Replaced naive global `fetch` interceptor toasts with a deduplicated `Notify` manager. Suppresses duplicate messages within 3 seconds, limits simultaneous toasts to 3, and strips raw Apache/PHP HTML stack dumps.
2. **Silent Background Pre-fetching**: Background catalog fetches (`/api/routes/popular`, `/api/trips/upcoming`, `/api/cars`) now execute with `silent = true` to prevent false error notifications if the server is starting or network pauses.
3. **Multi-Step Checkout Stepper**: Visual progress indicator (`1. Search` &rarr; `2. Select Seats` &rarr; `3. Passenger & Pay` &rarr; `4. E-Ticket Ready`) across all reservation screens.
4. **City Swap Control**: One-click bidirectional city swap button (`⇄`) with smooth 180° rotation feedback between departure and arrival selectors.
5. **Pakistani CNIC Auto-Masking**: Live formatting mask (`XXXXX-XXXXXXX-X`) for Pakistani national identity cards in customer registration and passenger manifests.
6. **Floating AI Assistant & Quick Prompt Chips**: Accessible FAB button and responsive chat modal with prompt suggestions for bus routes, luggage limits, and cancellation policies.

---

## 7. Security Features

1. **Password Security**: Passwords are saved using standard `password_hash($password, PASSWORD_BCRYPT)` and verified using `password_verify()`.
2. **SQL Injection Prevention**: All queries use PDO prepared statements with parameterized values (`?`).
3. **Double Booking Guard**: Atomic database transactions (`beginTransaction()`, `commit()`, `rollBack()`) combined with composite primary keys (`slot_key`, `seat`) in `booking_seats` and pessimistic row locks (`SELECT ... FOR UPDATE`).
4. **Input Validation**: Strict validation for Pakistani CNIC formatting (`^\d{5}-\d{7}-\d$`), email format, and phone numbers.
5. **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `X-XSS-Protection`.

---

## 8. Production Deployment Guide

### Linux / Apache / cPanel
1. Upload project files to your server (e.g., `/home/username/public_html/easytravel/`).
2. Point your domain or subdomain DocumentRoot to the `public/` directory (e.g., `/home/username/public_html/easytravel/public`).
3. In cPanel MySQL Databases:
   - Create a database `yourdomain_easetravel`.
   - Create a database user and grant `ALL PRIVILEGES`.
   - Import `database/schema.sql` and `database/seed.sql` using phpMyAdmin.
4. Create `.env` in the project root:
   ```ini
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://yourdomain.com
   DB_HOST=127.0.0.1
   DB_DATABASE=yourdomain_easetravel
   DB_USERNAME=yourdomain_dbuser
   DB_PASSWORD=YourStrongDatabasePassword123!
   AUTH_SECRET=YourGeneratedRandom64CharacterSecretKeyHere
   ```
5. Ensure write permissions for log files:
   ```bash
   chmod -R 775 storage/logs
   ```
6. Ensure SSL (HTTPS) certificate is active.
