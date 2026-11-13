<?php
declare(strict_types=1);

namespace EasyTravel\Controllers;

use EasyTravel\Config\Database;

/**
 * EasyTravel Pakistan Payment Controller
 * EasyPaisa: 03363739610
 * Bank Alfalah: 00601004849348
 * Strict rule: Submitting payment proof sets status to Pending Verification ONLY.
 */
final class PaymentController
{
    public const ACCOUNTS = [
        'easypaisa' => [
            'provider' => 'EasyPaisa',
            'account_number' => '03363739610',
            'currency' => 'PKR',
        ],
        'bank_alfalah' => [
            'provider' => 'Bank Alfalah',
            'account_number' => '00601004849348',
            'currency' => 'PKR',
        ],
    ];

    public function accounts(): array
    {
        return self::ACCOUNTS;
    }

    public function submitPaymentProof(string $bookingId, string $method, string $transactionRef): array
    {
        if (!in_array($method, ['easypaisa', 'bank'], true) || strlen(trim($transactionRef)) < 4) {
            return ['error' => 'Valid EasyPaisa or Bank Alfalah transaction reference is required.', 'status' => 400];
        }

        $pdo = Database::getConnection();
        $stmt = $pdo->prepare('UPDATE bookings SET payment_method = ?, transaction_id = ?, status = ? WHERE id = ?');
        $stmt->execute([$method, trim($transactionRef), 'Pending Verification', $bookingId]);

        return [
            'status' => 200,
            'booking_id' => $bookingId,
            'booking_status' => 'Pending Verification',
            'message' => 'Payment reference submitted. Admin verification is required before confirmation.',
        ];
    }
}
