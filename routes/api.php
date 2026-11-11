<?php
/**
 * Ease Travels - PHP REST API Router
 * Dispatches HTTP requests to appropriate Controllers
 */

use App\Controllers\AuthController;
use App\Controllers\UserController;
use App\Controllers\BusController;
use App\Controllers\CarController;
use App\Controllers\BookingController;
use App\Controllers\PaymentController;
use App\Controllers\NotificationController;
use App\Controllers\AdminController;
use App\Controllers\AIController;
use App\Helpers\ResponseHelper;
use App\Config\Database;

class Router {
    private string $method;
    private string $uri;

    public function __construct() {
        $this->method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        
        $rawUri = $_SERVER['REQUEST_URI'] ?? '/';
        $path = parse_url($rawUri, PHP_URL_PATH);
        
        // Robust normalization for XAMPP subfolders (e.g. /easytravel/api/... -> /api/...)
        $apiPos = strpos($path, '/api/');
        if ($apiPos !== false) {
            $this->uri = substr($path, $apiPos);
        } else {
            $scriptName = dirname($_SERVER['SCRIPT_NAME'] ?? '');
            if ($scriptName !== '/' && $scriptName !== '\\' && str_starts_with($path, $scriptName)) {
                $path = substr($path, strlen($scriptName));
            }
            $this->uri = '/' . trim($path, '/');
        }
    }

