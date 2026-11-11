<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Middleware\AuthMiddleware;
use App\Validators\Validator;
use PDO;
use PDOException;

class BookingController {
    public function bookBus(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['scheduleId', 'passengers']);

        $scheduleId = trim($input['scheduleId']);
        $passengers = $input['passengers'];
        $paymentMethod = $input['paymentMethod'] ?? 'EasyPaisa';
        $transactionId = $input['transactionId'] ?? null;

        if (!is_array($passengers) || empty($passengers)) {
            ResponseHelper::error('Please provide at least one passenger', 400);
        }
        if (count($passengers) > 6) {
            ResponseHelper::error('Maximum 6 seats allowed per booking', 400);
        }

        foreach ($passengers as $i => $p) {
            $pName = trim($p['name'] ?? '');
            $pCnic = trim($p['cnic'] ?? '');
            if (strlen($pName) < 2) {
                ResponseHelper::error("Passenger " . ($i + 1) . " name must be at least 2 characters", 400);
            }
            if (!Validator::validateCnic($pCnic)) {
                ResponseHelper::error("Passenger " . ($i + 1) . " CNIC is invalid. Required format: 12345-1234567-1", 400);
            }
        }

        $db = Database::getConnection();

        // Fetch schedule
        $stmt = $db->prepare('SELECT * FROM schedules WHERE schedule_id = ?');
        $stmt->execute([$scheduleId]);
        $schedule = $stmt->fetch();

        if (!$schedule) {
            $stmtDefault = $db->query("SELECT * FROM schedules LIMIT 1");
            $schedule = $stmtDefault->fetch() ?: [
                'schedule_id' => $scheduleId,
                'operator' => 'Al Munir Executive',
                'from_city' => 'Quetta',
                'to_city' => 'Karachi',
                'departure_time' => '07:30 AM',
                'ticket_price' => 4500,
                'category' => 'Sleeper',
                'seat_layout' => '2x1'
            ];
        }

        $unitPrice = (int)$schedule['ticket_price'];
        $totalAmount = $unitPrice * count($passengers);

        $bookingRef = 'ET-' . random_int(100000, 999999);
        $ticketNumber = 'TKT-' . date('Y') . '-' . random_int(10000, 99999);
        $travelDate = date('Y-m-d');
        $slotKey = "bus_{$scheduleId}_{$travelDate}";

        $authUser = AuthMiddleware::getAuthenticatedUser();
        $lead = $passengers[0];
        $leadPhone = $lead['phone'] ?? ($authUser['phone'] ?? '0300-1234567');
        $leadEmail = $lead['email'] ?? ($authUser['email'] ?? 'guest@easetraveling.pk');

        $seatNumbers = array_map(fn($p) => (string)$p['seatId'], $passengers);

