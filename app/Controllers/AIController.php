<?php
namespace App\Controllers;

use App\Helpers\ResponseHelper;
use App\Middleware\AdminMiddleware;
use App\Services\GroqAIService;
use App\Validators\Validator;

class AIController {
    private GroqAIService $aiService;

    public function __construct() {
        $this->aiService = new GroqAIService();
    }

    /**
     * Passenger AI Travel Assistant Chat Endpoint
     */
    public function chat(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['message']);

        $message = trim((string)$input['message']);
        $history = is_array($input['history'] ?? null) ? $input['history'] : [];

        $result = $this->aiService->chat($message, $history);
        ResponseHelper::json($result, 200);
    }

    /**
     * Natural Language Travel Search Parser
     */
    public function search(): void {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        Validator::requireFields($input, ['query']);

        $query = trim((string)$input['query']);
        $result = $this->aiService->parseNaturalLanguageSearch($query);
        ResponseHelper::json($result, 200);
    }

    /**
     * Administrative AI Analytics Insights
     */
    public function insights(): void {
        AdminMiddleware::requireAdmin();
        $result = $this->aiService->getAdminInsights();
        ResponseHelper::json($result, 200);
    }
}
