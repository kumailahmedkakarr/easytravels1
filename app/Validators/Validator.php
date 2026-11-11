<?php
namespace App\Validators;

use App\Helpers\ResponseHelper;

class Validator {
    public static function validateCnic(string $cnic): bool {
        return (bool) preg_match('/^[0-9]{5}-[0-9]{7}-[0-9]$/', trim($cnic));
    }

    public static function validateEmail(string $email): bool {
        return filter_var(trim($email), FILTER_VALIDATE_EMAIL) !== false;
    }

    public static function validatePhone(string $phone): bool {
        return strlen(trim($phone)) >= 7;
    }

    public static function sanitize(string $data): string {
        return htmlspecialchars(trim($data), ENT_QUOTES, 'UTF-8');
    }

    public static function requireFields(array $input, array $requiredFields): void {
        foreach ($requiredFields as $field) {
            if (!isset($input[$field]) || trim((string)$input[$field]) === '') {
                ResponseHelper::error("Field '{$field}' is required", 400);
            }
        }
    }
}
