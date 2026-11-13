<?php
declare(strict_types=1);

/**
 * EasyTravel PHP 8.2+ Front Controller & JSON Router Reference
 */

require_once __DIR__ . '/Config/Database.php';
require_once __DIR__ . '/Controllers/BusBookingController.php';
require_once __DIR__ . '/Controllers/CarBookingController.php';
require_once __DIR__ . '/Controllers/PaymentController.php';
require_once __DIR__ . '/Controllers/AdminController.php';

use EasyTravel\Controllers\AdminController;
use EasyTravel\Controllers\BusBookingController;
use EasyTravel\Controllers\CarBookingController;
use EasyTravel\Controllers\PaymentController;

header('Content-Type: application/json; charset=utf-8');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$body = json_decode((string)file_get_contents('php://input'), true) ?: [];

$respond = static function (array $data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if ($method === 'GET' && $path === '/api/payment-accounts') {
    $respond((new PaymentController())->accounts());
}

if ($method === 'GET' && $path === '/api/trips/upcoming') {
    $respond((new BusBookingController())->listSchedules($_GET['from'] ?? '', $_GET['to'] ?? '', $_GET['category'] ?? ''));
}

if ($method === 'POST' && $path === '/api/bookings/bus') {
    $res = (new BusBookingController())->createBooking($body);
    $respond($res, (int)($res['status'] ?? 201));
}

if ($method === 'GET' && $path === '/api/cars') {
    $respond((new CarBookingController())->listCars());
}

if ($method === 'POST' && $path === '/api/cars/book') {
    $res = (new CarBookingController())->createBooking($body);
    $respond($res, (int)($res['status'] ?? 201));
}

if ($method === 'PATCH' && preg_match('#^/api/admin/bookings/([^/]+)/status$#', $path, $m)) {
    $res = (new AdminController())->updateBookingStatus($m[1], (string)($body['status'] ?? ''));
    $respond($res, (int)($res['status'] ?? 200));
}

if ($method === 'DELETE' && preg_match('#^/api/admin/bookings/([^/]+)$#', $path, $m)) {
    $res = (new AdminController())->deleteBooking($m[1]);
    $respond($res, (int)($res['status'] ?? 200));
}

$respond(['error' => 'Endpoint not found'], 404);
