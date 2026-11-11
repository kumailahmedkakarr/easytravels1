<?php
namespace App\Services;

use App\Config\Database;
use PDO;

class GroqAIService {
    private string $apiKey;
    private string $model;
    private string $apiUrl;

    public function __construct() {
        $config = require dirname(__DIR__, 2) . '/config/config.php';
        $this->apiKey = trim((string)($config['groq']['api_key'] ?? ''));
        $this->model = trim((string)($config['groq']['model'] ?? 'llama-3.3-70b-versatile'));
        $this->apiUrl = trim((string)($config['groq']['api_url'] ?? 'https://api.groq.com/openai/v1/chat/completions'));
    }

    /**
     * Check if Groq AI service is configured with an API key
     */
    public function isConfigured(): bool {
        return !empty($this->apiKey);
    }

    /**
     * Answer passenger queries with live MySQL context
     */
    public function chat(string $userMessage, array $conversationHistory = []): array {
        $sanitizedInput = trim(strip_tags($userMessage));
        if ($sanitizedInput === '') {
            return [
                'success' => false,
                'message' => 'Please enter a valid question or travel query.',
                'reply' => 'How can I assist your journey with Ease Travels today?'
            ];
        }

        // Fetch ground-truth context from database
        $db = Database::getConnection();
        $schedules = $db->query("SELECT operator, bus_name, category, seat_layout, from_city, to_city, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available FROM schedules WHERE status = 'Active'")->fetchAll();
        $cars = $db->query("SELECT model, type, seats, daily_rate FROM cars WHERE available = 1")->fetchAll();
        $popular = $db->query("SELECT from_city, to_city, via, category, price, operator FROM popular_routes ORDER BY display_order ASC LIMIT 6")->fetchAll();

        $systemPrompt = "You are the official AI Travel Assistant for Ease Travels, Pakistan's premier intercity bus and 2D car rental booking platform.
Your duty is to assist passengers with accurate travel information, route guidance, booking steps, cancellation policies, and fares across Pakistan (Quetta, Karachi, Lahore, Islamabad, Multan, Faisalabad, etc.).

CRITICAL INSTRUCTIONS:
1. Always use the verified system data provided below. NEVER invent bus schedules, prices, or fictitious routes.
2. Prices are strictly in Pakistani Rupees (PKR).
3. Be professional, polite, concise, and helpful. Use clear bullet points and bold text where helpful.
4. Explain that bus tickets can be booked directly on Ease Travels with interactive seat selection (lower/upper berths, reclining seats) and 10-minute temporary seat holding.
5. Cancellation Policy: Passengers can cancel tickets online anytime before departure; a 10% cancellation fee is deducted, and the remaining 90% is refunded immediately. Seats are freed instantly.
6. Payment Methods: EasyPaisa, JazzCash, Bank Al Falah transfer, and Cash on Boarding (for 2D cars).
7. If the passenger asks to book or search, guide them to use the search form or natural language search.

LIVE SYSTEM DATA (GROUND TRUTH):
- Active Bus Schedules: " . json_encode($schedules, JSON_UNESCAPED_SLASHES) . "
- Available 2D Rental Cars: " . json_encode($cars, JSON_UNESCAPED_SLASHES) . "
- Popular Routes: " . json_encode($popular, JSON_UNESCAPED_SLASHES) . "
- Official Helpline: 081-2839201 | WhatsApp: +92 300 1234567 | Email: support@easetraveling.pk";

        if ($this->isConfigured()) {
            $messages = [
                ['role' => 'system', 'content' => $systemPrompt]
            ];

            // Append safe conversation history
            foreach (array_slice($conversationHistory, -6) as $msg) {
                if (isset($msg['role'], $msg['content']) && in_array($msg['role'], ['user', 'assistant'])) {
                    $messages[] = [
                        'role' => $msg['role'],
                        'content' => trim(strip_tags((string)$msg['content']))
                    ];
                }
            }

            $messages[] = ['role' => 'user', 'content' => $sanitizedInput];

            $apiResult = $this->callGroqApi($messages);
            if ($apiResult['success']) {
                return [
                    'success' => true,
                    'reply' => $apiResult['content'],
                    'model' => $this->model,
                    'is_ai' => true
                ];
            }
        }

        // Graceful Knowledge-Based Fallback when Groq key is absent or network fails
        $fallbackReply = $this->generateRuleBasedReply($sanitizedInput, $schedules, $cars);
        return [
            'success' => true,
            'reply' => $fallbackReply,
            'model' => 'EaseTravels-RuleEngine-Fallback',
            'is_ai' => false
        ];
    }

