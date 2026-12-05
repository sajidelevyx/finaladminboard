<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, apikey');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Bitrix credentials
$bitrixWebhook = getenv('BITRIX24_WEBHOOK') ?: 'https://crm.asquared.ae/rest/6/se51vx22azw2dq1s/';
$supabaseUrl = 'https://qgxgtavkovqklijfpnfl.supabase.co';
$supabaseApiKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';

function normalizePhone($raw) {
    if (!$raw) return null;
    $digits = preg_replace('/[\x{0660}-\x{0669}]/u', '', $raw);
    $digits = preg_replace('/\D/', '', $digits);
    if (strpos($digits, '00') === 0) $digits = substr($digits, 2);
    if (strpos($digits, '9710') === 0 && strlen($digits) === 13) $digits = '971' . substr($digits, 4);
    if (strpos($digits, '05') === 0 && strlen($digits) === 10) $digits = '971' . substr($digits, 1);
    elseif (strpos($digits, '5') === 0 && strlen($digits) === 9) $digits = '971' . $digits;
    if (strlen($digits) >= 8) {
        return '+' . $digits;
    }
    return null;
}

$input = $_POST;
if (empty($input)) {
    $rawInput = file_get_contents('php://input');
    $input = json_decode($rawInput, true) ?: [];
}

$event = !empty($input['event']) ? $input['event'] : (!empty($_GET['event']) ? $_GET['event'] : null);
$leadId = null;

if (!empty($input['data']['FIELDS']['ID'])) {
    $leadId = $input['data']['FIELDS']['ID'];
} elseif (!empty($_GET['id'])) {
    $leadId = $_GET['id'];
}

if (!$leadId) {
    echo json_encode([
        'status' => 'ready',
        'message' => 'Bitrix24 Real-Time Webhook Endpoint Active',
        'timestamp' => date('c')
    ]);
    exit;
}

if ($event === 'ONCRMLEADDELETE') {
    $patchData = json_encode(['bitrix_id' => null, 'bitrix_status' => null]);
    $ch = curl_init("{$supabaseUrl}/rest/v1/canonical_owners?bitrix_id=eq." . urlencode($leadId));
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, 'PATCH');
    curl_setopt($ch, CURLOPT_POSTFIELDS, $patchData);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        "apikey: {$supabaseApiKey}",
        "Authorization: Bearer {$supabaseApiKey}",
        "Content-Type: application/json"
    ]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_exec($ch);
    curl_close($ch);

    echo json_encode(['success' => true, 'action' => 'unlinked', 'lead_id' => $leadId]);
    exit;
}

$getUrl = rtrim($bitrixWebhook, '/') . "/crm.lead.get.json?id=" . urlencode($leadId);
$ch = curl_init($getUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 10);
$res = curl_exec($ch);
curl_close($ch);

$leadData = json_decode($res, true);
if (empty($leadData['result'])) {
    echo json_encode(['error' => 'Lead not found in Bitrix', 'lead_id' => $leadId]);
    exit;
}

$lead = $leadData['result'];
$statusId = !empty($lead['STATUS_ID']) ? $lead['STATUS_ID'] : 'IN_PROCESS';

$matchedPhones = [];
if (!empty($lead['PHONE']) && is_array($lead['PHONE'])) {
    foreach ($lead['PHONE'] as $p) {
        $clean = normalizePhone($p['VALUE']);
        if ($clean) $matchedPhones[] = $clean;
    }
}

if (empty($matchedPhones)) {
    echo json_encode(['status' => 'no_phone', 'lead_id' => $leadId]);
    exit;
}

$updatedCount = 0;
foreach ($matchedPhones as $phone) {
    $patchData = json_encode([
        'bitrix_id' => (string)$leadId,
        'bitrix_status' => $statusId
    ]);

    $ch = curl_init("{$supabaseUrl}/rest/v1/canonical_owners?phone_normalized=eq." . urlencode($phone));
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, 'PATCH');
    curl_setopt($ch, CURLOPT_POSTFIELDS, $patchData);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        "apikey: {$supabaseApiKey}",
        "Authorization: Bearer {$supabaseApiKey}",
        "Content-Type: application/json"
    ]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpCode >= 200 && $httpCode < 300) {
        $updatedCount++;
    }

    $ch2 = curl_init("{$supabaseUrl}/rest/v1/owners_data?phone_normalized=eq." . urlencode($phone));
    curl_setopt($ch2, CURLOPT_CUSTOMREQUEST, 'PATCH');
    curl_setopt($ch2, CURLOPT_POSTFIELDS, $patchData);
    curl_setopt($ch2, CURLOPT_HTTPHEADER, [
        "apikey: {$supabaseApiKey}",
        "Authorization: Bearer {$supabaseApiKey}",
        "Content-Type: application/json"
    ]);
    curl_setopt($ch2, CURLOPT_RETURNTRANSFER, true);
    curl_exec($ch2);
    curl_close($ch2);
}

echo json_encode([
    'success' => true,
    'lead_id' => $leadId,
    'status' => $statusId,
    'phones' => $matchedPhones,
    'records_updated' => $updatedCount
]);