    public function dispatch(): void {
        $m = $this->method;
        $u = $this->uri;

        // Health check endpoint
        if ($m === 'GET' && ($u === '/api/health' || $u === '/health')) {
            $connected = Database::isConnected();
            ResponseHelper::json([
                'status' => $connected ? 'ok' : 'database-error',
                'uptime' => time(),
                'database' => [
                    'driver' => 'mysql',
                    'connected' => $connected,
                    'server' => 'Core PHP 8.2+ PDO'
                ]
            ], 200);
        }

        // Meta information
        if ($m === 'GET' && $u === '/api/meta') {
            (new PaymentController())->methods();
        }

        // ------------------ Customer Authentication ------------------
        if ($m === 'POST' && $u === '/api/auth/register') {
            (new AuthController())->register();
        }
        if ($m === 'POST' && $u === '/api/auth/login') {
            (new AuthController())->login();
        }
        if ($m === 'POST' && $u === '/api/auth/logout') {
            (new AuthController())->logout();
        }
        if ($m === 'GET' && $u === '/api/auth/me') {
            (new AuthController())->me();
        }

        // ------------------ Customer Profile & Account ------------------
        if ($m === 'GET' && $u === '/api/user/profile') {
            (new UserController())->profile();
        }
        if (($m === 'PUT' || $m === 'POST') && $u === '/api/user/profile') {
            (new UserController())->updateProfile();
        }
        if (($m === 'PUT' || $m === 'POST') && $u === '/api/user/password') {
            (new UserController())->updatePassword();
        }

        // ------------------ Bus & Schedules ------------------
        if ($m === 'GET' && $u === '/api/routes/popular') {
            (new BusController())->popularRoutes();
        }
        if ($m === 'GET' && $u === '/api/trips/search') {
            (new BusController())->searchTrips();
        }
        if ($m === 'GET' && $u === '/api/trips/upcoming') {
            (new BusController())->upcomingTrips();
        }

        // Seat selection & locks
        if ($m === 'GET' && preg_match('#^/api/trips/([^/]+)/seats$#', $u, $matches)) {
            (new BusController())->tripSeats($matches[1]);
        }
        if ($m === 'POST' && preg_match('#^/api/trips/([^/]+)/seats/([^/]+)/lock$#', $u, $matches)) {
            (new BusController())->lockSeat($matches[1], $matches[2]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/trips/([^/]+)/seats/([^/]+)/lock$#', $u, $matches)) {
            (new BusController())->unlockSeat($matches[1], $matches[2]);
        }

        // Legacy / direct bus endpoints
        if ($m === 'GET' && $u === '/api/buses') {
            (new BusController())->searchTrips();
        }
        if ($m === 'GET' && preg_match('#^/api/buses/([^/]+)/seats$#', $u, $matches)) {
            (new BusController())->tripSeats($matches[1]);
        }

        // ------------------ 2D Cars ------------------
        if ($m === 'GET' && ($u === '/api/cars' || $u === '/api/cars/seats' || $u === '/api/cars/operators')) {
            (new CarController())->listCars();
        }
        if ($m === 'POST' && ($u === '/api/cars/book' || $u === '/api/car-bookings')) {
            (new CarController())->bookCar();
        }

        // ------------------ Bookings ------------------
        if ($m === 'POST' && ($u === '/api/bookings/bus' || $u === '/api/bus-bookings')) {
            (new BookingController())->bookBus();
        }
        if ($m === 'GET' && $u === '/api/bookings/find') {
            (new BookingController())->findBookings();
        }
        if ($m === 'GET' && $u === '/api/bookings/mine') {
            (new BookingController())->mineBookings();
        }
        if ($m === 'POST' && $u === '/api/bookings/cancel') {
            (new BookingController())->cancelTicket();
        }
        if ($m === 'GET' && $u === '/api/bookings/track') {
            (new BookingController())->trackBooking();
        }
        if (($m === 'PATCH' || $m === 'POST') && preg_match('#^/api/bookings/([^/]+)/cancel$#', $u, $matches)) {
            (new BookingController())->cancelTicket();
        }

        // ------------------ Contact & Support ------------------
        if ($m === 'POST' && $u === '/api/contact') {
            (new NotificationController())->contact();
        }

        // ------------------ Groq AI Services ------------------
        if ($m === 'POST' && $u === '/api/ai/chat') {
            (new AIController())->chat();
        }
        if ($m === 'POST' && $u === '/api/ai/search') {
            (new AIController())->search();
        }
        if ($m === 'GET' && $u === '/api/ai/insights') {
            (new AIController())->insights();
        }

        // ------------------ Admin Management ------------------
        if ($m === 'POST' && $u === '/api/admin/login') {
            (new AdminController())->login();
        }
        if ($m === 'GET' && $u === '/api/admin/me') {
            (new AdminController())->me();
        }
        if ($m === 'GET' && $u === '/api/admin/stats') {
            (new AdminController())->stats();
        }
        if ($m === 'GET' && $u === '/api/admin/bookings') {
            (new AdminController())->bookings();
        }
        if ($m === 'GET' && $u === '/api/admin/routes') {
            (new AdminController())->routes();
        }
        if (($m === 'PATCH' || $m === 'POST') && preg_match('#^/api/admin/bookings/([^/]+)/cancel$#', $u, $matches)) {
            (new AdminController())->cancelBooking($matches[1]);
        }

        // Admin Sub-Admins CRUD
        if ($m === 'GET' && ($u === '/api/admin/subadmins' || $u === '/api/admin/sub-admins')) {
            (new AdminController())->listSubAdmins();
        }
        if ($m === 'POST' && ($u === '/api/admin/subadmins' || $u === '/api/admin/sub-admins')) {
            (new AdminController())->createSubAdmin();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/sub(?:-|)admins/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateSubAdmin($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/sub(?:-|)admins/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteSubAdmin($matches[1]);
        }

        // Admin Companies CRUD
        if ($m === 'GET' && $u === '/api/admin/companies') {
            (new AdminController())->listCompanies();
        }
        if ($m === 'POST' && $u === '/api/admin/companies') {
            (new AdminController())->createCompany();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/companies/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateCompany($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/companies/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteCompany($matches[1]);
        }

        // Admin Terminals CRUD
        if ($m === 'GET' && $u === '/api/admin/terminals') {
            (new AdminController())->listTerminals();
        }
        if ($m === 'POST' && $u === '/api/admin/terminals') {
            (new AdminController())->createTerminal();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/terminals/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateTerminal($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/terminals/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteTerminal($matches[1]);
        }

        // Admin Buses Fleet CRUD
        if ($m === 'GET' && $u === '/api/admin/buses') {
            (new AdminController())->listBuses();
        }
        if ($m === 'POST' && $u === '/api/admin/buses') {
            (new AdminController())->createBus();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/buses/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateBus($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/buses/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteBus($matches[1]);
        }

        // Admin Schedules CRUD
        if ($m === 'GET' && $u === '/api/admin/schedules') {
            (new AdminController())->listSchedules();
        }
        if ($m === 'POST' && $u === '/api/admin/schedules') {
            (new AdminController())->createSchedule();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/schedules/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateSchedule($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/schedules/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteSchedule($matches[1]);
        }

        // Admin 2D Cars CRUD
        if ($m === 'GET' && $u === '/api/admin/cars') {
            (new AdminController())->listCars();
        }
        if ($m === 'POST' && $u === '/api/admin/cars') {
            (new AdminController())->createCar();
        }
        if (($m === 'PUT' || $m === 'POST') && preg_match('#^/api/admin/cars/([^/]+)$#', $u, $matches)) {
            (new AdminController())->updateCar($matches[1]);
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/cars/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteCar($matches[1]);
        }

        // Admin Messages
        if ($m === 'GET' && $u === '/api/admin/messages') {
            (new AdminController())->listMessages();
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/messages/([^/]+)$#', $u, $matches)) {
            (new AdminController())->deleteMessage($matches[1]);
        }

        // Admin Users CRUD
        if ($m === 'GET' && $u === '/api/admin/users') {
            (new UserController())->listUsers();
        }
        if ($m === 'DELETE' && preg_match('#^/api/admin/users/([^/]+)$#', $u, $matches)) {
            (new UserController())->deleteUser($matches[1]);
        }

        // 404 Endpoint not found
        ResponseHelper::error("API Endpoint '{$m} {$u}' not found", 404);
    }
}
