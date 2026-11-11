<?php
namespace App\Middleware;

use App\Helpers\ResponseHelper;
use App\Config\Database;
use PDO;

class AdminMiddleware {
    private static function getSecret(): string {
        $config = require dirname(__DIR__, 2) . '/config/config.php';
        return ($config['app']['secret_key'] ?? 'easetraveling-secret-key-2026') . '-admin';
    }

    public static function generateAdminToken(array $admin, int $ttlHours = 8): string {
        $secret = self::getSecret();
        $payload = [
            'sub' => $admin['id'],
            'email' => $admin['email'],
            'role' => $admin['role'] ?? 'super_admin',
            'company' => $admin['company'] ?? 'All',
            'terminal' => $admin['terminal'] ?? 'All',
            'exp' => time() + ($ttlHours * 3600)
        ];
        $body = rtrim(strtr(base64_encode(json_encode($payload)), '+/', '-_'), '=');
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $secret, true)), '+/', '-_'), '=');
        return "{$body}.{$signature}";
    }

    public static function getAuthenticatedAdmin(): ?array {
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (!$authHeader && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }

        if (!str_starts_with($authHeader, 'Bearer ')) {
            return null;
        }

        $token = substr($authHeader, 7);
        if (!$token || !str_contains($token, '.')) {
            return null;
        }

        [$body, $signature] = explode('.', $token, 2);
        $secret = self::getSecret();
        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $secret, true)), '+/', '-_'), '=');

        if (!hash_equals($expected, $signature)) {
            return null;
        }

        $decoded = json_decode(base64_decode(strtr($body, '-_', '+/')), true);
        if (!$decoded || !isset($decoded['exp']) || $decoded['exp'] < time()) {
            return null;
        }

        try {
            $db = Database::getConnection();
            $stmt = $db->prepare('SELECT id, name, email, role, company, terminal, phone, status FROM admins WHERE id = ?');
            $stmt->execute([$decoded['sub']]);
            $admin = $stmt->fetch();
            return $admin ?: null;
        } catch (\Throwable) {
            return null;
        }
    }

    public static function requireAdmin(): array {
        $admin = self::getAuthenticatedAdmin();
        if (!$admin) {
            ResponseHelper::error('Unauthorized. Administrator login required.', 401);
        }
        return $admin;
    }

    public static function requireSuperAdmin(): array {
        $admin = self::requireAdmin();
        if (($admin['role'] ?? '') !== 'super_admin') {
            ResponseHelper::error('Forbidden. Super Administrator authority required.', 403);
        }
        return $admin;
    }
}
