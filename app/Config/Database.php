<?php
namespace App\Config;

use PDO;
use PDOException;

class Database {
    private static ?PDO $instance = null;
    private static array $config = [];

    public static function init(array $config): void {
        self::$config = $config;
    }

    public static function getConnection(): PDO {
        if (self::$instance === null) {
            if (empty(self::$config)) {
                $appConfig = require dirname(__DIR__, 2) . '/config/config.php';
                self::$config = $appConfig['database'];
            }

            $host = self::$config['host'] ?? '127.0.0.1';
            $port = self::$config['port'] ?? 3306;
            $db   = self::$config['database'] ?? 'easetraveling_db';
            $user = self::$config['username'] ?? 'root';
            $pass = self::$config['password'] ?? '';
            $charset = self::$config['charset'] ?? 'utf8mb4';

            $dsn = "mysql:host={$host};port={$port};dbname={$db};charset={$charset}";

            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
                PDO::ATTR_PERSISTENT         => false,
            ];

            try {
                self::$instance = new PDO($dsn, $user, $pass, $options);
            } catch (PDOException $e) {
                // If database doesn't exist yet, attempt auto-creation
                if ($e->getCode() === 1049) {
                    try {
                        $tempDsn = "mysql:host={$host};port={$port};charset={$charset}";
                        $tempPdo = new PDO($tempDsn, $user, $pass, $options);
                        $tempPdo->exec("CREATE DATABASE IF NOT EXISTS `{$db}` CHARACTER SET {$charset} COLLATE utf8mb4_unicode_ci");
                        self::$instance = new PDO($dsn, $user, $pass, $options);
                        return self::$instance;
                    } catch (PDOException) {
                        throw new PDOException("Database connection failed: " . $e->getMessage(), (int)$e->getCode());
                    }
                }
                throw new PDOException("Database connection failed: " . $e->getMessage(), (int)$e->getCode());
            }
        }

        return self::$instance;
    }

    public static function beginTransaction(): bool {
        return self::getConnection()->beginTransaction();
    }

    public static function commit(): bool {
        return self::getConnection()->commit();
    }

    public static function rollback(): bool {
        if (self::getConnection()->inTransaction()) {
            return self::getConnection()->rollBack();
        }
        return false;
    }

    public static function isConnected(): bool {
        try {
            self::getConnection()->query('SELECT 1');
            return true;
        } catch (\Throwable) {
            return false;
        }
    }
}
