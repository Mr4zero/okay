<?php
// OMIRO Admin Panel, primary original panel on omiro.site.je/admin (PHP).
// Same modules, data and charts as the Muse panel. Password set by owner
// on first run, only hash stored in admin-data/ (web-denied). No secret or
// contact detail in this file. Records snapshot labelled with sync date.
declare(strict_types=1);

$DATA_DIR = __DIR__ . '/admin-data';
$CONFIG   = $DATA_DIR . '/config.php';
$ATTEMPTS = $DATA_DIR . '/attempts.json';
$AUDIT    = $DATA_DIR . '/audit.json';
$IDLE_MAX = 1800;

header('X-Robots-Tag: noindex, nofollow, noarchive');
header('Cache-Control: no-store, private');
header('Referrer-Policy: no-referrer');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_name('omiro_admin');
session_start();

function e($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }
function csrf(): string {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}
function csrf_ok(): bool {
    return isset($_POST['csrf'], $_SESSION['csrf']) && hash_equals($_SESSION['csrf'], (string)$_POST['csrf']);
}
function load_config(string $file): ?array {
    if (!is_file($file)) return null;
    $c = include $file;
    return (is_array($c) && !empty($c['hash'])) ? $c : null;
}
function save_config(string $dir, string $file, string $hash): bool {
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $body = "<?php\n// OMIRO admin password hash. Web access denied via .htaccess.\nreturn "
        . var_export(['hash'=>$hash,'created'=>gmdate('c')], true) . ";\n";
    $tmp = $file . '.tmp-' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $body, LOCK_EX) === false) return false;
    @chmod($tmp, 0600);
    return @rename($tmp, $file);
}
function attempts(string $file): array {
    $raw = @file_get_contents($file);
    $a = $raw ? json_decode($raw, true) : null;
    return is_array($a) ? $a : [];
}
function attempt_key(): string { return hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown')); }
function locked_out(string $file): int {
    $a = attempts($file); $k = attempt_key();
    if (!isset($a[$k])) return 0;
    return (($a[$k]['c'] ?? 0) >= 5 && ($a[$k]['u'] ?? 0) > time())
        ? (int)ceil((($a[$k]['u']) - time()) / 60) : 0;
}
function record_fail(string $file): void {
    $a = attempts($file); $k = attempt_key();
    $c = ($a[$k]['c'] ?? 0) + 1;
    $a[$k] = ['c'=>$c, 'u'=>$c >= 5 ? time() + 900 : 0];
    @file_put_contents($file, json_encode($a), LOCK_EX);
}
function clear_fails(string $file): void {
    $a = attempts($file); unset($a[attempt_key()]);
    @file_put_contents($file, json_encode($a), LOCK_EX);
}
function audit_log(string $file, array $entry): void {
    $raw = @file_get_contents($file);
    $rows = $raw ? json_decode($raw, true) : [];
    if (!is_array($rows)) $rows = [];
    array_unshift($rows, $entry);
    $rows = array_slice($rows, 0, 300);
    @file_put_contents($file, json_encode($rows), LOCK_EX);
}
function audit_rows(string $file): array {
    $raw = @file_get_contents($file);
    $rows = $raw ? json_decode($raw, true) : [];
    return is_array($rows) ? $rows : [];
}

$config  = load_config($CONFIG);
$isSetup = $config === null;
$authed  = !empty($_SESSION['admin']) && (time() - (int)($_SESSION['seen'] ?? 0)) <= $IDLE_MAX;
if ($authed) $_SESSION['seen'] = time();
$error = ''; $notice = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = (string)($_POST['action'] ?? '');
    if (!csrf_ok()) {
        $error = 'Session expired. Please try again.';
    } elseif ($action === 'setup' && $isSetup) {
        $p1 = (string)($_POST['password'] ?? ''); $p2 = (string)($_POST['password2'] ?? '');
        if (strlen($p1) < 10) $error = 'Password must be at least 10 characters.';
        elseif (!hash_equals($p1, $p2)) $error = 'Passwords do not match.';
        elseif (!save_config($DATA_DIR, $CONFIG, password_hash($p1, PASSWORD_DEFAULT))) {
            $error = 'Server could not save the password (admin-data not writable). Check hosting permissions, then retry.';
        } else {
            session_regenerate_id(true);
            $_SESSION['admin'] = true; $_SESSION['seen'] = time();
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            header('Location: /admin'); exit;
        }
    } elseif ($action === 'login' && !$isSetup) {
        $wait = locked_out($ATTEMPTS);
        if ($wait > 0) $error = "Too many failed attempts. Try again in {$wait} minute(s).";
        elseif (password_verify((string)($_POST['password'] ?? ''), $config['hash'])) {
            clear_fails($ATTEMPTS);
            session_regenerate_id(true);
            $_SESSION['admin'] = true; $_SESSION['seen'] = time();
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            header('Location: /admin'); exit;
        } else { record_fail($ATTEMPTS); $error = 'Wrong password.'; }
    } elseif ($action === 'logout' && $authed) {
        $_SESSION = []; session_destroy();
        header('Location: /admin'); exit;
    } elseif ($action === 'change' && $authed && !$isSetup) {
        $cur = (string)($_POST['current'] ?? '');
        $p1 = (string)($_POST['password'] ?? ''); $p2 = (string)($_POST['password2'] ?? '');
        if (!password_verify($cur, $config['hash'])) $error = 'Current password is wrong.';
        elseif (strlen($p1) < 10) $error = 'New password must be at least 10 characters.';
        elseif (!hash_equals($p1, $p2)) $error = 'New passwords do not match.';
        elseif (!save_config($DATA_DIR, $CONFIG, password_hash($p1, PASSWORD_DEFAULT))) {
            $error = 'Server could not save the new password.';
        } else $notice = 'Password changed.';
    } elseif ($action === 'dispatch' && $authed) {
        $clean = function ($v, $max) { return mb_substr(trim(preg_replace('/[^\p{L}\p{N} .,_\/x+-]/u', '', (string)$v)), 0, $max); };
        audit_log($AUDIT, [
            'at' => gmdate('c'), 'actor' => 'Owner (website admin)',
            'target' => $clean($_POST['target'] ?? '', 20),
            'module' => $clean($_POST['module'] ?? '', 60),
            'record' => $clean($_POST['record'] ?? '', 120),
            'device' => $clean($_POST['device'] ?? '', 40),
            'screen' => $clean($_POST['screen'] ?? '', 20),
            'result' => 'Prompt copied, Muse opened by owner click. Direct send NOT CONNECTED.',
        ]);
        header('Content-Type: application/json');
        echo json_encode(['ok' => true]); exit;
    }
    $config  = load_config($CONFIG);
    $isSetup = $config === null;
    $authed  = !empty($_SESSION['admin']);
}