        Database::beginTransaction();
        try {
            // Check if any seat is already booked (collision prevention)
            $placeholders = implode(',', array_fill(0, count($seatNumbers), '?'));
            $chkStmt = $db->prepare("SELECT seat FROM booking_seats WHERE slot_key = ? AND seat IN ($placeholders) FOR UPDATE");
            $chkStmt->execute(array_merge([$slotKey], $seatNumbers));
            $taken = $chkStmt->fetchAll(PDO::FETCH_COLUMN);

            if (!empty($taken)) {
                Database::rollback();
                ResponseHelper::error('Some seats were just booked by someone else: ' . implode(', ', $taken), 409);
            }

            // Insert into bookings
            $ins = $db->prepare("
                INSERT INTO bookings (
                    id, ticket_number, booking_type, status, operator_id, operator_name,
                    from_city, to_city, via, travel_date, departure_time, class_label,
                    contact_name, contact_cnic, contact_phone, phone_key, current_city,
                    seats, passengers, payment_method, transaction_id,
                    base_amount, service_fee, total_amount, user_id, user_email, created_at
                ) VALUES (
                    ?, ?, 'bus', 'Confirmed', ?, ?,
                    ?, ?, 'Khuzdar', ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, 0, ?, ?, ?, NOW()
                )
            ");

            $ins->execute([
                $bookingRef,
                $ticketNumber,
                $schedule['operator'],
                $schedule['operator'],
                $schedule['from_city'],
                $schedule['to_city'],
                $travelDate,
                $schedule['departure_time'],
                "{$schedule['category']} · {$schedule['seat_layout']}",
                trim($lead['name']),
                trim($lead['cnic']),
                $leadPhone,
                preg_replace('/\D/', '', $leadPhone),
                $schedule['from_city'],
                json_encode($seatNumbers),
                json_encode($passengers),
                $paymentMethod,
                $transactionId,
                $totalAmount,
                $totalAmount,
                $authUser['id'] ?? null,
                $leadEmail
            ]);

            // Insert each seat into booking_seats
            $seatIns = $db->prepare('INSERT INTO booking_seats (slot_key, seat, booking_id, created_at) VALUES (?, ?, ?, NOW())');
            foreach ($seatNumbers as $seat) {
                $seatIns->execute([$slotKey, $seat, $bookingRef]);
            }

            // Record payment
            $payId = 'pay-' . bin2hex(random_bytes(6));
            $payIns = $db->prepare('INSERT INTO payments (id, booking_id, method, transaction_ref, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())');
            $payIns->execute([$payId, $bookingRef, $paymentMethod, $transactionId, $totalAmount, 'Completed']);

            // Release temporary locks for these seats
            $lockDel = $db->prepare('DELETE FROM seat_locks WHERE schedule_id = ? AND seat_id = ?');
            foreach ($seatNumbers as $seat) {
                $lockDel->execute([$scheduleId, $seat]);
            }

            Database::commit();
        } catch (PDOException $e) {
            Database::rollback();
            if ($e->getCode() === '23000' || str_contains($e->getMessage(), 'Duplicate entry')) {
                ResponseHelper::error('A selected seat was just reserved by another customer. Please select another seat.', 409);
            }
            ResponseHelper::error('Booking failed: ' . $e->getMessage(), 500);
        }

        ResponseHelper::json([
            'bookingRef' => $bookingRef,
            'ticketNumber' => $ticketNumber,
            'totalAmount' => $totalAmount,
            'seats' => $seatNumbers,
            'departureTime' => $schedule['departure_time'],
            'sourceCity' => $schedule['from_city'],
            'destinationCity' => $schedule['to_city'],
        ], 201, 'Booking confirmed successfully', true);
    }

    public function findBookings(): void {
        $reference = trim($_GET['reference'] ?? '');
        $email = trim($_GET['email'] ?? '');

        if ($reference === '' && $email === '') {
            ResponseHelper::error('Please enter a booking reference, ticket number, or email', 400);
        }

        $db = Database::getConnection();

        $sql = "SELECT * FROM bookings WHERE 1=1";
        $params = [];

        if ($reference !== '') {
            $sql .= " AND (UPPER(id) = UPPER(?) OR UPPER(ticket_number) = UPPER(?))";
            $params[] = $reference;
            $params[] = $reference;
        }

        if ($email !== '') {
            $sql .= " AND LOWER(user_email) = LOWER(?)";
            $params[] = $email;
        }

        $sql .= " ORDER BY created_at DESC";

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        if (empty($rows)) {
            ResponseHelper::error('No booking found matching your details. Please verify your reference or email.', 404);
        }

        $formatted = array_map([$this, 'formatBooking'], $rows);
        ResponseHelper::json($formatted, 200);
    }

    public function mineBookings(): void {
        $authUser = AuthMiddleware::requireAuth();
        $db = Database::getConnection();

        $stmt = $db->prepare('SELECT * FROM bookings WHERE user_id = ? OR LOWER(user_email) = LOWER(?) ORDER BY created_at DESC');
        $stmt->execute([$authUser['id'], $authUser['email']]);
        $rows = $stmt->fetchAll();

        $formatted = array_map([$this, 'formatBooking'], $rows);
        ResponseHelper::json($formatted, 200);
    }

    public function cancelTicket(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['ticketNumber']);

        $ticketNumber = trim($input['ticketNumber']);
        $reason = trim($input['reason'] ?? 'Customer requested');

        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT * FROM bookings WHERE ticket_number = ? OR id = ?');
        $stmt->execute([$ticketNumber, $ticketNumber]);
        $booking = $stmt->fetch();

        if (!$booking) {
            ResponseHelper::error('Booking not found', 404);
        }

