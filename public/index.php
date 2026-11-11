<?php
/**
 * Ease Travels - Main Application Entry Point
 * Handles SPA static assets and PHP REST API routing
 */

declare(strict_types=1);

// Error reporting configuration
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

// Autoload classes from /app
spl_autoload_register(function ($class) {
    $prefix = 'App\\';
    $baseDir = dirname(__DIR__) . '/app/';

    $len = strlen($prefix);
    if (strncmp($prefix, $class, $len) !== 0) {
        return;
    }

    $relativeClass = substr($class, $len);
    $file = $baseDir . str_replace('\\', '/', $relativeClass) . '.php';

    if (file_exists($file)) {
        require_once $file;
    }
});

// Load configuration
$config = require dirname(__DIR__) . '/config/config.php';
App\Config\Database::init($config['database']);

// Handle CORS
App\Middleware\CorsMiddleware::handle();

$requestUri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

// If request is for an API endpoint, dispatch API router
if (str_contains($requestUri, '/api/')) {
    require_once dirname(__DIR__) . '/routes/api.php';
    $router = new Router();
    $router->dispatch();
    exit;
}

// Secret admin panel rewrite check
$adminPath = $config['app']['admin_path'] ?? 'secret-admin';
if (str_contains($requestUri, '/' . $adminPath)) {
    $adminHtml = dirname(__DIR__) . '/admin/index.html';
    if (file_exists($adminHtml)) {
        header('Content-Type: text/html; charset=utf-8');
        readfile($adminHtml);
        exit;
    }
}

// Serve static frontend index.html for root or SPA paths
$indexHtml = __DIR__ . '/index.html';
if (file_exists($indexHtml)) {
    header('Content-Type: text/html; charset=utf-8');
    readfile($indexHtml);
    exit;
}

echo "Ease Travels PHP Application Running";
