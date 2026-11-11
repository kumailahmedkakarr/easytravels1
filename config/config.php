<?php
/**
 * Ease Travels - Application Configuration
 * Compatible with PHP 8.2+, Apache, XAMPP, and Cloud Linux Hosting.
 */

// Enable strict types
declare(strict_types=1);

// Load .env file if it exists
$envFile = dirname(__DIR__) . '/.env';
if (file_exists($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) {
            continue;
        }
        if (str_contains($line, '=')) {
            [$key, $val] = explode('=', $line, 2);
            $key = trim($key);
            $val = trim($val, " \t\n\r\0\x0B\"'");
            if (!array_key_exists($key, $_SERVER) && !array_key_exists($key, $_ENV)) {
                putenv("{$key}={$val}");
                $_ENV[$key] = $val;
                $_SERVER[$key] = $val;
            }
        }
    }
}

function env(string $key, mixed $default = null): mixed {
    $val = getenv($key);
    if ($val === false) {
        return $_ENV[$key] ?? $_SERVER[$key] ?? $default;
    }
    if ($val === 'true') return true;
    if ($val === 'false') return false;
    return $val;
}

return [
    'app' => [
        'name' => env('APP_NAME', 'Ease Travels'),
        'env' => env('APP_ENV', 'development'),
        'debug' => env('APP_DEBUG', true),
        'url' => env('APP_URL', 'http://localhost/easytravel'),
        'secret_key' => env('AUTH_SECRET', 'easetraveling-super-secret-production-key-2026'),
        'admin_path' => env('ADMIN_PATH', 'secret-admin'),
    ],
    'database' => [
        'host' => env('DB_HOST', '127.0.0.1'),
        'port' => (int) env('DB_PORT', 3306),
        'database' => env('DB_DATABASE', env('DB_NAME', 'easetraveling_db')),
        'username' => env('DB_USERNAME', env('DB_USER', 'root')),
        'password' => env('DB_PASSWORD', ''),
        'charset' => 'utf8mb4',
        'collation' => 'utf8mb4_unicode_ci',
    ],
    'payment' => [
        'easypaisa' => env('PAY_EASYPAISA', '03363739610'),
        'bank_name' => env('PAY_BANK_NAME', 'Bank Al Falah'),
        'bank_account' => env('PAY_BANK_ACCOUNT', '00601004849348'),
        'service_fee' => (int) env('SERVICE_FEE', 500),
    ],
    'support' => [
        'phone' => env('SUPPORT_PHONE', '081-2839201'),
        'whatsapp' => env('SUPPORT_WHATSAPP', '923001234567'),
        'email' => env('SUPPORT_EMAIL', 'support@easetraveling.pk'),
    ],
    'admin' => [
        'email' => env('ADMIN_EMAIL', 'admin@easetraveling.pk'),
        'password' => env('ADMIN_PASSWORD', 'Admin@12345'),
    ],
    'groq' => [
        'api_key' => env('GROQ_API_KEY', ''),
        'model' => env('GROQ_MODEL', 'llama-3.3-70b-versatile'),
        'api_url' => env('GROQ_API_URL', 'https://api.groq.com/openai/v1/chat/completions'),
    ],
];
