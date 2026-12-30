<?php
// OMIRO Admin Panel — runs on omiro.site.je itself (InfinityFree PHP).
// No doorway, no external redirect for the panel. Password is set by the
// owner on first run; only its hash is stored server-side in admin-data/
// (web-denied). No secret or contact detail lives in this file or the repo.
declare(strict_types=1);

$DATA_DIR = __DIR__ . '/admin-data';
$CONFIG   = $DATA_DIR . '/config.php';
$ATTEMPTS = $DATA_DIR . '/attempts.json';
$IDLE_MAX = 1800; // 30 minutes

header('X-Robots-Tag: noindex, nofollow, noarchive');
header('Cache-Control: no-store, private');
header('Referrer-Policy: no-referrer');

session_set_cookie_params([
    'lifetime' => 0, 'path' => '/', 'secure' => true,
    'httponly' => true, 'samesite' => 'Lax',
]);
session_name('omiro_admin');
session_start();

function e($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }
function csrf(): string {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}
function csrf_ok(): bool {
    return isset($_POST['csrf'], $_SESSION['csrf'])
        && hash_equals($_SESSION['csrf'], (string)$_POST['csrf']);
}
function load_config(string $file): ?array {
    if (!is_file($file)) return null;
    $c = include $file;
    return (is_array($c) && !empty($c['hash'])) ? $c : null;
}
function save_config(string $dir, string $file, string $hash): bool {
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $body = "<?php\n// OMIRO admin password hash. Web access denied via .htaccess.\nreturn "
        . var_export(['hash' => $hash, 'created' => gmdate('c')], true) . ";\n";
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
function attempt_key(): string {
    return hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
}
function locked_out(string $file): int {
    $a = attempts($file); $k = attempt_key();
    if (!isset($a[$k])) return 0;
    [$count, $until] = [$a[$k]['c'] ?? 0, $a[$k]['u'] ?? 0];
    return ($count >= 5 && $until > time()) ? (int)ceil(($until - time()) / 60) : 0;
}
function record_fail(string $file): void {
    $a = attempts($file); $k = attempt_key();
    $c = ($a[$k]['c'] ?? 0) + 1;
    $a[$k] = ['c' => $c, 'u' => $c >= 5 ? time() + 900 : 0];
    @file_put_contents($file, json_encode($a), LOCK_EX);
}
function clear_fails(string $file): void {
    $a = attempts($file); unset($a[attempt_key()]);
    @file_put_contents($file, json_encode($a), LOCK_EX);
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
            $error = 'Server could not save the password (admin-data not writable). '
                   . 'Check hosting file permissions, then retry.';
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
        } else {
            record_fail($ATTEMPTS);
            $error = 'Wrong password.';
        }
    } elseif ($action === 'logout' && $authed) {
        $_SESSION = [];
        session_destroy();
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
    }
    $config  = load_config($CONFIG);
    $isSetup = $config === null;
    $authed  = !empty($_SESSION['admin']);
}

