<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Validators\Validator;

class NotificationController {
    public function contact(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['name', 'email', 'message']);

        $name = trim($input['name']);
        $email = strtolower(trim($input['email']));
        $phone = trim($input['phone'] ?? '');
        $subject = trim($input['subject'] ?? 'Website Inquiry');
        $message = trim($input['message']);

        if (!Validator::validateEmail($email)) {
            ResponseHelper::error('A valid email address is required', 400);
        }
        if (strlen($message) < 5) {
            ResponseHelper::error('Message must be at least 5 characters', 400);
        }

        $db = Database::getConnection();
        $id = 'msg-' . bin2hex(random_bytes(8));

        $stmt = $db->prepare('INSERT INTO messages (id, name, email, phone, subject, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, "Unread", NOW())');
        $stmt->execute([$id, $name, $email, $phone, $subject, $message]);

        ResponseHelper::json([
            'id' => $id,
            'message' => 'Your message has been received. Our team will contact you shortly.'
        ], 201, 'Message sent successfully', true);
    }
}
