<?php
namespace App\Middleware;

use App\Helpers\ResponseHelper;
use App\Config\Database;
use PDO;

class AuthMiddleware {
    private static function getSecret(): string {
        $config = require dirname(__DIR__, 2) . '/config/config.php';
        return $config['app']['secret_key'] ?? 'easetraveling-secret-key-2026';
    }

    public static function generateToken(array $payload, int $ttlHours = 168): string {
        $secret = self::getSecret();
        $payload['exp'] = time() + ($ttlHours * 3600);
        $body = rtrim(strtr(base64_encode(json_encode($payload)), '+/', '-_'), '=');
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $secret, true)), '+/', '-_'), '=');
        return "{$body}.{$signature}";
    }

    public static function verifyToken(?string $token): ?array {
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

        return $decoded;
    }

    public static function getAuthenticatedUser(): ?array {
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (!$authHeader && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }

        if (!str_starts_with($authHeader, 'Bearer ')) {
            return null;
        }

        $token = substr($authHeader, 7);
        $payload = self::verifyToken($token);
        if (!$payload || !isset($payload['sub'])) {
            return null;
        }

        try {
            $db = Database::getConnection();
            $stmt = $db->prepare('SELECT id, name, email, phone, cnic, current_address, city, status FROM users WHERE id = ?');
            $stmt->execute([$payload['sub']]);
            $user = $stmt->fetch();
            return $user ?: null;
        } catch (\Throwable) {
            return null;
        }
    }

    public static function requireAuth(): array {
        $user = self::getAuthenticatedUser();
        if (!$user) {
            ResponseHelper::error('Unauthorized. Please sign in to continue.', 401);
        }
        return $user;
    }
}