// ---------- Actual records snapshot (synced 2026-12-30, labelled in UI) ----------
$SNAPSHOT_DATE = '30 December 2026';
$KPI = [
    ['Articles published', '806', 'Live site count'],
    ['Categories', '24', 'Developer guides 138'],
    ['Prospects', '20', 'Contacted 7, suppressed 1'],
    ['Replies', '0', 'Outreach ledger 8 attempted'],
    ['Clients', '0', 'Revenue none recorded'],
    ['Indexed pages', '1', 'of 1,052 discovered (Search Console)'],
];
$PROSPECTS = [ // name, city, category, stage, priority — no contact details stored here
    ['Bookland Rahwali Cantt', 'Gujranwala', 'Books and uniforms', 'Research complete', 'Top 5 review'],
    ['Awais Shopping Center', 'Gujranwala', 'Stationery', 'Research complete', 'Backlog'],
    ['ZH Kitchen', 'Gujranwala', 'Homemade food', 'Research complete', 'Backlog'],
    ['Ghazi Home Interior', 'Gujranwala', 'Home decor', 'Research complete', 'Backlog'],
    ['Abdul Kabir Commission Shop', 'Gujranwala', 'Wholesale vegetables', 'Research complete', 'Backlog'],
    ['WeDrink Gujranwala', 'Gujranwala', 'Beverages cafe', 'Research complete', 'Backlog'],
    ['Gujranwala Cheese and Foods', 'Gujranwala / Lahore', 'Frozen food wholesale', 'Research complete', 'Top 5 review'],
    ['United Gentlemen', 'Gujranwala', 'Men clothing', 'Research complete', 'Backlog'],
    ['Like Me Beauty Saloon', 'Gujranwala', 'Salon and training', 'Research complete', 'Backlog'],
    ['Shikarpur Swaad', 'Shikarpur', 'Pickle food brand', 'Research complete', 'Backlog'],
    ['MM Bakery', 'Lahore', 'Bakery', 'Suppressed, bounced', 'Do not contact'],
    ['Sweet Cake House', 'Karachi', 'Custom cakes', 'Contacted 29 Dec', 'Top 5 review'],
    ['Rounaq Art', 'Lahore / Swat', 'Custom furniture', 'Contacted 29 Dec', 'Backlog'],
    ['Bella Care Salon', 'Lahore', 'Salon clinic', 'Contacted 29 Dec', 'Backlog'],
    ['Citi International Furniture', 'Gujranwala', 'Furniture manufacturer', 'Contacted 29 Dec', 'Top 5 review'],
    ['Cosmolux Clinic', 'Lahore', 'Hair and skin clinic', 'Contacted 29 Dec', 'Backlog'],
    ['Desi Table, Mall of Gujranwala', 'Gujranwala', 'Restaurant', 'Research complete', 'Backlog'],
    ['Multiwood', 'Lahore / Dubai', 'Office furniture', 'Contacted 29 Dec', 'Backlog'],
    ['The Oasis Academy', 'Gujranwala', 'Entry test academy', 'Contacted 29 Dec', 'Backlog'],
    ['Al.Falah Samosa Shop', 'Gujranwala', 'Snacks and tea', 'Research complete', 'Backlog'],
];
$LEDGER = [ // business, date, status
    ['MM Bakery', '29 Dec 2026', 'Bounced, suppressed'],
    ['Sweet Cake House', '29 Dec 2026', 'Sent, no bounce'],
    ['Citi International Furniture', '29 Dec 2026', 'Sent, no bounce'],
    ['Rounaq Art', '29 Dec 2026', 'Sent, no bounce'],
    ['Multiwood', '29 Dec 2026', 'Sent, no bounce'],
    ['The Oasis Academy', '29 Dec 2026', 'Sent, no bounce'],
    ['Bella Care Salon', '29 Dec 2026', 'Sent, no bounce'],
    ['Cosmolux Clinic', '29 Dec 2026', 'Sent, no bounce'],
];
$TEMPLATES = ['Cold guest post','Cold partnership','Product review pitch','Resource link outreach',
'Interview or podcast pitch','Warm introduction','Follow-up bump','Follow-up value add','Final follow-up',
'Outline send','Draft submission','Thank you after publish','Link policy negotiation','Correction reply',
'Welcome','Newsletter','New guide announcement','Partnership announcement','Re-engagement','Proposal cover',
'Meeting request','Status update','Invoice or payment reminder','Feedback request','No-website business outreach',
'Website audit outreach','Website service proposal','Hosting and domain offer','Hosting renewal reminder',
'Hosting transfer proposal','Website plus hosting plus domain','First outreach light glass'];
$SECTIONS = ['overview'=>'Overview','crm'=>'CRM','outreach'=>'Outreach','email'=>'Email',
             'analytics'=>'Analytics','content'=>'Content','system'=>'System'];
