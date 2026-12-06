<?php
// Contact form endpoint: receives the enquiry as JSON and delivers it to the team inbox over SMTP.
// SMTP settings and the mailbox login live outside the web root in ~/contact-config.php, e.g.
//   <?php return [
//     'host' => 'smtp.office365.com', 'port' => 587, 'secure' => 'tls',   // or 465 + 'ssl'
//     'username' => 'mailbox@asiinnovexa.com', 'password' => '...',
//     'from' => 'mailbox@asiinnovexa.com',          // must be a mailbox the login may send as
//     'to' => 'connect@asiinnovexa.com',
//   ];
// Until 'host' is set the endpoint answers 503 and the page falls back to the visitor's email app.

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['success' => false, 'message' => 'Method not allowed.']);
}

$raw = file_get_contents('php://input', false, null, 0, 20000);
$in = json_decode((string) $raw, true);
if (!is_array($in)) {
    respond(400, ['success' => false, 'message' => 'Invalid request.']);
}

// Bots fill the hidden "website" field; pretend success and drop it.
if (trim((string) ($in['website'] ?? '')) !== '') {
    respond(200, ['success' => true]);
}

$clean = static fn ($v, int $max) => mb_substr(trim(str_replace(["\r", "\0"], '', (string) $v)), 0, $max);
$name    = $clean($in['name'] ?? '', 120);
$email   = $clean($in['email'] ?? '', 200);
$org     = $clean($in['org'] ?? '', 200);
$needs   = $clean($in['needs'] ?? '', 300);
$message = $clean($in['message'] ?? '', 5000);

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[\n<>]/', $name . $email)) {
    respond(400, ['success' => false, 'message' => 'Please check your name and email address.']);
}

// Light rate limit: 5 messages per IP per hour.
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
$bucket = sys_get_temp_dir() . '/asi-contact-' . hash('sha256', $ip);
$hits = array_filter(array_map('intval', @file($bucket, FILE_IGNORE_NEW_LINES) ?: []), static fn ($t) => $t > time() - 3600);
if (count($hits) >= 5) {
    respond(429, ['success' => false, 'message' => 'Too many messages. Please try again later.']);
}

$configPath = dirname(__DIR__, 2) . '/contact-config.php';
$config = is_readable($configPath) ? require $configPath : [];
if (!is_array($config) || empty($config['host']) || empty($config['username']) || empty($config['password'])) {
    respond(503, ['success' => false, 'configured' => false]);
}

$host   = (string) $config['host'];
$port   = (int) ($config['port'] ?? 587);
$secure = (string) ($config['secure'] ?? ($port === 465 ? 'ssl' : 'tls'));
$from   = (string) ($config['from'] ?? $config['username']);
$to     = (string) ($config['to'] ?? 'connect@asiinnovexa.com');

function readReply($socket): string
{
    $out = '';
    while (($line = fgets($socket, 1024)) !== false) {
        $out .= $line;
        if (strlen($line) < 4 || $line[3] === ' ') {
            break;
        }
    }
    return $out;
}

function cmd($socket, ?string $line, array $ok): string
{
    if ($line !== null) {
        fwrite($socket, $line . "\r\n");
    }
    $reply = readReply($socket);
    if (!in_array((int) substr($reply, 0, 3), $ok, true)) {
        throw new RuntimeException(trim($reply));
    }
    return $reply;
}

$subject = 'New enquiry from ' . $name;
$body = "Name: $name\nEmail: $email\nOrganization: " . ($org ?: '-') . "\nNeeds: " . ($needs ?: 'Not specified') . "\n\n" . ($message ?: '(no message)') . "\n\n-- \nSent from the contact form on asiinnovexa.com";
$encode = static fn (string $s) => '=?UTF-8?B?' . base64_encode($s) . '?=';

try {
    $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $socket = @stream_socket_client($remote, $errno, $errstr, 15);
    if (!$socket) {
        throw new RuntimeException("connect: $errstr");
    }
    stream_set_timeout($socket, 15);
    cmd($socket, null, [220]);
    cmd($socket, 'EHLO asiinnovexa.com', [250]);
    if ($secure === 'tls') {
        cmd($socket, 'STARTTLS', [220]);
        if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
            throw new RuntimeException('TLS negotiation failed');
        }
        cmd($socket, 'EHLO asiinnovexa.com', [250]);
    }
    cmd($socket, 'AUTH LOGIN', [334]);
    cmd($socket, base64_encode((string) $config['username']), [334]);
    cmd($socket, base64_encode((string) $config['password']), [235]);
    cmd($socket, "MAIL FROM:<$from>", [250]);
    cmd($socket, "RCPT TO:<$to>", [250, 251]);
    cmd($socket, 'DATA', [354]);

    $headers = [
        'Date: ' . date('r'),
        'From: ' . $encode('ASI Innovexa Website') . " <$from>",
        "To: <$to>",
        'Reply-To: ' . $encode($name) . " <$email>",
        'Subject: ' . $encode($subject),
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@asiinnovexa.com>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    $data = implode("\r\n", $headers) . "\r\n\r\n" . chunk_split(base64_encode($body)) . "\r\n.";
    cmd($socket, $data, [250]);
    cmd($socket, 'QUIT', [221]);
    fclose($socket);
} catch (Throwable $e) {
    error_log('Contact form SMTP delivery failed: ' . $e->getMessage());
    respond(502, ['success' => false, 'message' => 'We could not send your message right now.']);
}

$hits[] = time();
@file_put_contents($bucket, implode("\n", $hits));
respond(200, ['success' => true]);