// ---------- Actual records, same data as Muse panel, synced 2026-12-30 ----------
$SNAPSHOT_DATE = '30 December 2026';
$PROSPECTS = [
    ['Bookland Rahwali Cantt','Gujranwala','Books and uniforms','Research complete','Top 5 review','Segment A, no website'],
    ['Awais Shopping Center','Gujranwala','Stationery','Research complete','Backlog','Segment A, no website'],
    ['ZH Kitchen','Gujranwala','Homemade food','Research complete','Backlog','Segment A, no website'],
    ['Ghazi Home Interior','Gujranwala','Home decor','Research complete','Backlog','Segment A, no website'],
    ['Abdul Kabir Commission Shop','Gujranwala','Wholesale vegetables','Research complete','Backlog','Segment A, no website'],
    ['WeDrink Gujranwala','Gujranwala','Beverages cafe','Research complete','Backlog','Segment A, no website'],
    ['Gujranwala Cheese and Foods','Gujranwala / Lahore','Frozen food wholesale','Research complete','Top 5 review','Segment A, no website'],
    ['United Gentlemen','Gujranwala','Men clothing','Research complete','Backlog','Segment A, no website'],
    ['Like Me Beauty Saloon','Gujranwala','Salon and training','Research complete','Backlog','Segment A, no website'],
    ['Shikarpur Swaad','Shikarpur','Pickle food brand','Research complete','Backlog','Segment A, no website'],
    ['MM Bakery','Lahore','Bakery','Suppressed, bounced','Do not contact','Segment B, website audit'],
    ['Sweet Cake House','Karachi','Custom cakes','Contacted 29 Dec','Top 5 review','Segment B, website audit'],
    ['Rounaq Art','Lahore / Swat','Custom furniture','Contacted 29 Dec','Backlog','Segment B, website audit'],
    ['Bella Care Salon','Lahore','Salon clinic','Contacted 29 Dec','Backlog','Segment B, website audit'],
    ['Citi International Furniture','Gujranwala','Furniture manufacturer','Contacted 29 Dec','Top 5 review','Segment B, website audit'],
    ['Cosmolux Clinic','Lahore','Hair and skin clinic','Contacted 29 Dec','Backlog','Segment B, website audit'],
    ['Desi Table, Mall of Gujranwala','Gujranwala','Restaurant','Research complete','Backlog','Segment B, website audit'],
    ['Multiwood','Lahore / Dubai','Office furniture','Contacted 29 Dec','Backlog','Segment B, website audit'],
    ['The Oasis Academy','Gujranwala','Entry test academy','Contacted 29 Dec','Backlog','Segment B, website audit'],
    ['Al.Falah Samosa Shop','Gujranwala','Snacks and tea','Research complete','Backlog','Segment B, website audit'],
];
$LEDGER = [
    ['MM Bakery','29 Dec 2026','Bounced, suppressed','No MX record on domain'],
    ['Sweet Cake House','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['Citi International Furniture','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['Rounaq Art','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['Multiwood','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['The Oasis Academy','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['Bella Care Salon','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
    ['Cosmolux Clinic','29 Dec 2026','Sent, no bounce','Delivery and reading not proven'],
];
$TEMPLATES = ['Cold guest post','Cold partnership','Product review pitch','Resource link outreach',
'Interview or podcast pitch','Warm introduction','Follow-up bump','Follow-up value add','Final follow-up',
'Outline send','Draft submission','Thank you after publish','Link policy negotiation','Correction reply',
'Welcome','Newsletter','New guide announcement','Partnership announcement','Re-engagement','Proposal cover',
'Meeting request','Status update','Invoice or payment reminder','Feedback request','No-website business outreach',
'Website audit outreach','Website service proposal','Hosting and domain offer','Hosting renewal reminder',
'Hosting transfer proposal','Website plus hosting plus domain','First outreach light glass'];
$NAV = [
    'Command' => ['overview'=>'Executive Dashboard','analytics'=>'Deep Analytics','search'=>'Global Search'],
    'Sales' => ['crm'=>'CRM Pipeline','clients'=>'Client 360','sales'=>'Sales and Deals','outreach'=>'Outreach Ledger'],
    'Communication' => ['email'=>'Email System','forms'=>'Forms and Inquiries','support'=>'Support Desk'],
    'Delivery' => ['projects'=>'Projects and Tasks','cms'=>'CMS Editorial','automation'=>'Automation'],
    'Money and Services' => ['finance'=>'Finance','hosting'=>'Hosting','domains'=>'Domains and Renewals'],
    'System' => ['audit'=>'Audit Log','database'=>'Database','settings'=>'Settings and Security'],
];
$ALL = [];
foreach ($NAV as $group) foreach ($group as $k=>$v) $ALL[$k] = $v;
$section = (string)($_GET['s'] ?? 'overview');
if (!isset($ALL[$section])) $section = 'overview';

// CSV export, authed only, formula-safe, no contact details
if ($authed && isset($_GET['export'])) {
    $kind = (string)$_GET['export'];
    $rows = [];
    if ($kind === 'prospects') { $rows[] = ['Business','City','Category','Stage','Priority','Segment'];
        foreach ($PROSPECTS as $p) $rows[] = $p; }
    elseif ($kind === 'ledger') { $rows[] = ['Business','Date','Status','Note'];
        foreach ($LEDGER as $r) $rows[] = $r; }
    elseif ($kind === 'templates') { $rows[] = ['Number','Template'];
        foreach ($TEMPLATES as $i=>$t) $rows[] = [$i+1,$t]; }
    if ($rows) {
        header('Content-Type: text/csv; charset=UTF-8');
        header('Content-Disposition: attachment; filename="omiro-' . $kind . '-2026-12-30.csv"');
        $out = fopen('php://output', 'w');
        foreach ($rows as $r) {
            $r = array_map(function($c){ $c=(string)$c;
                return preg_match('/^[=+\-@]/', $c) ? "'" . $c : $c; }, $r);
            fputcsv($out, $r);
        }
        fclose($out); exit;
    }
}

function badge(string $text, string $kind=''): void {
    echo '<span class="badge ' . e($kind) . '">' . e($text) . '</span>';
}
function bar(string $label, int $value, int $max, string $note, string $cls=''): void {
    $pct = $max > 0 ? round($value / $max * 100, 1) : 0;
    echo '<div class="bar-row" data-search="' . e(strtolower($label)) . '"><div class="bar-head"><span>' . e($label)
       . '</span><strong>' . e(number_format($value)) . ' <small>/ ' . e(number_format($max)) . ' (' . e($pct) . '%)</small></strong></div>'
       . '<div class="bar-track"><div class="bar-fill ' . e($cls) . '" style="width:' . e(max($pct, $value>0?2:0)) . '%"></div></div>'
       . '<p class="muted small">' . e($note) . '</p></div>';
}
function kpi(string $label, string $value, string $note, string $trend=''): void {
    echo '<div class="kpi" data-search="' . e(strtolower($label)) . '"><div class="kpi-top"><span>' . e($label)
       . '</span>' . ($trend ? '<span class="trend">' . e($trend) . '</span>' : '') . '</div>'
       . '<div class="v">' . e($value) . '</div><div class="n">' . e($note) . '</div></div>';
}
function zero_state(string $title, string $why, string $unlock): void {
    echo '<div class="zero"><div class="zero-v">0</div><div><strong>' . e($title) . '</strong>'
       . '<p class="muted small">' . e($why) . '</p><p class="small">' . e($unlock) . '</p></div></div>';
}
function ask_btns(string $module, string $record=''): void {
    echo '<div class="ask-row"><button class="btn small" type="button" data-ask="Muse" data-module="'
       . e($module) . '" data-record="' . e($record) . '">Ask Muse</button>'
       . '<button class="btn ghost small" type="button" data-ask="mimi" data-module="'
       . e($module) . '" data-record="' . e($record) . '">Ask mimi</button></div>';
}
function count_by(array $rows, int $idx): array {
    $c = [];
    foreach ($rows as $r) $c[$r[$idx]] = ($c[$r[$idx]] ?? 0) + 1;
    arsort($c); return $c;
}
$cityCounts = count_by($PROSPECTS, 1);
$stageCounts = count_by($PROSPECTS, 3);
$auditRows = $authed ? audit_rows($AUDIT) : [];
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>OMIRO Admin Panel</title>
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0f172a">
<link rel="icon" href="/omiro-mark.png">
<style>
:root{--bg:#f6f7f9;--surface:#fff;--border:#e3e6ec;--text:#101828;--muted:#5b6577;--faint:#8a93a6;
--accent:#4f46e5;--accent2:#0d9488;--warn:#b45309;--bad:#b42318;--ok:#027a48;--radius:14px;
--side:#0f172a;--side-text:#cbd5e1;--shadow:0 1px 2px rgba(16,24,40,.06),0 8px 24px rgba(16,24,40,.05)}
body.dark{--bg:#0b1020;--surface:#121a2e;--border:#24304d;--text:#f2f5fb;--muted:#a7b0c4;--faint:#7c869c;
--shadow:0 8px 24px rgba(0,0,0,.35)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;background:var(--bg);
color:var(--text);-webkit-font-smoothing:antialiased}
a{color:var(--accent)} .muted{color:var(--muted)} .small{font-size:13px}
.layout{display:grid;grid-template-columns:248px 1fr;min-height:100vh}
aside{background:var(--side);color:var(--side-text);padding:18px 14px calc(18px + env(safe-area-inset-bottom));
position:sticky;top:0;height:100vh;overflow-y:auto}
.brand{display:flex;align-items:center;gap:10px;padding:4px 8px 16px;border-bottom:1px solid rgba(255,255,255,.09)}
.brand img{height:32px;width:auto;max-width:110px;object-fit:contain}
.wordmark{font-size:19px;font-weight:800;letter-spacing:.14em;color:#fff}
.wordmark span{color:#2dd4bf}
.brand-sub{font-size:11.5px;color:#94a3b8}
.nav-group{margin-top:18px}
.nav-group h4{font-size:11px;text-transform:uppercase;letter-spacing:.09em;color:#7c8aa5;padding:0 10px 7px}
.nav-group a{display:flex;align-items:center;gap:9px;min-height:42px;padding:9px 10px;border-radius:9px;
color:var(--side-text);text-decoration:none;font-size:14.5px;font-weight:550}
.nav-group a:hover{background:rgba(255,255,255,.06);color:#fff}
.nav-group a.active{background:var(--accent);color:#fff}
.nav-dot{width:7px;height:7px;border-radius:50%;background:#475569;flex:none}
a.active .nav-dot{background:#5eead4}
main{padding:20px 22px calc(34px + env(safe-area-inset-bottom));min-width:0}
.topbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px}
.crumb{font-size:13px;color:var(--faint)}
h1{font-size:26px;letter-spacing:-.02em}
.sub{color:var(--muted);font-size:14.5px;margin:4px 0 18px;line-height:1.55;max-width:860px}
.spacer{flex:1}
.search{min-height:46px;min-width:230px;padding:11px 14px;border-radius:11px;border:1px solid var(--border);
background:var(--surface);color:var(--text);font-size:15px}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:650;
background:rgba(79,70,229,.10);color:var(--accent);border:1px solid rgba(79,70,229,.28);white-space:nowrap}
.badge.warn{background:rgba(180,83,9,.10);color:var(--warn);border-color:rgba(180,83,9,.32)}
.badge.bad{background:rgba(180,35,24,.09);color:var(--bad);border-color:rgba(180,35,24,.3)}
.badge.ok{background:rgba(2,122,72,.10);color:var(--ok);border-color:rgba(2,122,72,.3)}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);
padding:20px;margin-bottom:16px;box-shadow:var(--shadow)}
.card h2{font-size:16.5px;margin-bottom:5px;letter-spacing:-.01em}
.card h3{font-size:14.5px;margin:16px 0 8px}
.insight{border-left:3px solid var(--accent2);padding:10px 14px;background:rgba(13,148,136,.07);
border-radius:0 10px 10px 0;font-size:14px;line-height:1.55;margin-top:14px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:16px}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:16px;box-shadow:var(--shadow)}
.kpi-top{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted);font-weight:650;
text-transform:uppercase;letter-spacing:.05em}
.trend{color:var(--accent2);text-transform:none;letter-spacing:0}
.kpi .v{font-size:30px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin-top:5px}
.kpi .n{font-size:12.5px;color:var(--faint);margin-top:5px;line-height:1.45}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.bar-row{margin:15px 0}
.bar-head{display:flex;justify-content:space-between;gap:10px;font-size:14.5px;margin-bottom:6px}
.bar-head small{color:var(--faint);font-weight:500}
.bar-track{height:10px;border-radius:999px;background:rgba(120,130,150,.18);overflow:hidden}
.bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),var(--accent2))}
.bar-fill.warn{background:linear-gradient(90deg,#d97706,#f59e0b)}
.bar-fill.bad{background:linear-gradient(90deg,#b42318,#f04438)}
table{width:100%;border-collapse:collapse;font-size:14.5px}
th,td{text-align:left;padding:11px 10px;border-bottom:1px solid var(--border);vertical-align:top}
th{color:var(--faint);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
tr[data-search]:hover td{background:rgba(79,70,229,.035)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 20px;
border-radius:11px;border:0;cursor:pointer;font-size:15px;font-weight:650;background:var(--accent);
color:#fff;text-decoration:none}
.btn.ghost{background:transparent;border:1px solid var(--border);color:var(--text)}
.btn.small{min-height:44px;padding:9px 14px;font-size:14px}
.ask-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
input[type=password]{width:100%;min-height:52px;padding:13px 15px;border-radius:11px;border:1px solid var(--border);
background:var(--surface);color:var(--text);font-size:16px;margin:6px 0 14px}
label{font-size:14px;color:var(--muted);font-weight:600}
.alert{padding:13px 15px;border-radius:11px;margin-bottom:16px;font-size:14.5px;line-height:1.5}
.alert.err{background:rgba(180,35,24,.09);border:1px solid rgba(180,35,24,.35);color:var(--bad)}
.alert.ok{background:rgba(2,122,72,.09);border:1px solid rgba(2,122,72,.35);color:var(--ok)}
ul.plain{list-style:none} ul.plain li{padding:9px 0;border-bottom:1px solid var(--border);font-size:14.5px;line-height:1.5}
.zero{display:flex;gap:16px;align-items:flex-start;padding:8px 0}
.zero-v{font-size:40px;font-weight:800;color:var(--faint);line-height:1}
.heat{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:12px}
.heat div{aspect-ratio:1.5;border-radius:7px;background:rgba(120,130,150,.16);display:flex;align-items:center;
justify-content:center;font-size:11.5px;color:var(--muted);font-weight:650}
.heat div.hot{background:rgba(79,70,229,.75);color:#fff}
.heat div.mid{background:rgba(13,148,136,.45);color:#fff}
.funnel{display:grid;gap:8px;margin-top:12px}
.funnel div{border-radius:10px;padding:13px 16px;color:#fff;font-weight:650;display:flex;
justify-content:space-between;gap:10px;font-size:14.5px}
.login-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px 16px;
background:radial-gradient(900px 520px at 15% -10%,rgba(79,70,229,.22),transparent 60%),
radial-gradient(760px 480px at 90% 110%,rgba(13,148,136,.16),transparent 60%),#0f172a}
.login{width:100%;max-width:440px}
.login .card{padding:34px 28px 26px}
.login-brand{text-align:center;color:#fff;margin-bottom:18px}
.lock{width:54px;height:54px;border-radius:15px;display:flex;align-items:center;justify-content:center;
background:rgba(79,70,229,.12);border:1px solid var(--border);margin-bottom:16px}
.lock svg{width:25px;height:25px;stroke:var(--accent);fill:none;stroke-width:1.8;stroke-linecap:round}
.verdict{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:16px}
.verdict .big{font-size:21px;font-weight:800;letter-spacing:-.01em;line-height:1.3}
.priority{list-style:none}
.priority li{display:flex;gap:11px;padding:11px 0;border-bottom:1px solid var(--border);font-size:14.5px;line-height:1.5}
.priority li:last-child{border-bottom:0}
.p-tag{flex:none;height:fit-content;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:750;
background:rgba(180,35,24,.10);color:var(--bad);border:1px solid rgba(180,35,24,.32)}
.p-tag.p1{background:rgba(180,83,9,.10);color:var(--warn);border-color:rgba(180,83,9,.32)}
.p-tag.p2{background:rgba(79,70,229,.10);color:var(--accent);border-color:rgba(79,70,229,.28)}
.mobile-nav{display:none}
footer{color:var(--faint);font-size:12.5px;line-height:1.6;margin-top:8px}
@media(max-width:900px){
  .layout{grid-template-columns:1fr}
  aside{display:none}
  main{padding:16px 14px calc(96px + env(safe-area-inset-bottom))}
  .grid2,.grid3,.verdict{grid-template-columns:1fr}
  .kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .kpi{padding:13px}.kpi .v{font-size:25px}.card{padding:16px}
  .funnel div{flex-wrap:wrap;padding:12px 13px}
  h1{font-size:23px}
  .search{min-width:0;width:100%}
  table,thead,tbody,tr,td{display:block;width:100%}
  thead{display:none}
  tr[data-search]{border:1px solid var(--border);border-radius:12px;padding:9px 13px;margin-bottom:10px}
  td{border:0;padding:5px 0;display:flex;justify-content:space-between;gap:14px}
  td::before{content:attr(data-label);color:var(--faint);font-size:12px;font-weight:650;
  text-transform:uppercase;letter-spacing:.05em;padding-top:2px;flex:none}
  .mobile-nav{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:20;background:var(--side);
  padding:8px 8px calc(8px + env(safe-area-inset-bottom));gap:6px;overflow-x:auto;scrollbar-width:none}
  .mobile-nav::-webkit-scrollbar{display:none}
  .mobile-nav a{flex:none;min-height:48px;display:flex;align-items:center;padding:10px 15px;border-radius:999px;
  color:var(--side-text);text-decoration:none;font-size:14px;font-weight:600}
  .mobile-nav a.active{background:var(--accent);color:#fff}
}
</style>
</head>
<body>
<?php if (!$authed): ?>
<div class="login-wrap"><main class="login">
  <div class="login-brand">
    <img src="/omiro-logo.png" alt="OMIRO" style="height:38px;max-width:150px;object-fit:contain" onerror="this.remove()">
    <div class="wordmark">OMIR<span>O</span></div>
    <div class="small" style="color:#94a3b8">Primary Admin Panel · omiro.site.je/admin</div>
  </div>
  <div class="card">
    <div class="lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="10.5" width="16" height="10" rx="2.5"></rect><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"></path><circle cx="12" cy="15.5" r="1.6"></circle></svg></div>
    <?php if ($error): ?><div class="alert err"><?= e($error) ?></div><?php endif; ?>
    <?php if ($isSetup): ?>
      <h2 style="font-size:21px;margin-bottom:8px">Set your admin password</h2>
      <p class="muted" style="line-height:1.55;margin-bottom:18px">First time setup for the primary
      OMIRO panel at <strong>omiro.site.je/admin</strong>. Only a secure hash is stored on the server.
      Set it now, before anyone else opens this page.</p>
      <form method="post" action="/admin" autocomplete="off">
        <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
        <input type="hidden" name="action" value="setup">
        <label for="p1">New password (minimum 10 characters)</label>
        <input type="password" id="p1" name="password" required minlength="10" autocomplete="new-password">
        <label for="p2">Repeat password</label>
        <input type="password" id="p2" name="password2" required minlength="10" autocomplete="new-password">
        <button class="btn" type="submit" style="width:100%">Set password and open panel</button>
      </form>
    <?php else: ?>
      <h2 style="font-size:21px;margin-bottom:8px">Admin Panel</h2>
      <p class="muted" style="line-height:1.55;margin-bottom:18px">Enter your admin password.
      The full panel opens here on omiro.site.je.</p>
      <form method="post" action="/admin" autocomplete="off">
        <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
        <input type="hidden" name="action" value="login">
        <label for="p1">Password</label>
        <input type="password" id="p1" name="password" required autocomplete="current-password" autofocus>
        <button class="btn" type="submit" style="width:100%">Unlock panel</button>
      </form>
    <?php endif; ?>
    <p class="small muted" style="margin-top:18px;line-height:1.6">Authorised access only.
    5 wrong attempts lock sign in for 15 minutes. Panel locks after 30 minutes idle.</p>
  </div>
</main></div>
<?php else: ?>
<div class="layout">
<aside>
  <div class="brand">
    <img src="/omiro-logo.png" alt="OMIRO" onerror="this.remove()">
    <div><div class="wordmark">OMIR<span>O</span></div>
    <div class="brand-sub">Primary Admin Panel</div></div>
  </div>
  <?php foreach ($NAV as $group => $items): ?>
    <nav class="nav-group"><h4><?= e($group) ?></h4>
    <?php foreach ($items as $key => $label): ?>
      <a href="/admin?s=<?= e($key) ?>" class="<?= $section===$key?'active':'' ?>">
      <span class="nav-dot"></span><?= e($label) ?></a>
    <?php endforeach; ?></nav>
  <?php endforeach; ?>
  <div class="nav-group"><h4>Session</h4>
    <a href="#" id="themeToggle"><span class="nav-dot"></span>Dark / Light</a>
  </div>
</aside>
<main>
  <div class="topbar">
    <div>
      <div class="crumb">OMIRO Business Operating System / <?= e($ALL[$section]) ?></div>
      <h1><?= e($ALL[$section]) ?></h1>
    </div>
    <div class="spacer"></div>
    <input class="search" id="globalSearch" type="search" placeholder="Search this page records" aria-label="Search records">
    <?php badge('Data synced ' . $SNAPSHOT_DATE); ?>
    <form method="post" action="/admin" style="display:inline">
      <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
      <input type="hidden" name="action" value="logout">
      <button class="btn ghost small" type="submit">Lock / Logout</button>
    </form>
  </div>
  <p class="sub">Primary original panel, same modules, same data and same charts as the Muse panel.
  Records snapshot synced <?= e($SNAPSHOT_DATE) ?>, manual sync label clear hai. Zero, NOT TESTED aur
  NOT CONNECTED values honest dikhte hain, demo data kabhi nahi.</p>
  <?php if ($error): ?><div class="alert err"><?= e($error) ?></div><?php endif; ?>
  <?php if ($notice): ?><div class="alert ok"><?= e($notice) ?></div><?php endif; ?>
  <p id="askmsg" class="small muted" role="status" style="margin-bottom:10px"></p>

<?php if ($section === 'overview'): ?>
  <div class="card verdict">
    <div><h2>Executive verdict, 30 Dec 2026</h2>
      <p class="big">Phase 1 publication active hai. Scale ready hai, proof abhi nahi.</p>
      <p class="muted small" style="margin-top:8px;line-height:1.6">806 articles publish hain lekin
      Search Console mein sirf 1 of 1,052 discovered indexed hai (0.1%). Outreach mein 7 contacted,
      replies 0. Clients 0, revenue none recorded. Agla kaam volume nahi, indexing aur reply proof hai.</p>
      <p style="margin-top:10px"><?php badge('Phase 1 active','ok'); ?> <?php badge('Phase 2/3 approval pending','warn'); ?>
      <?php badge('Manual sync snapshot','warn'); ?></p></div>
    <div><h2>Asal blocker</h2>
      <?php bar('Indexed',1,1052,'1,051 discovered URLs indexed nahi. Impressions 17, clicks 0, position 13.1.','bad'); ?>
      <?php bar('Reply rate',0,7,'0 of 7 contacted. Day 4 follow-up 2 Jan, exact approval lazmi.','bad'); ?>
      <p class="small muted">Source: Search Console read 30 Dec, CRM ledger 29 Dec. Live API NOT CONNECTED.</p></div>
    <div><h2>Aj ka faisla sirf owner ka</h2>
      <ul class="plain">
        <li>30 to 40 articles ka period confirm <?php badge('Pending','warn'); ?></li>
        <li>Zero-cost SEO stack ya paid data <?php badge('Pending','warn'); ?></li>
        <li>Day 4 follow-up exact text approval <?php badge('2 Jan','warn'); ?></li>
      </ul></div>
  </div>
  <section class="kpis">
    <?php kpi('Articles','806','24 categories, 138 developer guides','site count 30 Dec'); ?>
    <?php kpi('Prospects','20','Contacted 7 (35%), suppressed 1 (5%)','CRM records'); ?>
    <?php kpi('Clients','0','Revenue none recorded','actual, no fake'); ?>
    <?php kpi('Indexed','1','of 1,052 discovered (0.1%)','GSC 30 Dec'); ?>
    <?php kpi('Outreach sent','7','of 8 attempted, 1 bounced, replies 0','ledger 29 Dec'); ?>
    <?php kpi('Templates','32','64 template mails in ledger','delivery NOT proven'); ?>
  </section>
  <div class="card"><h2>Next actions, priority order</h2>
    <p class="muted small">Har action ka owner aur approval gate clear hai. Approval wala kaam confirm kiye baghair nahi hoga.</p>
    <ul class="priority">
      <li><span class="p-tag">P0</span><span><strong>Indexing evidence:</strong> sitemap children aur indexed URL verify karo,
      internal linking se priority pages ko support do. Owner Muse + mimi. Resubmit ya request indexing sirf Usama approval se.</span></li>
      <li><span class="p-tag">P0</span><span><strong>Day 4 follow-up, 2 Jan:</strong> 7 contacted prospects ke liye exact recipient,
      subject aur body tayyar karke Usama approval lo. MM Bakery suppressed rahega, email nahi jayega.</span></li>
      <li><span class="p-tag p1">P1</span><span><strong>Segment A gap:</strong> 10 prospects mein contacted 0 hai.
      Pehle research aur exact problem evidence, phir outreach approval. Bookland aur Gujranwala Cheese WhatsApp route alag approval.</span></li>
      <li><span class="p-tag p1">P1</span><span><strong>Measurement fresh check:</strong> GA4 current NOT TESTED, Bing sitemap Processing.
      Signed-in evidence ke baghair traffic ya organic growth claim nahi.</span></li>
      <li><span class="p-tag p2">P2</span><span><strong>Content pace faisla:</strong> 30 to 40 target ka period aur zero-cost ya paid
      SEO data confirm karo, quality gates har surat barqarar.</span></li>
    </ul>
    <?php ask_btns('Executive Dashboard'); ?>
  </div>
  <div class="grid2">
    <div class="card"><h2>Sales funnel, denominator har stage par</h2>
      <p class="muted small">Actual CRM records. Drop-off yahi hai, contacted ke baad reply zero.
      Zero stages label parhne ke liye minimum width par hain, asal value 0 hai.</p>
      <div class="funnel">
        <div style="background:#312e81;width:100%"><span>Prospects researched</span><span>20 / 20 (100%)</span></div>
        <div style="background:#4f46e5;width:35%;min-width:190px"><span>Contacted</span><span>7 / 20 (35%)</span></div>
        <div style="background:#b42318;width:35%;min-width:190px"><span>Replies</span><span>0 / 7 (0%)</span></div>
        <div style="background:#64748b;width:35%;min-width:190px"><span>Clients won</span><span>0 / 20 (0%)</span></div>
      </div>
      <div class="insight"><strong>Insight:</strong> Segment A contacted 0 hai, saari outreach Segment B par gayi.
      Next action Day 4 follow-up 2 Jan, exact approval ke sath.</div>
      <?php ask_btns('Executive Dashboard'); ?>
    </div>
    <div class="card"><h2>Search visibility funnel</h2>
      <p class="muted small">Search Console read 30 Dec 2026. Live API NOT CONNECTED.</p>
      <?php bar('Discovered URLs',1052,1052,'Sitemap Success. Blog 803, categories 24, core 225 read time par.'); ?>
      <?php bar('Indexed',1,1052,'Indexing asal blocker hai, article volume nahi.','bad'); ?>
      <?php bar('Impressions 28 days',17,1052,'17 impressions, clicks 0, CTR 0%, average position 13.1. Bar discovered ke against hai.','warn'); ?>
      <div class="insight"><strong>Insight:</strong> 806 articles ke against 1 indexed. Pehle indexing evidence,
      phir paid keyword data ka faisla.</div>
    </div>
  </div>
  <div class="grid3">
    <div class="card"><h2>Prospects by city</h2>
      <?php foreach ($cityCounts as $city=>$n) bar($city,$n,20,'CRM records se computed.'); ?>
    </div>
    <div class="card"><h2>Pipeline stages</h2>
      <?php foreach ($stageCounts as $stage=>$n) bar($stage,$n,20,'Stage conversion denominator 20.'); ?>
    </div>
    <div class="card"><h2>Data confidence</h2>
      <ul class="plain">
        <li>Articles 806, prospects 20, ledger 8 <?php badge('Actual records','ok'); ?></li>
        <li>Search Console 1,052 / 1 / 17 / 0 <?php badge('Read 30 Dec','warn'); ?></li>
        <li>GA4 current, keyword volume <?php badge('NOT TESTED','bad'); ?></li>
        <li>GSC, GA4, Bing API, direct send <?php badge('NOT CONNECTED','bad'); ?></li>
      </ul>
      <div class="insight"><strong>Insight:</strong> Dashboard manual sync snapshot hai.
      Fresh measurement ke baghair growth claim nahi banta.</div>
    </div>
  </div>

<?php elseif ($section === 'analytics'): ?>
  <section class="kpis">
    <?php kpi('Discovered','1,052','Search Console 30 Dec','sitemap success'); ?>
    <?php kpi('Indexed','1','0.1% of discovered','blocker'); ?>
    <?php kpi('Impressions','17','28 days, clicks 0','position 13.1'); ?>
    <?php kpi('GA4 views','70','29 Dec, sessions 8','organic 0'); ?>
    <?php kpi('Reply rate','0%','0 of 7 contacted','follow-up due'); ?>
    <?php kpi('Articles','806','Crypto 68, Security 87','24 categories'); ?>
  </section>
  <div class="grid2">
    <div class="card"><h2>CRM cohort analysis</h2>
      <?php bar('Contacted cohort',7,20,'29 Dec outreach, replies 0, bounce 1 alag suppressed.'); ?>
      <?php bar('Not contacted',12,20,'Segment A 10 plus Segment B 2 research complete.','warn'); ?>
      <?php bar('Suppressed',1,20,'MM Bakery, do not contact by email.','bad'); ?>
      <?php bar('Top 5 review priority',5,20,'Backlog 15 of 20.'); ?>
      <div class="insight"><strong>Insight:</strong> Backlog 75% hai. Volume se pehle reply aur indexing proof chahiye.</div>
    </div>
    <div class="card"><h2>Follow-up aging heatmap</h2>
      <p class="muted small">Contacted 7 prospects, har cell ek follow-up window. Dark cell matlab due action.</p>
      <div class="heat">
        <div>29 Dec sent</div><div>Day 1</div><div>Day 2</div><div>Day 3</div>
        <div class="hot">Day 4 due</div><div>Day 11</div><div>Day 18</div>
        <div class="mid">7 sent</div><div>0 reply</div><div>0 reply</div><div>0 reply</div>
        <div class="hot">2 Jan</div><div>9 Jan</div><div>16 Jan</div>
      </div>
      <div class="insight"><strong>Action:</strong> Day 4 follow-up exact recipient, subject, body approval ke baghair send nahi.</div>
    </div>
  </div>
  <div class="grid2">
    <div class="card"><h2>GA4 snapshot comparison, labelled</h2>
      <p class="muted small">Daily series ka jhoota claim nahi, sirf do dated snapshots.</p>
      <?php bar('Views 28 Dec',558,558,'Active 7, new 4, sessions 23, engaged 20, key events 0.'); ?>
      <?php bar('Views 29 Dec',70,558,'Active 3, new 1, sessions 8, organic 0.','warn'); ?>
      <?php bar('Organic sessions 29 Dec',0,8,'Organic growth proven nahi.','bad'); ?>
    </div>
    <div class="card"><h2>Content concentration</h2>
      <?php bar('Security',87,806,'Defensive banking security included.'); ?>
      <?php bar('Crypto and Fintech',68,806,'JazzCash, Easypaisa, banks coverage.'); ?>
      <?php bar('Other categories combined',651,806,'22 remaining categories, developer guides 138 alag count.'); ?>
      <p style="margin-top:12px"><?php badge('Bing sitemap Processing','warn'); ?>
      <?php badge('Keyword volume NOT TESTED','bad'); ?> <?php badge('Current GA4 NOT TESTED','bad'); ?></p>
    </div>
  </div>
  <div class="card"><h2>Export actual records</h2>
    <p class="muted small" style="margin-bottom:14px">CSV formula-safe hai, contact details included nahi.</p>
    <a class="btn small" href="/admin?export=prospects">Prospects CSV</a>
    <a class="btn ghost small" href="/admin?export=ledger">Ledger CSV</a>
    <a class="btn ghost small" href="/admin?export=templates">Templates CSV</a>
    <?php ask_btns('Deep Analytics'); ?>
  </div>

<?php elseif ($section === 'crm' || $section === 'clients' || $section === 'sales'): ?>
  <section class="kpis">
    <?php kpi('Prospects','20','Segment A 10, Segment B 10'); ?>
    <?php kpi('Contacted','7','All Segment B, 29 Dec'); ?>
    <?php kpi('Replies','0','Reply rate 0 of 7'); ?>
    <?php kpi('Clients','0','Client 360 unlocks on first won deal'); ?>
    <?php kpi('Deals','0','No proposal or quotation sent'); ?>
    <?php kpi('Suppressed','1','MM Bakery do not contact'); ?>
  </section>
  <div class="card"><h2>CRM Pipeline, 20 prospects</h2>
    <p class="muted small" style="margin-bottom:14px">Contact details public-hosted snapshot mein nahi rakhe.
    Har record par Ask Muse / mimi dispatch hai.</p>
    <table><thead><tr><th>Business</th><th>City</th><th>Category</th><th>Stage</th><th>Priority</th><th>Segment</th><th>Dispatch</th></tr></thead><tbody>
    <?php foreach ($PROSPECTS as $p): ?>
      <tr data-search="<?= e(strtolower(implode(' ',$p))) ?>">
        <td data-label="Business"><strong><?= e($p[0]) ?></strong></td>
        <td data-label="City"><?= e($p[1]) ?></td><td data-label="Category"><?= e($p[2]) ?></td>
        <td data-label="Stage"><?= e($p[3]) ?></td><td data-label="Priority"><?= e($p[4]) ?></td>
        <td data-label="Segment"><?= e($p[5]) ?></td>
        <td data-label="Dispatch"><?php ask_btns('CRM Pipeline', $p[0]); ?></td>
      </tr>
    <?php endforeach; ?>
    </tbody></table>
  </div>
  <div class="grid2">
    <div class="card"><h2>Client 360</h2>
      <?php zero_state('Clients','Abhi koi client won nahi, is liye Client 360 profile empty hai, fake client nahi dala.',
      'Pehla won deal ate hi projects, invoices, hosting, domains, emails aur timeline yahan connect honge.'); ?>
    </div>
    <div class="card"><h2>Sales pipeline stages</h2>
      <?php bar('Research complete',12,20,'Next step outreach approval ya WhatsApp route.'); ?>
      <?php bar('Contacted',7,20,'Follow-up Day 4, 11, 18.'); ?>
      <?php bar('Qualified / Meeting / Proposal',0,20,'Reply ke baghair stage aage nahi barhega.','warn'); ?>
      <?php bar('Won',0,20,'Revenue none recorded.','bad'); ?>
    </div>
  </div>

<?php elseif ($section === 'outreach'): ?>
  <div class="card"><h2>Outreach send ledger, 8 attempted</h2>
    <p class="muted small">29 Dec 2026, owner approval ke sath bheje gaye. Delivery aur reading proven nahi.</p>
    <?php bar('Sent, no bounce',7,8,'MX verified. Inbox placement NOT TESTED.'); ?>
    <?php bar('Bounced, suppressed',1,8,'MM Bakery no MX. Email route closed.','bad'); ?>
    <?php bar('Replies',0,7,'Hourly Gmail watch running hai.','warn'); ?>
    <table style="margin-top:14px"><thead><tr><th>Business</th><th>Date</th><th>Status</th><th>Note</th><th>Dispatch</th></tr></thead><tbody>
    <?php foreach ($LEDGER as $r): ?>
      <tr data-search="<?= e(strtolower(implode(' ',$r))) ?>">
        <td data-label="Business"><strong><?= e($r[0]) ?></strong></td>
        <td data-label="Date"><?= e($r[1]) ?></td><td data-label="Status"><?= e($r[2]) ?></td>
        <td data-label="Note"><?= e($r[3]) ?></td>
        <td data-label="Dispatch"><?php ask_btns('Outreach Ledger', $r[0]); ?></td></tr>
    <?php endforeach; ?>
    </tbody></table>
    <h3>Follow-up schedule</h3>
    <ul class="plain">
      <li>Day 4, 2 January 2027 <?php badge('Exact approval needed','warn'); ?></li>
      <li>Day 11, 9 January 2027</li><li>Day 18, 16 January 2027</li>
      <li>64 template mails ledger, 32 plus 32, delivery/read not proven.</li>
    </ul>
  </div>

<?php elseif ($section === 'email'): ?>
  <section class="kpis">
    <?php kpi('Templates','32','Plain text fallback 32'); ?>
    <?php kpi('Template mails','64','32 plus 32 ledger'); ?>
    <?php kpi('Outreach replies','0','Of 7 sent'); ?>
    <?php kpi('Bounces','1','Suppressed'); ?>
  </section>
  <div class="card"><h2>Email System</h2>
    <p><?php badge('SPF NOT TESTED','bad'); ?> <?php badge('DKIM NOT TESTED','bad'); ?>
    <?php badge('DMARC NOT TESTED','bad'); ?> <?php badge('Direct send NOT CONNECTED','warn'); ?>
    <?php badge('Open/click NOT TESTED','bad'); ?></p>
    <?php bar('Templates ready',32,32,'Har template apna purpose, CTA, form link, follow-up logic.'); ?>
    <?php bar('Unsubscribe footer',32,32,'Complete static logo, partial first frame fix ho gaya.'); ?>
    <table style="margin-top:12px"><thead><tr><th>#</th><th>Template</th><th>Dispatch</th></tr></thead><tbody>
    <?php foreach ($TEMPLATES as $i=>$t): ?>
      <tr data-search="<?= e(strtolower($t)) ?>"><td data-label="Number"><?= e($i+1) ?></td>
      <td data-label="Template"><strong><?= e($t) ?></strong></td>
      <td data-label="Dispatch"><?php ask_btns('Email System', $t); ?></td></tr>
    <?php endforeach; ?>
    </tbody></table>
  </div>

<?php elseif ($section === 'forms' || $section === 'support'): ?>
  <div class="grid2">
    <div class="card"><h2>Forms and Inquiries</h2>
      <ul class="plain">
        <li>Feedback form live, Web3Forms to OMIRO Gmail <?php badge('Verified desktop','ok'); ?></li>
        <li>Service inquiry form live, separate client database purpose <?php badge('Verified desktop','ok'); ?></li>
        <li>Real client inquiries <?php badge('0'); ?> test record flagged hai.</li>
        <li>Automatic Gmail to admin ingestion <?php badge('NOT CONNECTED','bad'); ?></li>
        <li>Mobile form layout <?php badge('NOT TESTED','warn'); ?></li>
      </ul>
      <?php ask_btns('Forms and Inquiries'); ?>
    </div>
    <div class="card"><h2>Support Desk</h2>
      <?php zero_state('Support tickets','Koi client nahi, ticket bhi 0. Fake ticket nahi dala.',
      'Pehla client ate hi Open, Assigned, In Progress, Waiting, Resolved, Closed workflow yahan chalega.'); ?>
    </div>
  </div>

<?php elseif ($section === 'projects' || $section === 'cms' || $section === 'automation'): ?>
  <div class="grid2">
    <div class="card"><h2>Projects and Tasks</h2>
      <?php zero_state('Active projects','Client projects 0 hain. Internal OMIRO work daily agency tasks mein chalta hai.',
      'Won deal ke baad project, milestones, tasks, deadlines aur client approvals yahan connect honge.'); ?>
      <h3>Daily internal work</h3>
      <ul class="plain">
        <li>Daily trending blog, keyword, SEO <?php badge('Mandatory','ok'); ?></li>
        <li>ProPakistani original coverage, source credit <?php badge('Daily','ok'); ?></li>
        <li>Banks, JazzCash, Easypaisa, banking security <?php badge('Daily','ok'); ?></li>
      </ul>
    </div>
    <div class="card"><h2>CMS Editorial</h2>
      <?php bar('Articles published',806,806,'Latest first homepage, blog, Top stories sync.'); ?>
      <?php bar('Security',87,806,'Defensive only.'); ?>
      <?php bar('Crypto and Fintech',68,806,'Brand logo clear visual rule.'); ?>
      <h3>Latest, 30 Dec 2026</h3>
      <ul class="plain"><li>JazzCash to Easypaisa Transfer Stuck</li>
      <li>Pakistan Bank Deposits Are Safe</li>
      <li>Pakistan Cybersecurity Task Force Meets Today</li></ul>
    </div>
  </div>
  <div class="card"><h2>Automation</h2>
    <ul class="plain">
      <li>Hourly Gmail reply, inquiry, bounce watch <?php badge('Running','ok'); ?></li>
      <li>Daily agency tasks, morning report <?php badge('Running','ok'); ?></li>
      <li>Ask Muse / mimi dispatch, copy plus open, device audit <?php badge('Copy only','warn'); ?></li>
      <li>Direct external sending from panel <?php badge('NOT CONNECTED','bad'); ?></li>
      <li>Renewal, invoice, payment automations <?php badge('Waiting for records','warn'); ?></li>
    </ul>
    <?php ask_btns('Automation'); ?>
  </div>

<?php elseif ($section === 'finance' || $section === 'hosting' || $section === 'domains'): ?>
  <section class="kpis">
    <?php kpi('Revenue','None','No payment received'); ?>
    <?php kpi('Invoices','0','Outstanding 0'); ?>
    <?php kpi('Expenses recorded','0','No expense record yet'); ?>
    <?php kpi('Hosting accounts','0','Phase 2 not activated'); ?>
    <?php kpi('Domains managed','0','Renewals 0'); ?>
    <?php kpi('MRR','0','Recurring revenue none'); ?>
  </section>
  <div class="grid3">
    <div class="card"><h2>Finance</h2>
      <?php zero_state('Income and expenses','Double-entry structure ready hai, actual transactions 0.',
      'Pehli payment par invoice, partial payment, P and L, cash flow yahan real numbers se bane ga.'); ?>
    </div>
    <div class="card"><h2>Hosting</h2>
      <?php zero_state('Hosting accounts','Phase 1 publication active hai, hosting selling Phase 2 mein owner authorization ke baad.',
      'Fake server usage ya status kabhi nahi dikhega, provider API connect hone par real data ayega.'); ?>
    </div>
    <div class="card"><h2>Domains and Renewals</h2>
      <?php zero_state('Domains','Managed domains 0, upcoming renewals 0.',
      'Domain record ate hi 30, 15, 7, 3, 1 day reminder engine chalega. Auto charge kabhi nahi.'); ?>
    </div>
  </div>

<?php elseif ($section === 'audit'): ?>
  <div class="card"><h2>Audit Log, device-aware dispatch</h2>
    <p class="muted small" style="margin-bottom:14px">Har Ask Muse / mimi action server timestamp, device,
    screen, module aur record ke sath yahan save hota hai. Raw IP store nahi hota.</p>
    <?php if (!$auditRows): ?>
      <p class="muted">Abhi is website panel se koi dispatch action record nahi hua. Kisi module mein
      Ask Muse ya Ask mimi dabao, entry yahan ayegi.</p>
    <?php else: ?>
    <table><thead><tr><th>Time UTC</th><th>Target</th><th>Module</th><th>Record</th><th>Device</th><th>Screen</th><th>Result</th></tr></thead><tbody>
    <?php foreach ($auditRows as $r): ?>
      <tr data-search="<?= e(strtolower(implode(' ', array_map('strval',$r)))) ?>">
        <td data-label="Time"><?= e($r['at'] ?? '') ?></td><td data-label="Target"><?= e($r['target'] ?? '') ?></td>
        <td data-label="Module"><?= e($r['module'] ?? '') ?></td><td data-label="Record"><?= e($r['record'] ?? '') ?></td>
        <td data-label="Device"><?= e($r['device'] ?? '') ?></td><td data-label="Screen"><?= e($r['screen'] ?? '') ?></td>
        <td data-label="Result"><?= e($r['result'] ?? '') ?></td></tr>
    <?php endforeach; ?>
    </tbody></table>
    <?php endif; ?>
    <h3>Milestones</h3>
    <ul class="plain">
      <li>29 Dec 2026, outreach 8 sent, 1 bounce suppressed, replies 0.</li>
      <li>30 Dec 2026, articles 806, Search Console 1,052 discovered, 1 indexed.</li>
      <li>30 Dec 2026, website admin primary panel live at /admin.</li>
    </ul>
  </div>

<?php elseif ($section === 'database' || $section === 'settings'): ?>
  <section class="kpis">
    <?php kpi('Database tables','37','Client inquiries migrated'); ?>
    <?php kpi('Panel records','400','Muse panel records'); ?>
    <?php kpi('Prospects','20','CRM snapshot'); ?>
    <?php kpi('Visitors collected','0','Collector NOT CONNECTED'); ?>
  </section>
  <div class="grid2">
    <div class="card"><h2>Database and sync truth</h2>
      <ul class="plain">
        <li>Website panel data snapshot synced <?= e($SNAPSHOT_DATE) ?> <?php badge('Manual sync','warn'); ?></li>
        <li>Muse panel same data, same modules, same charts <?php badge('Same level','ok'); ?></li>
        <li>First-party visitor collector <?php badge('NOT CONNECTED','bad'); ?></li>
        <li>Search Console, GA4, Bing APIs <?php badge('NOT CONNECTED','bad'); ?></li>
        <li>Password hash server-side only, repo mein secret nahi <?php badge('Secure','ok'); ?></li>
      </ul>
      <?php ask_btns('Database'); ?>
    </div>
    <div class="card"><h2>Settings and Security</h2>
      <ul class="plain">
        <li>Session idle lock 30 minutes, lockout 5 attempts 15 minutes.</li>
        <li>CSRF protection har form par, HttpOnly SameSite cookie.</li>
        <li>Approval, finance, suppression decisions owner only.</li>
      </ul>
      <h3>Change admin password</h3>
      <form method="post" action="/admin?s=settings" autocomplete="off" style="max-width:430px">
        <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
        <input type="hidden" name="action" value="change">
        <label for="cur">Current password</label>
        <input type="password" id="cur" name="current" required autocomplete="current-password">
        <label for="np1">New password (minimum 10 characters)</label>
        <input type="password" id="np1" name="password" required minlength="10" autocomplete="new-password">
        <label for="np2">Repeat new password</label>
        <input type="password" id="np2" name="password2" required minlength="10" autocomplete="new-password">
        <button class="btn" type="submit">Change password</button>
      </form>
    </div>
  </div>

<?php elseif ($section === 'search'): ?>
  <div class="card"><h2>Global Search, all records</h2>
    <p class="muted small" style="margin-bottom:14px">Upar search box mein likho, prospects, ledger,
    templates aur modules filter honge.</p>
    <table><thead><tr><th>Record</th><th>Type</th><th>Detail</th><th>Open</th></tr></thead><tbody>
    <?php foreach ($ALL as $key=>$label): ?>
      <tr data-search="<?= e(strtolower($label)) ?>"><td data-label="Record"><strong><?= e($label) ?></strong></td>
      <td data-label="Type">Module</td><td data-label="Detail">Admin section</td>
      <td data-label="Open"><a href="/admin?s=<?= e($key) ?>">Open</a></td></tr>
    <?php endforeach; ?>
    <?php foreach ($PROSPECTS as $p): ?>
      <tr data-search="<?= e(strtolower(implode(' ',$p))) ?>"><td data-label="Record"><strong><?= e($p[0]) ?></strong></td>
      <td data-label="Type">Prospect</td><td data-label="Detail"><?= e($p[1]) ?>, <?= e($p[3]) ?></td>
      <td data-label="Open"><a href="/admin?s=crm">CRM</a></td></tr>
    <?php endforeach; ?>
    <?php foreach ($TEMPLATES as $t): ?>
      <tr data-search="<?= e(strtolower($t)) ?>"><td data-label="Record"><strong><?= e($t) ?></strong></td>
      <td data-label="Type">Email template</td><td data-label="Detail">32 template system</td>
      <td data-label="Open"><a href="/admin?s=email">Email</a></td></tr>
    <?php endforeach; ?>
    </tbody></table>
  </div>
<?php endif; ?>

  <footer>OMIRO Primary Admin Panel · omiro.site.je/admin · Data synced <?= e($SNAPSHOT_DATE) ?> manual sync ·
  Same original level as Muse panel · Zero aur NOT TESTED honest, demo data kabhi nahi.</footer>
</main>
</div>
<nav class="mobile-nav" aria-label="Admin mobile navigation">
  <?php foreach (['overview'=>'Dashboard','analytics'=>'Analytics','crm'=>'CRM','outreach'=>'Outreach',
  'email'=>'Email','finance'=>'Finance','cms'=>'CMS','audit'=>'Audit','search'=>'Search','settings'=>'Settings'] as $key=>$label): ?>
    <a href="/admin?s=<?= e($key) ?>" class="<?= $section===$key?'active':'' ?>"><?= e($label) ?></a>
  <?php endforeach; ?>
</nav>
<script>
(function(){
  var saved = localStorage.getItem('omiro-admin-theme');
  if (saved === 'dark') document.body.classList.add('dark');
  var t = document.getElementById('themeToggle');
  if (t) t.addEventListener('click', function(ev){ ev.preventDefault();
    document.body.classList.toggle('dark');
    localStorage.setItem('omiro-admin-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
  });
  var search = document.getElementById('globalSearch');
  if (search) search.addEventListener('input', function(){
    var q = search.value.trim().toLowerCase();
    document.querySelectorAll('[data-search]').forEach(function(el){
      el.style.display = (!q || el.getAttribute('data-search').indexOf(q) !== -1) ? '' : 'none';
    });
  });
  document.addEventListener('keydown', function(ev){
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault(); if (search) search.focus();
    }
  });
  function deviceName(){
    var ua = navigator.userAgent;
    if (/Android/i.test(ua)) return 'Android phone';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad tablet';
    return 'Laptop or desktop';
  }
  document.querySelectorAll('[data-ask]').forEach(function(btn){
    btn.addEventListener('click', function(){
      var who = btn.getAttribute('data-ask');
      var module = btn.getAttribute('data-module') || 'Admin Panel';
      var record = btn.getAttribute('data-record') || '';
      var device = deviceName();
      var prompt = 'OMIRO primary admin panel (omiro.site.je/admin) se task hai. '
        + 'Target: ' + who + '. Module: ' + module + (record ? '. Record: ' + record : '') + '. '
        + 'Device: ' + device + ', screen ' + screen.width + 'x' + screen.height + '. '
        + 'Data synced 30 December 2026: articles 806, prospects 20, contacted 7, suppressed 1, '
        + 'replies 0, clients 0, revenue none, indexed 1 of 1052 discovered. '
        + 'Actual records par kaam karo, fake numbers nahi, approval wale kaam pehle confirm karo, '
        + 'result website admin aur Muse panel dono mein same update karo.';
      var fd = new FormData();
      fd.append('csrf', '<?= e(csrf()) ?>');
      fd.append('action', 'dispatch');
      fd.append('target', who); fd.append('module', module); fd.append('record', record);
      fd.append('device', device); fd.append('screen', screen.width + 'x' + screen.height);
      fetch('/admin', {method:'POST', body:fd, credentials:'same-origin'}).catch(function(){});
      var open = function(){
        var msg = document.getElementById('askmsg');
        if (msg) msg.textContent = 'Prompt copy ho gaya, device audit log mein save ho gaya, Muse khul raha hai. Panel yahi /admin par rehta hai.';
        window.open('https://muse.ai', '_blank', 'noopener');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).then(open, open);
      } else { open(); }
    });
  });
})();
</script>
<?php endif; ?>
</body>
</html>
