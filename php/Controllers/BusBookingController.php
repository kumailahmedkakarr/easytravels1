<?php
declare(strict_types=1);

namespace EasyTravel\Controllers;

use EasyTravel\Config\Database;
use PDO;
use Throwable;

/**
 * EasyTravel Bus Booking Controller
 * Route: Quetta -> Khuzdar -> Karachi
 * Types: Business Class, Sleeper Bus
 * Departures: Morning 7:30 AM, Evening 4:30 PM
 */
final class BusBookingController
{
    public const BUS_FACILITIES = [
        ['key' => 'led_tv', 'title' => 'LED TV', 'description' => 'Onboard HD entertainment screens across the coach.'],
        ['key' => 'ac', 'title' => 'Air Conditioning (AC)', 'description' => 'Dual-zone climate control for long-distance comfort.'],
        ['key' => 'charging', 'title' => 'Mobile Charging Ports', 'description' => 'Dedicated USB power ports at every seat and berth.'],
        ['key' => 'meal', 'title' => 'Meal Service', 'description' => 'Complimentary refreshment and travel snack pack.'],
        ['key' => 'luggage', 'title' => 'Luggage Facility', 'description' => 'Spacious under-coach luggage compartment with baggage tags.'],
    ];

    public const DEPARTURE_TIMES = ['07:30 AM', '04:30 PM'];

    public function listSchedules(string $from = '', string $to = '', string $category = ''): array
    {
        $pdo = Database::getConnection();
        $sql = 'SELECT * FROM schedules WHERE 1=1';
        $params = [];

        if ($from !== '') {
            $sql .= ' AND LOWER(from_city) = LOWER(?)';
            $params[] = trim($from);
        }
        if ($to !== '') {
            $sql .= ' AND LOWER(to_city) = LOWER(?)';
            $params[] = trim($to);
        }
        if ($category !== '') {
            $sql .= ' AND LOWER(category) = LOWER(?)';
            $params[] = trim($category);
        }

        $sql .= ' ORDER BY departure_time ASC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        return [
            'schedules' => $stmt->fetchAll(),
            'facilities' => self::BUS_FACILITIES,
            'departures' => self::DEPARTURE_TIMES,
        ];
    }

    public function getBookedSeats(string $scheduleId, string $travelDate, string $time): array
    {
        $pdo = Database::getConnection();
        $slotKey = "bus:{$scheduleId}:{$travelDate}:{$time}";
        $stmt = $pdo->prepare('SELECT seat FROM booking_seats WHERE slot_key = ?');
        $stmt->execute([$slotKey]);
        return ['booked' => array_column($stmt->fetchAll(), 'seat')];
    }

    public function createBooking(array $payload): array
    {
        $scheduleId = trim((string)($payload['schedule_id'] ?? ''));
        $travelDate = trim((string)($payload['travel_date'] ?? ''));
        $time = trim((string)($payload['departure_time'] ?? '07:30 AM'));
        $seats = array_values(array_unique(array_filter(array_map('strval', (array)($payload['seats'] ?? [])))));
        $passenger = (array)($payload['passenger'] ?? []);
        $paymentMethod = trim((string)($payload['payment_method'] ?? 'easypaisa'));
        $transactionRef = trim((string)($payload['transaction_id'] ?? ''));

        if ($scheduleId === '' || $travelDate === '' || empty($seats)) {
            return ['error' => 'Schedule, travel date, and seats are required.', 'status' => 400];
        }
        if (!in_array($paymentMethod, ['easypaisa', 'bank'], true) || strlen($transactionRef) < 4) {
            return ['error' => 'Select EasyPaisa or Bank Alfalah and submit a valid transaction reference.', 'status' => 400];
        }

        $pdo = Database::getConnection();
        $pdo->beginTransaction();

        try {
            $slotKey = "bus:{$scheduleId}:{$travelDate}:{$time}";
            $placeholders = implode(',', array_fill(0, count($seats), '?'));
            $check = $pdo->prepare("SELECT seat FROM booking_seats WHERE slot_key = ? AND seat IN ({$placeholders}) FOR UPDATE");
            $check->execute(array_merge([$slotKey], $seats));
            $conflict = $check->fetchAll();

            if (!empty($conflict)) {
                $pdo->rollBack();
                return ['error' => 'One or more selected seats are already reserved.', 'unavailable' => array_column($conflict, 'seat'), 'status' => 409];
            }

            $schStmt = $pdo->prepare('SELECT * FROM schedules WHERE schedule_id = ? LIMIT 1');
            $schStmt->execute([$scheduleId]);
            $schedule = $schStmt->fetch();
            if (!$schedule) {
                $pdo->rollBack();
                return ['error' => 'Selected bus schedule was not found.', 'status' => 404];
            }

            $fare = (int)$schedule['ticket_price'] * count($seats);
            $bookingId = 'ET-' . random_int(100000, 999999);

            // Always default to Pending Verification upon receipt submission (admin verifies later)
            $insert = $pdo->prepare(
                'INSERT INTO bookings (id, type, operator_name, from_city, to_city, travel_date, departure_time, seats_json, passengers_json, payment_method, transaction_id, total_amount, status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())'
            );
            $insert->execute([
                $bookingId,
                'bus',
                $schedule['operator'],
                $schedule['from_city'],
                $schedule['to_city'],
                $travelDate,
                $time,
                json_encode($seats),
                json_encode([$passenger]),
                $paymentMethod,
                $transactionRef,
                $fare,
                'Pending Verification',
            ]);

            $seatInsert = $pdo->prepare('INSERT INTO booking_seats (slot_key, seat, booking_id) VALUES (?, ?, ?)');
            foreach ($seats as $seat) {
                $seatInsert->execute([$slotKey, $seat, $bookingId]);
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
            return ['error' => 'Unable to process booking: ' . $e->getMessage(), 'status' => 500];
        }
    }
}