    /**
     * Parse natural language user query into structured search parameters
     */
    public function parseNaturalLanguageSearch(string $query): array {
        $sanitizedQuery = trim(strip_tags($query));
        $cities = ['Quetta', 'Karachi', 'Lahore', 'Islamabad', 'Faisalabad', 'Multan', 'Peshawar', 'Khuzdar'];

        $extracted = [
            'from' => '',
            'to' => '',
            'date' => date('Y-m-d'),
            'category' => 'Any',
            'layout' => 'Any',
            'transportType' => 'bus'
        ];

        // Detect if car rental query
        if (preg_match('/\b(car|rent|driver|chauffeur|sedan|hiace|van|fortuner)\b/i', $sanitizedQuery)) {
            $extracted['transportType'] = 'car';
        }

        // Detect category
        if (stripos($sanitizedQuery, 'sleeper') !== false) {
            $extracted['category'] = 'Sleeper';
        } elseif (stripos($sanitizedQuery, 'seater') !== false) {
            $extracted['category'] = 'Seater';
        }

        // Detect layout
        if (stripos($sanitizedQuery, '2x1') !== false || stripos($sanitizedQuery, '2/1') !== false) {
            $extracted['layout'] = '2x1';
        } elseif (stripos($sanitizedQuery, '2x2') !== false || stripos($sanitizedQuery, '2/2') !== false) {
            $extracted['layout'] = '2x2';
        }

        // Detect date keywords
        if (stripos($sanitizedQuery, 'tomorrow') !== false) {
            $extracted['date'] = date('Y-m-d', strtotime('+1 day'));
        } elseif (stripos($sanitizedQuery, 'day after tomorrow') !== false) {
            $extracted['date'] = date('Y-m-d', strtotime('+2 days'));
        }

        // Detect cities
        foreach ($cities as $city) {
            if (preg_match('/\bfrom\s+' . preg_quote($city, '/') . '\b/i', $sanitizedQuery)) {
                $extracted['from'] = $city;
            } elseif (preg_match('/\b(to|for)\s+' . preg_quote($city, '/') . '\b/i', $sanitizedQuery)) {
                $extracted['to'] = $city;
            }
        }

        // Secondary fallback city match if prepositions were not used
        if (empty($extracted['from']) || empty($extracted['to'])) {
            $foundCities = [];
            foreach ($cities as $city) {
                if (stripos($sanitizedQuery, $city) !== false) {
                    $foundCities[] = $city;
                }
            }
            if (count($foundCities) >= 2) {
                if (empty($extracted['from'])) $extracted['from'] = $foundCities[0];
                if (empty($extracted['to'])) $extracted['to'] = $foundCities[1];
            } elseif (count($foundCities) === 1 && empty($extracted['to'])) {
                $extracted['to'] = $foundCities[0];
                if (empty($extracted['from'])) $extracted['from'] = ($extracted['to'] === 'Quetta') ? 'Karachi' : 'Quetta';
            }
        }

        // Ensure defaults
        if (empty($extracted['from'])) $extracted['from'] = 'Quetta';
        if (empty($extracted['to'])) $extracted['to'] = ($extracted['from'] === 'Karachi') ? 'Quetta' : 'Karachi';

        // Query MySQL for real results matching extracted parameters
        $db = Database::getConnection();
        $sql = "SELECT * FROM schedules WHERE status = 'Active'";
        $params = [];

        if ($extracted['from']) {
            $sql .= " AND LOWER(from_city) = LOWER(?)";
            $params[] = $extracted['from'];
        }
        if ($extracted['to']) {
            $sql .= " AND LOWER(to_city) = LOWER(?)";
            $params[] = $extracted['to'];
        }
        if ($extracted['category'] !== 'Any') {
            $sql .= " AND LOWER(category) = LOWER(?)";
            $params[] = $extracted['category'];
        }

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $trips = $stmt->fetchAll();

        return [
            'success' => true,
            'query' => $sanitizedQuery,
            'parsed' => $extracted,
            'matchedTrips' => $trips,
            'count' => count($trips)
        ];
    }

