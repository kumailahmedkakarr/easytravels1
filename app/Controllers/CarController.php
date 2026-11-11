<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Middleware\AuthMiddleware;
use App\Validators\Validator;
use PDO;

class CarController {
    public function listCars(): void {
        $db = Database::getConnection();
        $stmt = $db->query("SELECT * FROM cars WHERE available = 1 ORDER BY daily_rate ASC");
        $cars = $stmt->fetchAll();

        $start = $_GET['start'] ?? null;
        $end = $_GET['end'] ?? null;

        $formatted = array_map(function ($car) use ($start, $end) {
            $car['features'] = is_string($car['features']) ? json_decode($car['features'], true) : $car['features'];
            $car['available'] = (bool)$car['available'];
            $car['rental_start'] = $start;
            $car['rental_end'] = $end;
            return $car;
        }, $cars);

        ResponseHelper::json($formatted, 200);
    }

    public function bookCar(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['carId', 'startDate', 'endDate']);

        $carId = trim($input['carId']);
        $startDate = trim($input['startDate']);
        $endDate = trim($input['endDate']);
        $paymentMethod = $input['paymentMethod'] ?? 'Cash';
        $transactionId = $input['transactionId'] ?? null;

        $start = strtotime($startDate);
        $end = strtotime($endDate);

        if (!$start || !$end || $end < $start) {
            ResponseHelper::error('Invalid rental date range', 400);
        }

        $days = max(1, (int)ceil(($end - $start) / 86400));

        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT * FROM cars WHERE car_id = ?');
        $stmt->execute([$carId]);
        $car = $stmt->fetch();

        if (!$car) {
            ResponseHelper::error('Selected car not found', 404);
        }

        $totalAmount = $days * (int)$car['daily_rate'];
        $bookingRef = 'CAR-' . random_int(100000, 999999);
        $authUser = AuthMiddleware::getAuthenticatedUser();

        $leadName = $authUser ? $authUser['name'] : 'Valued Customer';
        $leadCnic = $authUser ? $authUser['cnic'] : '00000-0000000-0';
        $leadPhone = $authUser ? $authUser['phone'] : '0300-1234567';
        $userEmail = $authUser ? $authUser['email'] : 'guest@easetraveling.pk';

        $seats = [$car['model']];
        $passengers = [
            ['name' => $leadName, 'cnic' => $leadCnic, 'phone' => $leadPhone]
        ];

        Database::beginTransaction();
        try {
            $ins = $db->prepare("
                INSERT INTO bookings (
                    id, ticket_number, booking_type, status, operator_id, operator_name,
                    from_city, to_city, travel_date, departure_time, class_label,
                    contact_name, contact_cnic, contact_phone, phone_key, current_city,
                    seats, passengers, payment_method, transaction_id,
                    base_amount, service_fee, total_amount, user_id, user_email, created_at
                ) VALUES (
                    ?, ?, 'car', 'Confirmed', 'car-rental-2d', 'EaseTraveling 2D Car Rental',
                    'Quetta', 'Karachi', ?, '09:00 AM', ?,
                    ?, ?, ?, ?, 'Quetta',
                    ?, ?, ?, ?,
                    ?, 0, ?, ?, ?, NOW()
                )
            ");

            $ins->execute([
                $bookingRef,
                $bookingRef,
                $startDate,
                $car['model'],
                $leadName,
                $leadCnic,
                $leadPhone,
                preg_replace('/\D/', '', $leadPhone),
                json_encode($seats),
                json_encode($passengers),
                $paymentMethod,
                $transactionId,
                $totalAmount,
                $totalAmount,
                $authUser['id'] ?? null,
                $userEmail
            ]);

            // Save payment audit record
            $payId = 'pay-' . bin2hex(random_bytes(6));
            $payStmt = $db->prepare('INSERT INTO payments (id, booking_id, method, transaction_ref, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())');
            $payStmt->execute([$payId, $bookingRef, $paymentMethod, $transactionId, $totalAmount, 'Completed']);

            Database::commit();
        } catch (\Throwable $e) {
            Database::rollback();
            ResponseHelper::error('Failed to create car booking: ' . $e->getMessage(), 500);
        }

        ResponseHelper::json([
            'bookingRef' => $bookingRef,
            'days' => $days,
            'totalAmount' => $totalAmount,
            'carModel' => $car['model'],
            'startDate' => $startDate,
            'endDate' => $endDate,
            'paymentMethod' => $paymentMethod,
        ], 201, 'Car rented successfully', true);
    }
}
