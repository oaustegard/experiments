<?php
// Sessions and cookies: sign in, look around, sign out.
session_start();
$users = ['grace' => 'cobol', 'rasmus' => 'php'];
$error = '';

$action = $_POST['action'] ?? '';
if ($action === 'logout') {
    session_destroy();
    header('Location: /');
    exit;
}
if ($action === 'login') {
    $user = strtolower(trim($_POST['user'] ?? ''));
    if (isset($users[$user]) && $users[$user] === ($_POST['password'] ?? '')) {
        $_SESSION = ['user' => $user, 'visits' => 0, 'since' => time()];
        header('Location: /?welcome=1');
        exit;
    }
    http_response_code(401);
    $error = 'Wrong name or password.';
}
$theme = $_GET['theme'] ?? $_COOKIE['theme'] ?? 'light';
if (isset($_GET['theme'])) {
    setcookie('theme', $theme, time() + 3600);
}
if (isset($_SESSION['user'])) {
    $_SESSION['visits']++;
}
?>
<!doctype html>
<meta charset="utf-8">
<title>Members</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, sans-serif; max-width: 24rem; margin: 2rem auto; padding: 0 1rem; }
  body.dark { background: #16181d; color: #e6e6e6; }
  body.dark a { color: #8ab4ff; }
  input { display: block; margin: .4rem 0; padding: .4rem; width: 100%; }
</style>
<body class="<?= htmlspecialchars($theme) ?>">
<p>Theme: <a href="?theme=light">light</a> · <a href="?theme=dark">dark</a></p>
<?php if (isset($_SESSION['user'])): ?>
  <h1><?= isset($_GET['welcome']) ? 'Welcome' : 'Hello again' ?>, <?= ucfirst($_SESSION['user']) ?></h1>
  <p>You have looked at this page <?= $_SESSION['visits'] ?> time<?= $_SESSION['visits'] === 1 ? '' : 's' ?>
     since <?= date('H:i:s', $_SESSION['since']) ?>.</p>
  <p><a href="/">Reload</a></p>
  <form method="post"><button name="action" value="logout">Sign out</button></form>
<?php else: ?>
  <h1>Sign in</h1>
  <p>Try <b>grace</b> / <b>cobol</b>.</p>
  <?php if ($error): ?><p style="color:#c0392b"><?= $error ?></p><?php endif; ?>
  <form method="post">
    <input name="user" placeholder="Name" autocomplete="off">
    <input name="password" type="password" placeholder="Password">
    <button name="action" value="login">Sign in</button>
  </form>
<?php endif; ?>
