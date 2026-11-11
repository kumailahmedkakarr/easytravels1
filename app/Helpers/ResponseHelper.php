<?php
namespace App\Helpers;

class ResponseHelper {
    public static function json(
        mixed $data = null,
        int $statusCode = 200,
        ?string $message = null,
        bool $success = true
    ): void {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

        // If data is already an associative array or object that has its own format,
        // or if we format as standard API response:
        if ($message !== null) {
            $response = [
                'success' => $success,
                'message' => $message,
                'data' => $data ?? []
            ];
            echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } else {
            echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
        exit;
    }

    public static function success(mixed $data = [], string $message = 'Operation successful', int $status = 200): void {
        self::json($data, $status, $message, true);
    }

    public static function error(string $message, int $statusCode = 400, mixed $details = null): void {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        $payload = [
            'success' => false,
            'error' => $message,
            'message' => $message,
        ];
        if ($details !== null) {
            $payload['details'] = $details;
        }
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}
