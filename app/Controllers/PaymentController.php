<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use PDO;

class PaymentController {
    public function methods(): void {
        $config = require dirname(__DIR__, 2) . '/config/config.php';
        $pay = $config['payment'];

        ResponseHelper::json([
            'methods' => ['EasyPaisa', 'JazzCash', 'Bank Transfer', 'Card', 'Cash'],
            'accounts' => [
                'easypaisa' => [
                    'account_number' => $pay['easypaisa'] ?? '03363739610',
                    'title' => 'Ease Travels Official',
                ],
                'bank' => [
                    'bank_name' => $pay['bank_name'] ?? 'Bank Al Falah',
                    'account_number' => $pay['bank_account'] ?? '00601004849348',
                    'title' => 'Ease Travels Pakistan (Pvt) Ltd',
                ]
            ],
            'service_fee' => $pay['service_fee'] ?? 500
        ], 200);
    }

    public function verify(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $bookingId = trim($input['bookingId'] ?? '');
        $txnId = trim($input['transactionId'] ?? '');

        if (!$bookingId) {
            ResponseHelper::error('bookingId is required', 400);
        }

        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1');
        $stmt->execute([$bookingId]);
        $payment = $stmt->fetch();

        if (!$payment) {
            ResponseHelper::error('No payment record found for this booking', 404);
        }

        ResponseHelper::json([
            'verified' => $payment['status'] === 'Completed',
            'status' => $payment['status'],
            'amount' => (int)$payment['amount'],
            'transaction_ref' => $payment['transaction_ref'],
        ], 200);
    }
}
