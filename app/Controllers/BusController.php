<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Middleware\AuthMiddleware;
use PDO;

class BusController {
    public function popularRoutes(): void {
        $db = Database::getConnection();
        $stmt = $db->query('SELECT id, from_city AS `from`, to_city AS `to`, via, category, seat_layout AS layout, price, operator, departure_time, image FROM popular_routes ORDER BY display_order ASC');
        $routes = $stmt->fetchAll();

        ResponseHelper::json($routes, 200);
    }

    public function searchTrips(): void {
        $from = trim($_GET['from'] ?? '');
        $to = trim($_GET['to'] ?? '');
        $category = trim($_GET['category'] ?? '');
        $layout = trim($_GET['layout'] ?? '');

        $db = Database::getConnection();

        $sql = "SELECT * FROM schedules WHERE status = 'Active'";
        $params = [];

        if ($from !== '') {
            $sql .= " AND LOWER(from_city) = LOWER(?)";
            $params[] = $from;
        }
        if ($to !== '') {
            $sql .= " AND LOWER(to_city) = LOWER(?)";
            $params[] = $to;
        }
        if ($category !== '' && $category !== 'Any') {
            $sql .= " AND LOWER(category) = LOWER(?)";
            $params[] = $category;
        }
        if ($layout !== '' && $layout !== 'Any') {
            $sql .= " AND LOWER(seat_layout) = LOWER(?)";
            $params[] = $layout;
        }

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $list = $stmt->fetchAll();

        // If no direct result, provide an express schedule for that route
        if (empty($list) && ($from !== '' || $to !== '')) {
            $src = $from ?: 'Quetta';
            $dst = $to ?: 'Karachi';
            $cat = ($category !== '' && $category !== 'Any') ? $category : 'Sleeper';
            $lay = ($layout !== '' && $layout !== 'Any') ? $layout : '2x1';

            $list = [
                [
                    'schedule_id' => 'sch-' . substr((string)time(), -4),
                    'operator' => 'Al Munir Executive',
                    'bus_name' => "{$src} to {$dst} Express",
                    'category' => $cat,
                    'seat_layout' => $lay,
                    'bus_type' => 'Royal Super AC',
                    'from_city' => $src,
                    'to_city' => $dst,
                    'from_terminal' => "{$src} Main Terminal",
                    'to_terminal' => "{$dst} Central Terminal",
                    'departure_time' => '08:00 AM',
                    'arrival_time' => '07:00 PM',
                    'ticket_price' => 4500,
                    'seats_available' => 18,
                ]
            ];
        }

        ResponseHelper::json($list, 200);
    }

    public function upcomingTrips(): void {
        $db = Database::getConnection();
        $stmt = $db->query("SELECT * FROM schedules WHERE status = 'Active' ORDER BY schedule_id ASC");
        ResponseHelper::json($stmt->fetchAll(), 200);
    }

