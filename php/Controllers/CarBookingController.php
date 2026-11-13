<?php
declare(strict_types=1);

namespace EasyTravel\Controllers;

use EasyTravel\Config\Database;
use Throwable;

/**
 * EasyTravel 2D Car Booking Controller
 * Models: Toyota Corolla GLi, Toyota Corolla Grande, Toyota Fielder
 * Capacity: 4 passengers (One luggage item per passenger)
 * Departure: Not fixed — scheduled once vehicle is fully booked
 */
final class CarBookingController
{
    public const CAR_FARES = [
        'Khuzdar' => ['front' => 8500, 'back' => 7500, 'complete' => 30000],
        'Sukkur'  => ['front' => 11000, 'back' => 10000, 'complete' => 40000],
    ];

    public static function calculateFare(string $routeCity, array $seats, bool $completeCar = false): int
    {
        $table = self::CAR_FARES[$routeCity] ?? self::CAR_FARES['Khuzdar'];
        if ($completeCar || count($seats) === 4) {
            return $table['complete'];
        }
        $total = 0;
        foreach ($seats as $seatNum) {
            $total += ((int)$seatNum === 1) ? $table['front'] : $table['back'];
        }
        return $total;
    }

    public function listCars(): array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->query('SELECT * FROM cars WHERE available = 1 ORDER BY car_id ASC');
        return [
            'cars' => $stmt->fetchAll(),
            'capacity' => 4,
            'luggage_allowance' => 'One luggage item per passenger',
            'departure_policy' => 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
            'fares' => self::CAR_FARES,
        ];
    }

    public function getBookedSeats(string $carId, string $route, string $date): array
    {
        $pdo = Database::getConnection();
        $slotKey = "car:{$carId}:{$route}:{$date}";
        $stmt = $pdo->prepare('SELECT seat FROM booking_seats WHERE slot_key = ?');
        $stmt->execute([$slotKey]);
        return ['booked' => array_map('intval', array_column($stmt->fetchAll(), 'seat'))];
    }

    public function createBooking(array $payload): array
    {
        $carId = trim((string)($payload['car_id'] ?? ''));
        $routeCity = trim((string)($payload['route_city'] ?? 'Khuzdar'));
        $date = trim((string)($payload['travel_date'] ?? ''));
        $completeCar = (bool)($payload['complete_car'] ?? false);
        $seats = $completeCar
            ? [1, 2, 3, 4]
            : array_values(array_unique(array_filter(array_map('intval', (array)($payload['seats'] ?? [])), fn($s) => $s >= 1 && $s <= 4)));
        $passenger = (array)($payload['passenger'] ?? []);
        $paymentMethod = trim((string)($payload['payment_method'] ?? 'easypaisa'));
        $transactionRef = trim((string)($payload['transaction_id'] ?? ''));

        if ($carId === '' || $date === '' || empty($seats)) {
            return ['error' => 'Car model, route date, and seat choice are required.', 'status' => 400];
        }
        if (!isset(self::CAR_FARES[$routeCity])) {
            return ['error' => 'Unsupported route. Choose Khuzdar or Sukkur.', 'status' => 400];
        }
        if (!in_array($paymentMethod, ['easypaisa', 'bank'], true) || strlen($transactionRef) < 4) {
            return ['error' => 'Submit EasyPaisa or Bank Alfalah transaction reference.', 'status' => 400];
        }

        $pdo = Database::getConnection();
        $pdo->beginTransaction();

        try {
            $slotKey = "car:{$carId}:Quetta-{$routeCity}:{$date}";
            $placeholders = implode(',', array_fill(0, count($seats), '?'));
            $check = $pdo->prepare("SELECT seat FROM booking_seats WHERE slot_key = ? AND seat IN ({$placeholders}) FOR UPDATE");
            $check->execute(array_merge([$slotKey], array_map('strval', $seats)));
            $conflict = $check->fetchAll();

            if (!empty($conflict)) {
                $pdo->rollBack();
                return ['error' => 'Selected car seat(s) are already reserved.', 'unavailable' => array_column($conflict, 'seat'), 'status' => 409];
            }

            $fare = self::calculateFare($routeCity, $seats, $completeCar);
            $bookingId = 'ET-' . random_int(100000, 999999);

            $insert = $pdo->prepare(
                'INSERT INTO bookings (id, type, operator_name, from_city, to_city, travel_date, departure_time, seats_json, passengers_json, payment_method, transaction_id, total_amount, status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())'
            );
            $insert->execute([
                $bookingId,
                'car',
                $carId,
                'Quetta',
                $routeCity,
                $date,
                'Once vehicle is fully booked',
                json_encode($seats),
                json_encode([$passenger]),
                $paymentMethod,
                $transactionRef,
                $fare,
                'Pending Verification',
            ]);

            $seatInsert = $pdo->prepare('INSERT INTO booking_seats (slot_key, seat, booking_id) VALUES (?, ?, ?)');
            foreach ($seats as $seat) {
                $seatInsert->execute([$slotKey, (string)$seat, $bookingId]);
            }

            $pdo->commit();
            return [
                'status' => 201,
                'booking' => [
                    'id' => $bookingId,
                    'status' => 'Pending Verification',
                    'total_pkr' => $fare,
                    'seats' => $seats,
                ],
            ];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['error' => 'Unable to process car booking: ' . $e->getMessage(), 'status' => 500];
        }
    }
}