$section = (string)($_GET['s'] ?? 'overview');
if (!isset($SECTIONS[$section])) $section = 'overview';

function bar(string $label, int $value, int $max, string $note): void {
    $pct = $max > 0 ? round($value / $max * 100, 1) : 0;
    echo '<div class="bar-row"><div class="bar-head"><span>' . e($label) . '</span>'
       . '<strong>' . e($value) . ' <small>/ ' . e($max) . ' (' . e($pct) . '%)</small></strong></div>'
       . '<div class="bar-track"><div class="bar-fill" style="width:' . e(max($pct, $value > 0 ? 2 : 0)) . '%"></div></div>'
       . '<p class="muted small">' . e($note) . '</p></div>';
}
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>OMIRO Admin Panel</title>
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0b1020">
<link rel="icon" href="/omiro-mark.png">
<style>
:root{--bg:#0b1020;--panel:rgba(255,255,255,.045);--border:rgba(255,255,255,.10);
--text:#f4f6fb;--muted:#a7b0c4;--faint:#7c869c;--accent:#6d7cff;--accent2:#38d6c4;
--danger:#ff7a7a;--ok:#4ade80;--radius:16px}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;
background:radial-gradient(900px 520px at 15% -10%,rgba(109,124,255,.25),transparent 60%),
radial-gradient(760px 480px at 90% 110%,rgba(56,214,196,.15),transparent 60%),var(--bg);
color:var(--text);-webkit-font-smoothing:antialiased;min-height:100vh}
a{color:var(--accent2)}
.muted{color:var(--muted)} .small{font-size:13px}
.wrap{max-width:1120px;margin:0 auto;padding:20px 16px calc(28px + env(safe-area-inset-bottom))}
.topbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.logo{height:34px;width:auto;max-width:140px;object-fit:contain}
.wordmark{font-size:20px;font-weight:800;letter-spacing:.14em}
.wordmark span{color:var(--accent2)}
.topbar .spacer{flex:1}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:650;
background:rgba(109,124,255,.18);color:#c3caff;border:1px solid rgba(109,124,255,.35)}
.badge.warn{background:rgba(255,190,80,.14);color:#ffd28a;border-color:rgba(255,190,80,.35)}
.badge.bad{background:rgba(255,122,122,.14);color:#ffb3b3;border-color:rgba(255,122,122,.35)}
.badge.ok{background:rgba(74,222,128,.14);color:#a7f3c4;border-color:rgba(74,222,128,.35)}
nav.tabs{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;margin-bottom:16px;scrollbar-width:none}
nav.tabs::-webkit-scrollbar{display:none}
nav.tabs a{flex:none;min-height:44px;display:flex;align-items:center;padding:10px 16px;border-radius:999px;
border:1px solid var(--border);background:var(--panel);color:var(--muted);text-decoration:none;font-weight:600;font-size:14.5px}
nav.tabs a.active{background:linear-gradient(135deg,var(--accent),#5566e8);color:#fff;border-color:transparent}
.card{background:var(--panel);border:1px solid var(--border);border-radius:var(--radius);
padding:20px;margin-bottom:16px;box-shadow:0 16px 40px rgba(0,0,0,.35)}
.card h2{font-size:17px;margin-bottom:6px}
.card h3{font-size:15px;margin:14px 0 8px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.kpi{background:var(--panel);border:1px solid var(--border);border-radius:var(--radius);padding:16px}
.kpi .v{font-size:28px;font-weight:800;font-variant-numeric:tabular-nums}
.kpi .l{font-size:13px;color:var(--muted);margin-top:2px}
.kpi .n{font-size:12.5px;color:var(--faint);margin-top:6px}
.bar-row{margin:14px 0}
.bar-head{display:flex;justify-content:space-between;gap:10px;font-size:14.5px;margin-bottom:6px}
.bar-head small{color:var(--faint);font-weight:500}
.bar-track{height:10px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),var(--accent2))}
table{width:100%;border-collapse:collapse;font-size:14.5px}
th,td{text-align:left;padding:11px 10px;border-bottom:1px solid rgba(255,255,255,.07);vertical-align:top}
th{color:var(--faint);font-size:12.5px;text-transform:uppercase;letter-spacing:.06em}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;
padding:12px 20px;border-radius:12px;border:0;cursor:pointer;font-size:15.5px;font-weight:650;
background:linear-gradient(135deg,var(--accent),#5566e8);color:#fff;text-decoration:none}
.btn.ghost{background:transparent;border:1px solid var(--border);color:var(--text)}
.btn.small{min-height:44px;padding:9px 14px;font-size:14px}
input[type=password]{width:100%;min-height:52px;padding:13px 15px;border-radius:12px;
border:1px solid var(--border);background:rgba(0,0,0,.25);color:var(--text);font-size:16px;margin:6px 0 14px}
label{font-size:14px;color:var(--muted);font-weight:600}
.alert{padding:13px 15px;border-radius:12px;margin-bottom:16px;font-size:14.5px;line-height:1.5}
.alert.err{background:rgba(255,122,122,.13);border:1px solid rgba(255,122,122,.4);color:#ffd7d7}
.alert.ok{background:rgba(74,222,128,.12);border:1px solid rgba(74,222,128,.4);color:#d3f8e0}
.login{max-width:430px;margin:8vh auto 0}
.login .card{padding:34px 28px 26px;text-align:left}
.lock{width:54px;height:54px;border-radius:15px;display:flex;align-items:center;justify-content:center;
background:linear-gradient(145deg,rgba(109,124,255,.22),rgba(56,214,196,.14));
border:1px solid rgba(255,255,255,.12);margin-bottom:16px}
.lock svg{width:25px;height:25px;stroke:var(--text);fill:none;stroke-width:1.8;stroke-linecap:round}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
ul.plain{list-style:none} ul.plain li{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:14.5px}
footer{color:var(--faint);font-size:12.5px;text-align:center;padding:10px 0 4px;line-height:1.6}
@media(max-width:760px){
  .grid2{grid-template-columns:1fr}
  table,thead,tbody,tr,td{display:block;width:100%}
  thead{display:none}
  tr{border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:8px 12px;margin-bottom:10px}
  td{border:0;padding:5px 0;display:flex;justify-content:space-between;gap:14px}
  td::before{content:attr(data-label);color:var(--faint);font-size:12.5px;font-weight:650;
  text-transform:uppercase;letter-spacing:.05em;padding-top:2px}
  .kpi .v{font-size:24px}
}
</style>
</head>
<body>
<div class="wrap">
<?php if (!$authed): ?>
  <main class="login">
    <div class="topbar" style="justify-content:center">
      <img class="logo" src="/omiro-logo.png" alt="OMIRO" onerror="this.remove()">
      <div class="wordmark">OMIR<span>O</span></div>
    </div>
    <div class="card">
      <div class="lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="10.5" width="16" height="10" rx="2.5"></rect><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"></path><circle cx="12" cy="15.5" r="1.6"></circle></svg></div>
      <?php if ($error): ?><div class="alert err"><?= e($error) ?></div><?php endif; ?>
      <?php if ($isSetup): ?>
        <h2 style="font-size:21px;margin-bottom:8px">Set your admin password</h2>
        <p class="muted" style="line-height:1.55;margin-bottom:18px">First time setup. Choose the password for
        <strong style="color:var(--text)">omiro.site.je/admin</strong>. Only a secure hash is stored on the
        server. Set it now, before anyone else opens this page.</p>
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
        The panel opens here on omiro.site.je.</p>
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
    <footer><a href="/">Back to omiro.site.je</a></footer>
  </main>
<?php else: ?>
  <header class="topbar">
    <img class="logo" src="/omiro-logo.png" alt="OMIRO" onerror="this.remove()">
    <div>
      <div class="wordmark">OMIR<span>O</span></div>
      <div class="small muted">Admin Panel · omiro.site.je/admin</div>
    </div>
    <div class="spacer"></div>
    <span class="badge">Snapshot <?= e($SNAPSHOT_DATE) ?></span>
    <form method="post" action="/admin" style="display:inline">
      <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
      <input type="hidden" name="action" value="logout">
      <button class="btn ghost small" type="submit">Lock / Logout</button>
    </form>
  </header>

  <nav class="tabs" aria-label="Admin sections">
    <?php foreach ($SECTIONS as $key => $label): ?>
      <a href="/admin?s=<?= e($key) ?>" class="<?= $section === $key ? 'active' : '' ?>"><?= e($label) ?></a>
    <?php endforeach; ?>
  </nav>

  <?php if ($error): ?><div class="alert err"><?= e($error) ?></div><?php endif; ?>
  <?php if ($notice): ?><div class="alert ok"><?= e($notice) ?></div><?php endif; ?>

  <?php if ($section === 'overview'): ?>
    <section class="kpis">
      <?php foreach ($KPI as $k): ?>
        <div class="kpi"><div class="v"><?= e($k[1]) ?></div><div class="l"><?= e($k[0]) ?></div>
        <div class="n"><?= e($k[2]) ?></div></div>
      <?php endforeach; ?>
    </section>
    <div class="grid2">
      <div class="card">
        <h2>Sales funnel</h2>
        <p class="muted small">Actual CRM records, denominator shown on every bar.</p>
        <?php bar('Prospects researched', 20, 20, 'Segment A no website 10, Segment B website audit 10.'); ?>
        <?php bar('Contacted', 7, 20, 'Segment B outreach sent 29 Dec. Segment A contacted 0.'); ?>
        <?php bar('Replies', 0, 7, 'Reply rate 0 of 7. Follow-ups Day 4, Day 11, Day 18.'); ?>
        <?php bar('Clients won', 0, 20, 'No client or revenue recorded yet. Nothing invented.'); ?>
      </div>
      <div class="card">
        <h2>Search visibility</h2>
        <p class="muted small">Search Console last read 30 Dec 2026. Live API NOT CONNECTED.</p>
        <?php bar('Discovered URLs', 1052, 1052, 'Sitemap Success. Blog 803, categories 24, core 225 at read time.'); ?>
        <?php bar('Indexed', 1, 1052, 'Indexing is the main blocker, not article volume.'); ?>
        <?php bar('Impressions, 28 days', 17, 17, 'Clicks 0, CTR 0%, average position 13.1.'); ?>
      </div>
    </div>
    <div class="card">
      <h2>Pending owner decisions</h2>
      <ul class="plain">
        <li>Article target 30 to 40: weekly or another period? <span class="badge warn">Confirmation pending</span></li>
        <li>SEO data: zero-cost stack or paid keyword data? <span class="badge warn">Decision pending</span></li>
        <li>Deep Analytics panel verdict. <span class="badge warn">Verdict pending</span></li>
        <li>Follow-up emails Day 4 (2 Jan), Day 11 (9 Jan), Day 18 (16 Jan) need exact approval before sending.</li>
      </ul>
      <h3>Ask Muse / mimi</h3>
      <p class="muted small" style="margin-bottom:12px">Copies a task prompt with panel context, then opens
      Muse. On mobile the app opens if installed. Direct sending is NOT CONNECTED, this is copy plus open.</p>
      <button class="btn small" type="button" onclick="askAgent('Muse')">Ask Muse</button>
      <button class="btn ghost small" type="button" onclick="askAgent('mimi')">Ask mimi</button>
      <span id="askmsg" class="small muted" role="status"></span>
    </div>

  <?php elseif ($section === 'crm'): ?>
    <div class="card">
      <h2>CRM prospects (20)</h2>
      <p class="muted small" style="margin-bottom:14px">Contact details are kept out of this public-hosted
      snapshot. Full records live in the Muse panel database.</p>
      <table><thead><tr><th>Business</th><th>City</th><th>Category</th><th>Stage</th><th>Priority</th></tr></thead>
      <tbody>
      <?php foreach ($PROSPECTS as $p): ?>
        <tr>
          <td data-label="Business"><strong><?= e($p[0]) ?></strong></td>
          <td data-label="City"><?= e($p[1]) ?></td>
          <td data-label="Category"><?= e($p[2]) ?></td>
          <td data-label="Stage"><?= e($p[3]) ?></td>
          <td data-label="Priority"><?= e($p[4]) ?></td>
        </tr>
      <?php endforeach; ?>
      </tbody></table>
    </div>

  <?php elseif ($section === 'outreach'): ?>
    <div class="card">
      <h2>Outreach send ledger (8)</h2>
      <p class="muted small" style="margin-bottom:14px">Sent 29 Dec 2026 from OMIRO Gmail with owner approval.
      Delivery and reading are not proven. Replies 0.</p>
      <?php bar('Sent, no bounce', 7, 8, 'MX verified before sending. Inbox placement NOT TESTED.'); ?>
      <?php bar('Bounced and suppressed', 1, 8, 'MM Bakery domain had no MX record. Do not contact by email.'); ?>
      <?php bar('Replies', 0, 7, 'Hourly Gmail watch is running.'); ?>
      <table style="margin-top:16px"><thead><tr><th>Business</th><th>Date</th><th>Status</th></tr></thead><tbody>
      <?php foreach ($LEDGER as $row): ?>
        <tr><td data-label="Business"><strong><?= e($row[0]) ?></strong></td>
        <td data-label="Date"><?= e($row[1]) ?></td><td data-label="Status"><?= e($row[2]) ?></td></tr>
      <?php endforeach; ?>
      </tbody></table>
      <h3>Follow-up schedule</h3>
      <ul class="plain">
        <li>Day 4 follow-up: 2 January 2027 <span class="badge warn">Exact approval needed</span></li>
        <li>Day 11 follow-up: 9 January 2027</li>
        <li>Day 18 follow-up: 16 January 2027</li>
        <li>Bookland and Gujranwala Cheese: WhatsApp route <span class="badge warn">Separate approval needed</span></li>
      </ul>
    </div>

  <?php elseif ($section === 'email'): ?>
    <div class="card">
      <h2>Email system</h2>
      <p class="muted small">32 templates, each with plain-text fallback and unsubscribe footer.
      64 template mails sent in official style, delivery and reading not proven.</p>
      <?php bar('Templates ready', 32, 32, 'Cold, follow-up, proposal, hosting and domain templates.'); ?>
      <?php bar('Template mails in ledger', 64, 64, '32 plus 32 to two owner-named addresses.'); ?>
      <p style="margin:14px 0">
        <span class="badge bad">SPF NOT TESTED</span>
        <span class="badge bad">DKIM NOT TESTED</span>
        <span class="badge bad">DMARC NOT TESTED</span>
        <span class="badge warn">Direct send NOT CONNECTED</span>
      </p>
      <h3>Templates</h3>
      <ul class="plain">
        <?php foreach ($TEMPLATES as $i => $t): ?>
          <li><?= e($i + 1) ?>. <?= e($t) ?></li>
        <?php endforeach; ?>
      </ul>
    </div>

  <?php elseif ($section === 'analytics'): ?>
    <div class="card">
      <h2>Analytics evidence</h2>
      <p class="muted small">Last known snapshots with dates. Current live values are NOT TESTED
      until a signed-in check or API connection exists. No fake series.</p>
      <h3>Search Console, read 30 Dec 2026</h3>
      <?php bar('Discovered', 1052, 1052, 'Sitemap Success.'); ?>
      <?php bar('Indexed', 1, 1052, 'Impressions 17, clicks 0, CTR 0%, average position 13.1.'); ?>
      <h3>GA4, 29 Dec 2026</h3>
      <?php bar('Views', 70, 558, 'Compared with 28 Dec views 558. Active users 3, sessions 8, organic 0.'); ?>
      <?php bar('Organic sessions', 0, 8, 'Organic growth not proven yet.'); ?>
      <h3>Bing</h3>
      <p class="muted" style="line-height:1.6">Verified. Sitemap resubmitted, status Processing.
      Old discovered count 179 URLs, clicks 0, impressions 0. Current count NOT TESTED.</p>
    </div>

  <?php elseif ($section === 'content'): ?>
    <div class="card">
      <h2>Content operations</h2>
      <?php bar('Articles published', 806, 806, 'Latest first on homepage and blog. Categories 24, developer guides 138.'); ?>
      <?php bar('Crypto and Fintech', 68, 806, 'Includes JazzCash, Easypaisa and banking coverage.'); ?>
      <?php bar('Security', 87, 806, 'Defensive banking security only, no hacking instructions.'); ?>
      <h3>Latest articles, 30 Dec 2026</h3>
      <ul class="plain">
        <li>JazzCash to Easypaisa Transfer Stuck</li>
        <li>Pakistan Bank Deposits Are Safe</li>
        <li>Pakistan Cybersecurity Task Force Meets Today</li>
      </ul>
      <p class="muted small" style="margin-top:12px">Daily trending, ProPakistani original coverage with source
      credit, Pakistani banks, JazzCash and Easypaisa topics are mandatory daily work.
      Keyword volume, difficulty and CPC are NOT TESTED.</p>
    </div>

  <?php else: ?>
    <div class="card">
      <h2>System status</h2>
      <ul class="plain">
        <li>Panel host: omiro.site.je/admin, PHP server session <span class="badge ok">Live here</span></li>
        <li>Records snapshot: <?= e($SNAPSHOT_DATE) ?>, manual sync <span class="badge warn">Not live database</span></li>
        <li>Direct email sending from panel <span class="badge bad">NOT CONNECTED</span></li>
        <li>Search Console / GA4 / Bing APIs <span class="badge bad">NOT CONNECTED</span></li>
        <li>First-party visitor collector <span class="badge bad">NOT CONNECTED</span></li>
        <li>Social accounts <span class="badge warn">Unconfirmed</span></li>
        <li>Live mobile inspection <span class="badge warn">NOT TESTED</span></li>
      </ul>
      <h3>Change admin password</h3>
      <form method="post" action="/admin?s=system" autocomplete="off" style="max-width:430px">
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
  <?php endif; ?>

  <footer>OMIRO Admin Panel · Actual records snapshot <?= e($SNAPSHOT_DATE) ?> ·
  Zero and NOT TESTED values are shown honestly, never filled with demo data.</footer>
</div>
<script>
function askAgent(who){
  var device = /Android/i.test(navigator.userAgent) ? 'Android phone'
    : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone or iPad'
    : 'laptop or desktop';
  var prompt = 'OMIRO admin panel se task hai. Section: <?= e($SECTIONS[$section]) ?>. '
    + 'Device: ' + device + ', screen ' + screen.width + 'x' + screen.height + '. '
    + 'Snapshot <?= e($SNAPSHOT_DATE) ?>: articles 806, prospects 20, contacted 7, suppressed 1, '
    + 'replies 0, clients 0, revenue none, indexed 1 of 1052 discovered. '
    + 'Is data par kaam karo, actual records use karo, fake numbers nahi, approval wale kaam pehle confirm karo.';
  var done = function(){
    document.getElementById('askmsg').textContent = ' Prompt copy ho gaya, Muse khul raha hai.';
    window.open('https://muse.ai', '_blank', 'noopener');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(prompt).then(done, done);
  } else { done(); }
}
</script>
<?php endif; ?>
</body>
</html>