    public function tripSeats(string $scheduleId): void {
        $db = Database::getConnection();

        $stmt = $db->prepare('SELECT * FROM schedules WHERE schedule_id = ?');
        $stmt->execute([$scheduleId]);
        $schedule = $stmt->fetch();

        if (!$schedule) {
            $schedule = [
                'schedule_id' => $scheduleId,
                'operator' => 'Al Munir Executive',
                'bus_name' => 'Luxury Executive',
                'category' => 'Sleeper',
                'seat_layout' => '2x1',
                'bus_type' => 'Super Executive Sleeper',
                'ticket_price' => 4500,
            ];
        }

        $authUser = AuthMiddleware::getAuthenticatedUser();
        $currentUserId = $authUser['id'] ?? null;

        // Cleanup expired seat locks
        $now = time() * 1000;
        $db->prepare('DELETE FROM seat_locks WHERE expires_at <= ?')->execute([$now]);

        // Fetch active locks for this schedule
        $lockStmt = $db->prepare('SELECT lock_key, seat_id, user_id, expires_at FROM seat_locks WHERE schedule_id = ?');
        $lockStmt->execute([$scheduleId]);
        $locks = $lockStmt->fetchAll();
        $lockMap = [];
        foreach ($locks as $l) {
            $lockMap[$l['seat_id']] = $l;
        }

        // Fetch taken seats from database for this schedule
        $slotKeyPrefix = "bus_{$scheduleId}_";
        $bookedSeatsStmt = $db->prepare("SELECT seat FROM booking_seats WHERE slot_key LIKE ?");
        $bookedSeatsStmt->execute([$slotKeyPrefix . '%']);
        $bookedSeats = $bookedSeatsStmt->fetchAll(PDO::FETCH_COLUMN);
        $bookedSet = array_flip($bookedSeats);

        // Generate grid
        $isSleeper = ($schedule['category'] ?? '') === 'Sleeper';
        $is2x1 = ($schedule['seat_layout'] ?? '') === '2x1';
        $rowsCount = $isSleeper ? 6 : 8;
        $seats = [];

        for ($r = 1; $r <= $rowsCount; $r++) {
            $cols = $is2x1 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];

            if ($isSleeper) {
                foreach ($cols as $col) {
                    foreach (['L', 'U'] as $berth) {
                        $seatId = "{$r}{$col}-{$berth}";
                        $seatType = ($berth === 'L') ? 'Lower Berth' : 'Upper Berth';
                        $status = 'Available';

                        if (($r === 1 && $col === 'A') || ($r === 3 && $col === 'B' && $berth === 'U') || isset($bookedSet[$seatId])) {
                            $status = 'Booked';
                        }

                        if (isset($lockMap[$seatId])) {
                            $l = $lockMap[$seatId];
                            $status = ($currentUserId && $l['user_id'] === $currentUserId) ? 'Mine' : 'Held';
                        }

                        $seats[] = [
                            'seat_id' => $seatId,
                            'seat_number' => $seatId,
                            'seat_type' => $seatType,
                            'row_no' => $r,
                            'seat_status' => $status,
                        ];
                    }
                }
            } else {
                foreach ($cols as $col) {
                    $seatId = "{$r}{$col}";
                    $seatType = ($col === 'A' || $col === end($cols)) ? 'Window' : 'Aisle';
                    $status = 'Available';

                    if (($r === 1 && $col === 'A') || ($r === 2 && $col === 'C') || isset($bookedSet[$seatId])) {
                        $status = 'Booked';
                    }

                    if (isset($lockMap[$seatId])) {
                        $l = $lockMap[$seatId];
                        $status = ($currentUserId && $l['user_id'] === $currentUserId) ? 'Mine' : 'Held';
                    }

                    $seats[] = [
                        'seat_id' => $seatId,
                        'seat_number' => $seatId,
                        'seat_type' => $seatType,
                        'row_no' => $r,
                        'seat_status' => $status,
                    ];
                }
            }
        }

        ResponseHelper::json([
            'bus_category' => $schedule['category'],
            'seat_layout' => $schedule['seat_layout'],
            'total_seats' => count($seats),
            'ticket_price' => (int)$schedule['ticket_price'],
            'seats' => $seats,
        ], 200);
    }

    public function lockSeat(string $scheduleId, string $seatId): void {
        $authUser = AuthMiddleware::requireAuth();
        $db = Database::getConnection();

        $lockKey = "{$scheduleId}|{$seatId}";
        $now = time() * 1000;
        $expiresAt = $now + (10 * 60 * 1000); // 10 minutes

        // Check if existing lock by someone else
        $stmt = $db->prepare('SELECT user_id, expires_at FROM seat_locks WHERE lock_key = ?');
        $stmt->execute([$lockKey]);
        $existing = $stmt->fetch();

        if ($existing && $existing['expires_at'] > $now && $existing['user_id'] !== $authUser['id']) {
            ResponseHelper::error('This seat is currently held by another passenger. Please choose another seat.', 409);
        }

        // Insert or update lock
        $ins = $db->prepare('REPLACE INTO seat_locks (lock_key, schedule_id, seat_id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, NOW())');
        $ins->execute([$lockKey, $scheduleId, $seatId, $authUser['id'], $expiresAt]);

        ResponseHelper::json([
            'success' => true,
            'seatId' => $seatId,
            'lockedUntil' => $expiresAt,
            'message' => 'Seat locked for 10 minutes',
        ], 200);
    }

    public function unlockSeat(string $scheduleId, string $seatId): void {
        $authUser = AuthMiddleware::requireAuth();
        $db = Database::getConnection();

        $lockKey = "{$scheduleId}|{$seatId}";
        $del = $db->prepare('DELETE FROM seat_locks WHERE lock_key = ? AND user_id = ?');
        $del->execute([$lockKey, $authUser['id']]);

        ResponseHelper::json([
            'success' => true,
            'seatId' => $seatId,
            'message' => 'Seat lock released',
        ], 200);
    }
}
