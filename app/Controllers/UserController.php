<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Middleware\AuthMiddleware;
use App\Middleware\AdminMiddleware;
use App\Validators\Validator;
use PDO;

class UserController {
    /**
     * Get profile of currently authenticated customer
     */
    public function profile(): void {
        $user = AuthMiddleware::requireAuth();
        
        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT id, name, email, phone, cnic, current_address, city, status, created_at FROM users WHERE id = ?');
        $stmt->execute([$user['id']]);
        $profile = $stmt->fetch();

        if (!$profile) {
            ResponseHelper::error('User profile not found', 404);
        }

        ResponseHelper::json(['user' => $profile], 200, 'User profile retrieved', true);
    }

    /**
     * Update customer profile details
     */
    public function updateProfile(): void {
        $user = AuthMiddleware::requireAuth();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $name = trim($input['name'] ?? $user['name']);
        $phone = trim($input['phone'] ?? $user['phone']);
        $currentAddress = trim($input['currentAddress'] ?? $input['current_address'] ?? ($user['current_address'] ?? ''));
        $city = trim($input['city'] ?? ($user['city'] ?? ''));

        if (strlen($name) < 2) {
            ResponseHelper::error('Name must be at least 2 characters', 400);
        }

        $db = Database::getConnection();
        $stmt = $db->prepare('UPDATE users SET name = ?, phone = ?, current_address = ?, city = ?, updated_at = NOW() WHERE id = ?');
        $stmt->execute([$name, $phone, $currentAddress, $city, $user['id']]);

        ResponseHelper::json([
            'user' => [
                'id' => $user['id'],
                'name' => $name,
                'email' => $user['email'],
                'phone' => $phone,
                'cnic' => $user['cnic'],
                'current_address' => $currentAddress,
                'city' => $city,
            ]
        ], 200, 'Profile updated successfully', true);
    }

    /**
     * Update customer password
     */
    public function updatePassword(): void {
        $user = AuthMiddleware::requireAuth();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['currentPassword', 'newPassword']);

        $currentPassword = $input['currentPassword'];
        $newPassword = $input['newPassword'];

        if (strlen($newPassword) < 8) {
            ResponseHelper::error('New password must be at least 8 characters long', 400);
        }

        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
        $stmt->execute([$user['id']]);
        $row = $stmt->fetch();

        if (!$row) {
            ResponseHelper::error('User not found', 404);
        }

        $valid = password_verify($currentPassword, $row['password_hash']);
        if (!$valid) {
            ResponseHelper::error('Current password is incorrect', 401);
        }

        $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $upd = $db->prepare('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?');
        $upd->execute([$newHash, $user['id']]);

        ResponseHelper::json(null, 200, 'Password updated successfully', true);
    }

    /**
     * Administrator: List registered customers
     */
    public function listUsers(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();

        $stmt = $db->query('SELECT id, name, email, phone, cnic, current_address, city, status, created_at FROM users ORDER BY created_at DESC');
        $users = $stmt->fetchAll();

        ResponseHelper::json(['users' => $users], 200);
    }

    /**
     * Administrator: Delete or deactivate customer account
     */
    public function deleteUser(string $id): void {
        AdminMiddleware::requireSuperAdmin();
        $db = Database::getConnection();

        $stmt = $db->prepare('DELETE FROM users WHERE id = ?');
        $stmt->execute([$id]);

        ResponseHelper::json(['message' => 'User deleted successfully'], 200);
    }
}
