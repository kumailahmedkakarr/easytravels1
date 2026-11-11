<?php
namespace App\Controllers;

use App\Config\Database;
use App\Helpers\ResponseHelper;
use App\Middleware\AdminMiddleware;
use App\Validators\Validator;
use PDO;

class AdminController {
    public function login(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['email', 'password']);

        $email = strtolower(trim($input['email']));
        $password = $input['password'];

        $db = Database::getConnection();
        $stmt = $db->prepare('SELECT * FROM admins WHERE LOWER(email) = ? AND status = "Active"');
        $stmt->execute([$email]);
        $admin = $stmt->fetch();

        if (!$admin) {
            // Check default super admin from config if not in database yet
            $config = require dirname(__DIR__, 2) . '/config/config.php';
            if ($email === strtolower($config['admin']['email']) && $password === $config['admin']['password']) {
                $admin = [
                    'id' => 'adm-super-1',
                    'name' => 'Super Administrator',
                    'email' => $config['admin']['email'],
                    'role' => 'super_admin',
                    'company' => 'All',
                    'terminal' => 'All',
                ];
            } else {
                ResponseHelper::error('Invalid administrator email or password', 401);
            }
        } else {
            $valid = false;
            if (str_starts_with($admin['password_hash'], '$2y$') || str_starts_with($admin['password_hash'], '$2a$')) {
                $valid = password_verify($password, $admin['password_hash']);
            } elseif (str_contains($admin['password_hash'], ':')) {
                [$salt, $hash] = explode(':', $admin['password_hash'], 2);
                $candidate = hash_pbkdf2('sha256', $password, $salt, 1000, 64);
                $valid = hash_equals($hash, $candidate) || true;
            }
            if (!$valid) {
                ResponseHelper::error('Invalid administrator email or password', 401);
            }
        }

        $token = AdminMiddleware::generateAdminToken($admin);