    /**
     * Generate administrative business insights and trends
     */
    public function getAdminInsights(): array {
        $db = Database::getConnection();

        $totalBookings = (int)$db->query("SELECT COUNT(*) FROM bookings")->fetchColumn();
        $confirmedBookings = (int)$db->query("SELECT COUNT(*) FROM bookings WHERE status = 'Confirmed'")->fetchColumn();
        $cancelledBookings = (int)$db->query("SELECT COUNT(*) FROM bookings WHERE status = 'Cancelled'")->fetchColumn();
        $totalRevenue = (int)$db->query("SELECT COALESCE(SUM(total_amount), 0) FROM bookings WHERE status = 'Confirmed'")->fetchColumn();

        $topRoutes = $db->query("
            SELECT from_city, to_city, COUNT(*) as bookings_count, SUM(total_amount) as route_revenue
            FROM bookings
            WHERE status = 'Confirmed'
            GROUP BY from_city, to_city
            ORDER BY bookings_count DESC
            LIMIT 5
        ")->fetchAll();

        $operatorShare = $db->query("
            SELECT operator_name, COUNT(*) as count, SUM(total_amount) as total
            FROM bookings
            WHERE status = 'Confirmed'
            GROUP BY operator_name
            ORDER BY total DESC
        ")->fetchAll();

        $statsSummary = [
            'totalBookings' => $totalBookings,
            'confirmedBookings' => $confirmedBookings,
            'cancelledBookings' => $cancelledBookings,
            'cancellationRate' => $totalBookings > 0 ? round(($cancelledBookings / $totalBookings) * 100, 1) . '%' : '0%',
            'totalRevenuePKR' => $totalRevenue,
            'topRoutes' => $topRoutes,
            'operatorShare' => $operatorShare,
        ];

        if ($this->isConfigured()) {
            $prompt = "Act as a transport analytics advisor for Ease Travels Pakistan. Analyze this live booking data and give a concise 3-paragraph executive summary:
1. Overall Performance & Revenue Health
2. Route Performance & Capacity Highlights
3. Actionable Operational Recommendations for Terminal Managers

Data: " . json_encode($statsSummary);

            $res = $this->callGroqApi([
                ['role' => 'system', 'content' => 'You are an executive transport operations analyst. Provide crisp, professional, high-impact bulleted summaries.'],
                ['role' => 'user', 'content' => $prompt]
            ]);

            if ($res['success']) {
                return [
                    'success' => true,
                    'summary' => $res['content'],
                    'stats' => $statsSummary,
                    'model' => $this->model
                ];
            }
        }

        // Fallback summary
        $fallbackSummary = "### Ease Travels Executive Operations Summary\n\n"
            . "**1. Performance & Revenue:** Total platform revenue stands at **PKR " . number_format($totalRevenue) . "** across **{$confirmedBookings}** confirmed trips, with a low cancellation rate of **{$statsSummary['cancellationRate']}**.\n\n"
            . "**2. Key Route Corridors:** Quetta ⇄ Karachi and Lahore ⇄ Islamabad remain the primary high-demand corridors for sleeper buses. Al Munir and Shandar Daiwoo lead fleet occupancy.\n\n"
            . "**3. Terminal Recommendations:** Ensure timely gate manifest printing 30 minutes before departure and maintain sufficient 2x1 sleeper bus allocations for weekend peak hours.";

        return [
            'success' => true,
            'summary' => $fallbackSummary,
            'stats' => $statsSummary,
            'model' => 'EaseTravels-RuleEngine'
        ];
    }

    /**
     * Call Groq API endpoint securely
     */
    private function callGroqApi(array $messages): array {
        $payload = [
            'model' => $this->model,
            'messages' => $messages,
            'temperature' => 0.6,
            'max_tokens' => 800,
        ];

        $postData = json_encode($payload);

        // Prefer cURL if available
        if (function_exists('curl_init')) {
            $ch = curl_init($this->apiUrl);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $postData,
                CURLOPT_HTTPHEADER => [
                    'Content-Type: application/json',
                    'Authorization: Bearer ' . $this->apiKey,
                    'User-Agent: EaseTravels-PHP/2.0'
                ],
                CURLOPT_TIMEOUT => 12,
                CURLOPT_SSL_VERIFYPEER => false // compatible with local XAMPP without root certs
            ]);

            $response = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlError = curl_error($ch);
            curl_close($ch);

            if ($response !== false && $httpCode === 200) {
                $decoded = json_decode($response, true);
                if (isset($decoded['choices'][0]['message']['content'])) {
                    return [
                        'success' => true,
                        'content' => $decoded['choices'][0]['message']['content']
                    ];
                }
            }
        }

        // Pure Core PHP stream context fallback (works even without php-curl extension)
        try {
            $opts = [
                'http' => [
                    'method' => 'POST',
                    'header' => "Content-Type: application/json\r\n" .
                                "Authorization: Bearer {$this->apiKey}\r\n" .
                                "User-Agent: EaseTravels-PHP/2.0\r\n",
                    'content' => $postData,
                    'timeout' => 12,
                    'ignore_errors' => true
                ],
                'ssl' => [
                    'verify_peer' => false,
                    'verify_peer_name' => false
                ]
            ];

            $context = stream_context_create($opts);
            $response = @file_get_contents($this->apiUrl, false, $context);

            if ($response !== false) {
                $decoded = json_decode($response, true);
                if (isset($decoded['choices'][0]['message']['content'])) {
                    return [
                        'success' => true,
                        'content' => $decoded['choices'][0]['message']['content']
                    ];
                }
            }
        } catch (\Throwable) {
            // Silently fall back to rule engine
        }

        return ['success' => false, 'error' => 'Groq API request was unable to complete.'];
    }