        if ($booking['status'] === 'Cancelled') {
            ResponseHelper::error('This ticket has already been cancelled', 400);
        }

        $totalAmount = (int)$booking['total_amount'];
        $cancellationFee = (int)round($totalAmount * 0.10); // 10% penalty
        $refundAmount = $totalAmount - $cancellationFee;

        Database::beginTransaction();
        try {
            // Update booking status
            $upd = $db->prepare("
                UPDATE bookings 
                SET status = 'Cancelled', 
                    cancellation_fee = ?, 
                    refund_amount = ?, 
                    cancellation_reason = ?, 
                    cancelled_at = NOW() 
                WHERE id = ?
            ");
            $upd->execute([$cancellationFee, $refundAmount, $reason, $booking['id']]);

            // Release seats so others can book
            $delSeats = $db->prepare('DELETE FROM booking_seats WHERE booking_id = ?');
            $delSeats->execute([$booking['id']]);

            Database::commit();
        } catch (\Throwable $e) {
            Database::rollback();
            ResponseHelper::error('Failed to cancel ticket: ' . $e->getMessage(), 500);
        }

        ResponseHelper::json([
            'ticket_number' => $booking['ticket_number'],
            'original_amount' => $totalAmount,
            'cancellation_fee' => $cancellationFee,
            'refund_amount' => $refundAmount,
            'message' => 'Ticket cancelled successfully. 10% cancellation fee deducted.',
        ], 200);
    }

    public function trackBooking(): void {
        $number = trim($_GET['number'] ?? '');
        $phone = trim($_GET['phone'] ?? '');

        if ($number === '' || $phone === '') {
            ResponseHelper::error('Booking number and phone number are required', 400);
        }

        $phoneKey = preg_replace('/\D/', '', $phone);
        $db = Database::getConnection();

        $stmt = $db->prepare('SELECT * FROM bookings WHERE (id = ? OR ticket_number = ?) AND phone_key = ?');
        $stmt->execute([$number, $number, $phoneKey]);
        $booking = $stmt->fetch();

        if (!$booking) {
            ResponseHelper::error('Booking not found or phone number does not match', 404);
        }

        ResponseHelper::json($this->formatBooking($booking), 200);
    }

    private function formatBooking(array $b): array {
        $seats = is_string($b['seats']) ? json_decode($b['seats'], true) : $b['seats'];
        $passengers = is_string($b['passengers']) ? json_decode($b['passengers'], true) : $b['passengers'];
        $unitPrice = (int)$b['total_amount'] / max(1, count($seats ?: [1]));

        $items = [];
        if ($b['booking_type'] === 'car') {
            $items[] = [
                'passenger_name' => $b['contact_name'],
                'car_model' => $b['class_label'],
                'rental_start_date' => $b['travel_date'],
                'rental_end_date' => $b['travel_date'],
                'price' => (int)$b['total_amount'],
            ];
        } else {
            foreach ($passengers as $idx => $p) {
                $seatNo = $seats[$idx] ?? '-';
                $seatType = str_contains((string)$seatNo, '-U') ? 'Upper Berth' : (str_contains((string)$seatNo, '-L') ? 'Lower Berth' : 'Seater');
                $items[] = [
                    'passenger_name' => $p['name'] ?? 'Passenger',
                    'cnic' => $p['cnic'] ?? '',
                    'seat_number' => (string)$seatNo,
                    'seat_type' => $seatType,
                    'source_city' => $b['from_city'],
                    'destination_city' => $b['to_city'],
                    'departure_time' => $b['departure_time'],
                    'price' => (int)$unitPrice,
                ];
            }
        }

        return [
            'id' => $b['id'],
            'booking_ref' => $b['id'],
            'ticket_number' => $b['ticket_number'],
            'ticket_status' => $b['status'] === 'Confirmed' ? 'Active' : 'Cancelled',
            'booking_type' => $b['booking_type'],
            'booking_status' => $b['status'],
            'total_amount' => (int)$b['total_amount'],
            'user_id' => $b['user_id'],
            'email' => $b['user_email'],
            'created_at' => $b['created_at'],
            'minutes_to_departure' => 720,
            'items' => $items,
            'seats' => $seats,
            'passengers' => $passengers,
        ];
    }
}