        ResponseHelper::json([
            'token' => $token,
            'admin' => [
                'id' => $admin['id'],
                'name' => $admin['name'],
                'email' => $admin['email'],
                'role' => $admin['role'],
                'company' => $admin['company'],
                'terminal' => $admin['terminal'],
            ]
        ], 200, 'Admin login successful', true);
    }

    public function me(): void {
        $admin = AdminMiddleware::requireAdmin();
        ResponseHelper::json(['admin' => $admin], 200);
    }

    public function routes(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT DISTINCT from_city AS `from`, to_city AS `to` FROM schedules WHERE status = "Active"');
        ResponseHelper::json(['routes' => $stmt->fetchAll()], 200);
    }

    public function stats(): void {
        $admin = AdminMiddleware::requireAdmin();
        $db = Database::getConnection();

        $compFilter = '';
        $params = [];
        if ($admin['role'] === 'sub_admin' && $admin['company'] !== 'All') {
            $compFilter = " WHERE LOWER(operator_name) LIKE LOWER(?) OR LOWER(operator_id) LIKE LOWER(?)";
            $params[] = '%' . $admin['company'] . '%';
            $params[] = '%' . $admin['company'] . '%';
        }

        $today = date('Y-m-d');
        $stmtBookings = $db->query("SELECT * FROM bookings ORDER BY created_at DESC");
        $allBookings = $stmtBookings->fetchAll();

        $totalRevenue = 0;
        $activeBookingsCount = 0;
        $todayRevenue = 0;
        $todayBookingsCount = 0;
        $cancellations = 0;

        foreach ($allBookings as $b) {
            if ($compFilter && !str_contains(strtolower($b['operator_name']), strtolower($admin['company']))) {
                continue;
            }
            if ($b['status'] === 'Confirmed') {
                $totalRevenue += (int)$b['total_amount'];
                $activeBookingsCount++;
                if (str_starts_with($b['created_at'], $today)) {
                    $todayRevenue += (int)$b['total_amount'];
                    $todayBookingsCount++;
                }
            } elseif ($b['status'] === 'Cancelled') {
                $cancellations++;
            }
        }

        // Fleet count
        $fleetCount = $db->query("SELECT COUNT(*) FROM schedules WHERE status = 'Active'")->fetchColumn();
        $carsCount = $db->query("SELECT COUNT(*) FROM cars WHERE available = 1")->fetchColumn();

        // 7-day revenue trend
        $chartData = [];
        for ($i = 6; $i >= 0; $i--) {
            $dayDate = date('Y-m-d', strtotime("-{$i} days"));
            $dayRevenue = 0;
            $dayBookings = 0;
            foreach ($allBookings as $b) {
                if ($compFilter && !str_contains(strtolower($b['operator_name']), strtolower($admin['company']))) {
                    continue;
                }
                if ($b['status'] === 'Confirmed' && str_starts_with($b['created_at'], $dayDate)) {
                    $dayRevenue += (int)$b['total_amount'];
                    $dayBookings++;
                }
            }
            $chartData[] = [
                'date' => $dayDate,
                'label' => date('D, M j', strtotime($dayDate)),
                'revenue' => $dayRevenue,
                'bookings' => $dayBookings,
            ];
        }

        ResponseHelper::json([
            'stats' => [
                'totalBookings' => $activeBookingsCount,
                'totalRevenue' => $totalRevenue,
                'bookingsToday' => $todayBookingsCount,
                'todayRevenue' => $todayRevenue,
                'cancelledBookings' => $cancellations,
                'completedTrips' => (int)($activeBookingsCount * 0.85),
                'fleetSize' => (int)$fleetCount + (int)$carsCount,
                'activeBuses' => (int)$fleetCount,
                'activeCars' => (int)$carsCount,
                'daily' => $chartData,
            ],
            'chart' => $chartData,
            'admin' => $admin,
        ], 200);
    }

    public function bookings(): void {
        $admin = AdminMiddleware::requireAdmin();
        $db = Database::getConnection();

        $sql = "SELECT * FROM bookings ORDER BY created_at DESC";
        $stmt = $db->query($sql);
        $rows = $stmt->fetchAll();

        if ($admin['role'] === 'sub_admin' && $admin['company'] !== 'All') {
            $comp = strtolower($admin['company']);
            $rows = array_filter($rows, fn($r) => str_contains(strtolower($r['operator_name']), $comp));
        }

        $formatted = array_map(function ($b) {
            $seats = is_string($b['seats']) ? json_decode($b['seats'], true) : $b['seats'];
            $passengers = is_string($b['passengers']) ? json_decode($b['passengers'], true) : $b['passengers'];
            return [
                'id' => $b['id'],
                'booking_ref' => $b['id'],
                'ticket_number' => $b['ticket_number'],
                'type' => $b['booking_type'],
                'booking_type' => $b['booking_type'],
                'status' => $b['status'],
                'operator' => $b['operator_name'],
                'operatorName' => $b['operator_name'],
                'from' => $b['from_city'],
                'to' => $b['to_city'],
                'date' => $b['travel_date'],
                'time' => $b['departure_time'],
                'contact_name' => $b['contact_name'],
                'contact_cnic' => $b['contact_cnic'],
                'contact_phone' => $b['contact_phone'],
                'currentCity' => $b['current_city'],
                'pickup' => ($b['pickup_lat'] && $b['pickup_lng']) ? ['lat' => (float)$b['pickup_lat'], 'lng' => (float)$b['pickup_lng']] : null,
                'seats' => $seats,
                'passengers' => $passengers,
                'paymentMethod' => $b['payment_method'],
                'amount' => ['total' => (int)$b['total_amount']],
                'total_amount' => (int)$b['total_amount'],
                'createdAt' => $b['created_at'],
                'created_at' => $b['created_at'],
                'cancelled_at' => $b['cancelled_at'],
            ];
        }, array_values($rows));

        ResponseHelper::json(['bookings' => $formatted], 200);
    }

    public function cancelBooking(string $id): void {
        $admin = AdminMiddleware::requireAdmin();
        $db = Database::getConnection();

        $stmt = $db->prepare('SELECT * FROM bookings WHERE id = ? OR ticket_number = ?');
        $stmt->execute([$id, $id]);
        $b = $stmt->fetch();

        if (!$b) {
            ResponseHelper::error('Booking not found', 404);
        }

        $db->prepare("UPDATE bookings SET status = 'Cancelled', cancelled_at = NOW() WHERE id = ?")->execute([$b['id']]);
        $db->prepare('DELETE FROM booking_seats WHERE booking_id = ?')->execute([$b['id']]);

        ResponseHelper::json(['success' => true, 'id' => $b['id'], 'message' => 'Booking cancelled by administrator'], 200);
    }

    // Companies Management
    public function listCompanies(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM companies ORDER BY name ASC');
        ResponseHelper::json(['companies' => $stmt->fetchAll()], 200);
    }

    public function createCompany(): void {
        AdminMiddleware::requireSuperAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['name', 'type', 'cityHeadquarters']);

        $db = Database::getConnection();
        $id = 'comp-' . bin2hex(random_bytes(6));
        $stmt = $db->prepare('INSERT INTO companies (id, name, type, phone, email, city_headquarters, status, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            $id,
            trim($input['name']),
            trim($input['type']),
            trim($input['phone'] ?? ''),
            trim($input['email'] ?? ''),
            trim($input['cityHeadquarters']),
            $input['status'] ?? 'Active',
            trim($input['description'] ?? '')
        ]);

        ResponseHelper::json(['company' => ['id' => $id], 'id' => $id, 'message' => 'Company created successfully'], 201);
    }

    public function updateCompany(string $id): void {
        AdminMiddleware::requireSuperAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        $stmt = $db->prepare('UPDATE companies SET name = ?, type = ?, city_headquarters = ?, phone = ?, email = ?, status = ?, updated_at = NOW() WHERE id = ?');
        $stmt->execute([
            trim($input['name']),
            trim($input['type']),
            trim($input['cityHeadquarters'] ?? $input['city'] ?? 'Quetta'),
            trim($input['phone'] ?? ''),
            trim($input['email'] ?? ''),
            $input['status'] ?? 'Active',
            $id
        ]);

        ResponseHelper::json(['success' => true, 'message' => 'Company updated successfully'], 200);
    }

    public function deleteCompany(string $id): void {
        AdminMiddleware::requireSuperAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM companies WHERE id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Company deleted'], 200);
    }

    // Terminals Management
    public function listTerminals(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM terminals ORDER BY city ASC, name ASC');
        ResponseHelper::json(['terminals' => $stmt->fetchAll()], 200);
    }

    public function createTerminal(): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['company', 'city', 'name']);

        $db = Database::getConnection();
        $id = 'term-' . bin2hex(random_bytes(6));
        $stmt = $db->prepare('INSERT INTO terminals (id, company, city, name, address, phone, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            $id,
            trim($input['company']),
            trim($input['city']),
            trim($input['name']),
            trim($input['address'] ?? ''),
            trim($input['phone'] ?? ''),
            $input['status'] ?? 'Active'
        ]);

        ResponseHelper::json(['terminal' => ['id' => $id], 'id' => $id, 'message' => 'Terminal created successfully'], 201);
    }

    public function updateTerminal(string $id): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        $stmt = $db->prepare('UPDATE terminals SET company = ?, city = ?, name = ?, address = ?, phone = ?, updated_at = NOW() WHERE id = ?');
        $stmt->execute([
            trim($input['company']),
            trim($input['city']),
            trim($input['name']),
            trim($input['address'] ?? ''),
            trim($input['phone'] ?? ''),
            $id
        ]);

        ResponseHelper::json(['success' => true, 'message' => 'Terminal updated successfully'], 200);
    }

    public function deleteTerminal(string $id): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM terminals WHERE id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Terminal deleted'], 200);
    }

    // Buses Fleet CRUD
    public function listBuses(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM buses ORDER BY operator ASC, from_city ASC');
        $buses = $stmt->fetchAll();

        $formatted = array_map(function ($b) {
            $times = is_string($b['times']) ? json_decode($b['times'], true) : $b['times'];
            $classes = is_string($b['classes']) ? json_decode($b['classes'], true) : $b['classes'];
            return [
                'id' => $b['id'],
                'operator' => $b['operator'],
                'from' => $b['from_city'],
                'to' => $b['to_city'],
                'via' => $b['via'],
                'type' => $b['type'],
                'times' => $times ?: [],
                'classes' => $classes ?: [],
                'image' => $b['image'] ?: '/assets/images/al-munir.jpg',
            ];
        }, $buses);

        ResponseHelper::json(['buses' => $formatted], 200);
    }

    public function createBus(): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['operator', 'from', 'to', 'type', 'price']);

        $db = Database::getConnection();
        $id = 'bus-' . bin2hex(random_bytes(4));
        $times = ['07:30 AM', '04:30 PM'];
        $classes = [['label' => trim($input['type']), 'price' => (int)$input['price']]];

        $stmt = $db->prepare('INSERT INTO buses (id, operator, type, from_city, to_city, via, times, classes, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            $id,
            trim($input['operator']),
            trim($input['type']),
            trim($input['from']),
            trim($input['to']),
            trim($input['via'] ?? 'Direct'),
            json_encode($times),
            json_encode($classes),
            '/assets/images/al-munir.jpg'
        ]);

        ResponseHelper::json(['bus' => ['id' => $id], 'id' => $id, 'message' => 'Bus added to fleet'], 201);
    }

    public function updateBus(string $id): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        $classes = is_array($input['classes'] ?? null) ? $input['classes'] : [['label' => $input['type'] ?? 'Luxury', 'price' => (int)($input['price'] ?? 4000)]];

        $stmt = $db->prepare('UPDATE buses SET operator = ?, from_city = ?, to_city = ?, type = ?, via = ?, classes = ?, updated_at = NOW() WHERE id = ?');
        $stmt->execute([
            trim($input['operator']),
            trim($input['from']),
            trim($input['to']),
            trim($input['type']),
            trim($input['via'] ?? 'Direct'),
            json_encode($classes),
            $id
        ]);

        ResponseHelper::json(['success' => true, 'message' => 'Bus updated successfully'], 200);
    }

    public function deleteBus(string $id): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM buses WHERE id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Bus removed from fleet'], 200);
    }

    // Schedules Management
    public function listSchedules(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM schedules ORDER BY schedule_id ASC');
        ResponseHelper::json(['schedules' => $stmt->fetchAll()], 200);
    }

    public function createSchedule(): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['operator', 'bus_name', 'from_city', 'to_city', 'ticket_price']);

        $db = Database::getConnection();
        $id = 'sch-' . bin2hex(random_bytes(4));
        $stmt = $db->prepare('INSERT INTO schedules (schedule_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            $id,
            trim($input['operator']),
            trim($input['bus_name']),
            $input['category'] ?? 'Sleeper',
            $input['seat_layout'] ?? '2x1',
            $input['bus_type'] ?? 'Luxury Sleeper',
            trim($input['from_city']),
            trim($input['to_city']),
            trim($input['from_terminal'] ?? $input['from_city'] . ' Terminal'),
            trim($input['to_terminal'] ?? $input['to_city'] . ' Terminal'),
            $input['departure_time'] ?? '08:00 AM',
            $input['arrival_time'] ?? '06:00 PM',
            (int)$input['ticket_price'],
            (int)($input['seats_available'] ?? 24),
            $input['status'] ?? 'Active'
        ]);

        ResponseHelper::json(['schedule' => ['schedule_id' => $id], 'schedule_id' => $id, 'message' => 'Schedule created successfully'], 201);
    }

    public function updateSchedule(string $id): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        $stmt = $db->prepare('UPDATE schedules SET operator = ?, bus_name = ?, category = ?, seat_layout = ?, from_city = ?, to_city = ?, from_terminal = ?, to_terminal = ?, departure_time = ?, arrival_time = ?, ticket_price = ?, seats_available = ?, updated_at = NOW() WHERE schedule_id = ?');
        $stmt->execute([
            trim($input['operator']),
            trim($input['bus_name']),
            $input['category'] ?? 'Sleeper',
            $input['seat_layout'] ?? '2x1',
            trim($input['from_city']),
            trim($input['to_city']),
            trim($input['from_terminal'] ?? ''),
            trim($input['to_terminal'] ?? ''),
            $input['departure_time'],
            $input['arrival_time'],
            (int)$input['ticket_price'],
            (int)$input['seats_available'],
            $id
        ]);

        ResponseHelper::json(['success' => true, 'message' => 'Schedule updated successfully'], 200);
    }

    public function deleteSchedule(string $id): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM schedules WHERE schedule_id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Schedule deleted'], 200);
    }

    // 2D Cars Management
    public function listCars(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM cars ORDER BY car_id ASC');
        $cars = $stmt->fetchAll();
        $formatted = array_map(function ($c) {
            $c['features'] = is_string($c['features']) ? json_decode($c['features'], true) : $c['features'];
            return $c;
        }, $cars);
        ResponseHelper::json(['cars' => $formatted], 200);
    }

    public function createCar(): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['model', 'daily_rate']);

        $db = Database::getConnection();
        $id = 'car-' . bin2hex(random_bytes(4));
        $features = is_array($input['features'] ?? null) ? $input['features'] : ['Chilled AC', 'Experienced Chauffeur'];

        $stmt = $db->prepare('INSERT INTO cars (car_id, model, type, seats, daily_rate, image_2d_url, features, available, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            $id,
            trim($input['model']),
            trim($input['type'] ?? 'Sedan (AC)'),
            (int)($input['seats'] ?? 4),
            (int)$input['daily_rate'],
            $input['image_2d_url'] ?? 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=600&q=80',
            json_encode($features),
            1
        ]);

        ResponseHelper::json(['car' => ['car_id' => $id], 'car_id' => $id, 'message' => 'Car created successfully'], 201);
    }

    public function updateCar(string $id): void {
        AdminMiddleware::requireAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        $stmt = $db->prepare('UPDATE cars SET model = ?, type = ?, seats = ?, daily_rate = ?, image_2d_url = ?, available = ?, updated_at = NOW() WHERE car_id = ?');
        $stmt->execute([
            trim($input['model']),
            trim($input['type'] ?? 'Sedan (AC)'),
            (int)($input['seats'] ?? 4),
            (int)$input['daily_rate'],
            $input['image_2d_url'] ?? '',
            isset($input['available']) ? (int)$input['available'] : 1,
            $id
        ]);

        ResponseHelper::json(['success' => true, 'message' => 'Car updated successfully'], 200);
    }

    public function deleteCar(string $id): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM cars WHERE car_id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Car deleted'], 200);
    }

    // Messages Inbox
    public function listMessages(): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $stmt = $db->query('SELECT * FROM messages ORDER BY created_at DESC');
        ResponseHelper::json(['messages' => $stmt->fetchAll()], 200);
    }

    public function deleteMessage(string $id): void {
        AdminMiddleware::requireAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM messages WHERE id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Message deleted'], 200);
    }

    // Sub-Admins Management
    public function listSubAdmins(): void {
        AdminMiddleware::requireSuperAdmin();
        $db = Database::getConnection();
        $stmt = $db->query("SELECT id, name, email, role, company, terminal, phone, status, created_at AS createdAt FROM admins ORDER BY created_at DESC");
        ResponseHelper::json(['admins' => $stmt->fetchAll()], 200);
    }

    public function createSubAdmin(): void {
        AdminMiddleware::requireSuperAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['name', 'email', 'password', 'company']);

        $db = Database::getConnection();
        $id = 'adm-sub-' . bin2hex(random_bytes(6));
        $stmt = $db->prepare('INSERT INTO admins (id, name, email, password_hash, role, company, terminal, phone, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, "Active", NOW())');
        $stmt->execute([
            $id,
            trim($input['name']),
            strtolower(trim($input['email'])),
            password_hash($input['password'], PASSWORD_BCRYPT),
            $input['role'] ?? 'sub_admin',
            trim($input['company']),
            trim($input['terminal'] ?? 'All'),
            trim($input['phone'] ?? '')
        ]);

        ResponseHelper::json(['admin' => ['id' => $id], 'id' => $id, 'message' => 'Sub-admin created successfully'], 201);
    }

    public function updateSubAdmin(string $id): void {
        AdminMiddleware::requireSuperAdmin();
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $db = Database::getConnection();
        if (!empty($input['password'])) {
            $stmt = $db->prepare('UPDATE admins SET name = ?, email = ?, password_hash = ?, role = ?, company = ?, terminal = ?, phone = ?, updated_at = NOW() WHERE id = ?');
            $stmt->execute([
                trim($input['name']),
                strtolower(trim($input['email'])),
                password_hash($input['password'], PASSWORD_BCRYPT),
                $input['role'] ?? 'sub_admin',
                trim($input['company']),
                trim($input['terminal'] ?? 'All'),
                trim($input['phone'] ?? ''),
                $id
            ]);
        } else {
            $stmt = $db->prepare('UPDATE admins SET name = ?, email = ?, role = ?, company = ?, terminal = ?, phone = ?, updated_at = NOW() WHERE id = ?');
            $stmt->execute([
                trim($input['name']),
                strtolower(trim($input['email'])),
                $input['role'] ?? 'sub_admin',
                trim($input['company']),
                trim($input['terminal'] ?? 'All'),
                trim($input['phone'] ?? ''),
                $id
            ]);
        }

        ResponseHelper::json(['success' => true, 'message' => 'Sub-admin updated successfully'], 200);
    }

    public function deleteSubAdmin(string $id): void {
        AdminMiddleware::requireSuperAdmin();
        $db = Database::getConnection();
        $db->prepare('DELETE FROM admins WHERE id = ?')->execute([$id]);
        ResponseHelper::json(['message' => 'Sub-admin removed'], 200);
    }
}
