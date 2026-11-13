<?php
declare(strict_types=1);

namespace EasyTravel\Controllers;

use EasyTravel\Config\Database;
use Throwable;

/**
 * EasyTravel Admin Controller
 * Supports payment verification (Approve/Reject), cancellations, deletions, and fleet management.
 */
final class AdminController
{
    public const ALLOWED_STATUSES = [
        'Pending',
        'Payment Pending',
        'Pending Verification',
        'Confirmed',
        'Rejected',
        'Cancelled',
        'Completed',
    ];

    public function updateBookingStatus(string $bookingId, string $nextStatus): array
    {
        if (!in_array($nextStatus, self::ALLOWED_STATUSES, true)) {
            return ['error' => 'Invalid booking status.', 'status' => 400];
        }

        $pdo = Database::getConnection();
        $pdo->beginTransaction();

        try {
            $stmt = $pdo->prepare('UPDATE bookings SET status = ? WHERE id = ?');
            $stmt->execute([$nextStatus, $bookingId]);

            if (in_array($nextStatus, ['Rejected', 'Cancelled'], true)) {
                $release = $pdo->prepare('DELETE FROM booking_seats WHERE booking_id = ?');
                $release->execute([$bookingId]);
            }

            $pdo->commit();
            return ['status' => 200, 'booking_id' => $bookingId, 'booking_status' => $nextStatus];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['error' => $e->getMessage(), 'status' => 500];
        }
    }

    public function deleteBooking(string $bookingId): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();

        try {
            $pdo->prepare('DELETE FROM booking_seats WHERE booking_id = ?')->execute([$bookingId]);
            $pdo->prepare('DELETE FROM bookings WHERE id = ?')->execute([$bookingId]);
            $pdo->commit();
            return ['status' => 200, 'deleted' => true, 'booking_id' => $bookingId];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['error' => $e->getMessage(), 'status' => 500];
        }
    }
}