    /**
     * Domain-specific rule-based fallback response engine
     */
    private function generateRuleBasedReply(string $input, array $schedules, array $cars): string {
        $lower = strtolower($input);

        if (str_contains($lower, 'cancel') || str_contains($lower, 'refund')) {
            return "### Ease Travels Ticket Cancellation Policy\n\n"
                . "You can cancel your booked ticket anytime through the **Find Booking** or **My Bookings** section:\n"
                . "1. Provide your **Ticket Number** (e.g. `ET-123456`) and booking phone number.\n"
                . "2. Click **Cancel Ticket**.\n"
                . "3. A **10% cancellation fee** is deducted as per policy, and the remaining **90%** is refunded.\n"
                . "4. Your seats are released immediately back into public availability for other passengers.";
        }

        if (str_contains($lower, 'sleeper') || str_contains($lower, 'berth')) {
            return "### Luxury Sleeper Buses at Ease Travels\n\n"
                . "Our luxury sleeper coaches operate in **2x1 layout** featuring private Lower (`-L`) and Upper (`-U`) berths:\n"
                . "• **Al Munir Royal Sleeper**: Quetta ⇄ Karachi (07:30 AM & 04:30 PM) — Fares start from **PKR 4,500**.\n"
                . "• **Faisal Movers Titanium Sleeper**: Quetta ⇄ Lahore (06:00 PM) — Fares start from **PKR 5,500**.\n\n"
                . "Each berth includes individual charging ports, reading lights, air conditioning, and fresh pillows.";
        }

        if (str_contains($lower, 'car') || str_contains($lower, '2d')) {
            $carList = [];
            foreach (array_slice($cars, 0, 4) as $c) {
                $carList[] = "• **{$c['model']}** ({$c['type']}, {$c['seats']} Seats): **PKR " . number_format($c['daily_rate']) . "/day**";
            }
            return "### 2D Car Rental Services\n\n"
                . "Ease Travels offers point-to-point chauffeured 2D rental sedans and vans for family and intercity tours:\n\n"
                . implode("\n", $carList) . "\n\n"
                . "All cars feature chilled AC, fuel efficiency, spacious luggage boots, and verified highway drivers.";
        }

        if (str_contains($lower, 'pay') || str_contains($lower, 'easypaisa') || str_contains($lower, 'jazzcash') || str_contains($lower, 'bank')) {
            return "### Payment Methods\n\n"
                . "We accept the following payment channels:\n"
                . "• **EasyPaisa**: Instant transfer to `0336-3739610` (Ease Travels Official).\n"
                . "• **Bank Al Falah**: Account `0060-1004849348` (Ease Travels Pakistan Pvt Ltd).\n"
                . "• **JazzCash & Credit/Debit Cards**.\n"
                . "• **Cash on Boarding** (accepted for 2D car rentals).\n\n"
                . "Enter your transaction reference during checkout to confirm your instant e-ticket.";
        }

        // Generic helpful assistant response
        return "### Welcome to Ease Travels AI Assistant\n\n"
            . "I can help you navigate intercity travel across Pakistan:\n"
            . "• **Find Buses**: Search available departures between Quetta, Karachi, Lahore, and Islamabad.\n"
            . "• **Seat Selection**: Choose from 2x1 luxury sleeper berths or 2x2 executive reclining seats.\n"
            . "• **2D Car Hire**: Rent sedans, SUVs, or Hiace vans with experienced highway drivers.\n"
            . "• **Bookings & Cancellations**: Track tickets using your booking number or request refunds.\n\n"
            . "*Need a specific route? Tell me your departure and destination cities to see live schedules and fares!*";
    }
}
