<?php
// A form that validates, keeps what you typed, and redirects after saving.
session_start();

$topics = ['general' => 'General question', 'bug' => 'Bug report', 'cobol' => 'COBOL nostalgia'];
$errors = [];
$old = ['name' => '', 'email' => '', 'topic' => 'general', 'message' => ''];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $old = array_merge($old, array_map('trim', $_POST));
    if ($old['name'] === '') {
        $errors['name'] = 'Please tell us your name.';
    }
    if (!filter_var($old['email'], FILTER_VALIDATE_EMAIL)) {
        $errors['email'] = 'That email address looks wrong.';
    }
    if (mb_strlen($old['message']) < 10) {
        $errors['message'] = 'A little longer, please (10 characters or more).';
    }
    if (!$errors) {
        $_SESSION['sent'] = ($_SESSION['sent'] ?? 0) + 1;
        $_SESSION['flash'] = "Thanks, {$old['name']}! Message {$_SESSION['sent']} is on its way.";
        header('Location: /');
        exit;
    }
}

$flash = $_SESSION['flash'] ?? null;
unset($_SESSION['flash']);

function problem(string $field, array $errors): string {
    return isset($errors[$field]) ? '<small>' . htmlspecialchars($errors[$field]) . '</small>' : '';
}
?>
<!doctype html>
<meta charset="utf-8">
<title>Contact us</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, sans-serif; max-width: 26rem; margin: 1.5rem auto; padding: 0 1rem; }
  label { display: block; margin-top: .8rem; }
  input, select, textarea { display: block; width: 100%; padding: .4rem; font: inherit; }
  small { color: #b00020; }
  .flash { background: #e4f5e1; padding: .6rem; border-radius: .3rem; }
  button { margin-top: 1rem; padding: .45rem 1.2rem; }
</style>
<h1>Contact us</h1>
<?php if ($flash): ?>
  <p class="flash"><?= htmlspecialchars($flash) ?></p>
<?php endif; ?>
<form method="post">
  <label>Name <input name="name" value="<?= htmlspecialchars($old['name']) ?>"></label>
  <?= problem('name', $errors) ?>
  <label>Email <input name="email" value="<?= htmlspecialchars($old['email']) ?>"></label>
  <?= problem('email', $errors) ?>
  <label>Topic
    <select name="topic">
      <?php foreach ($topics as $key => $label): ?>
        <option value="<?= $key ?>"<?= $old['topic'] === $key ? ' selected' : '' ?>><?= $label ?></option>
      <?php endforeach; ?>
    </select>
  </label>
  <label>Message <textarea name="message" rows="4"><?= htmlspecialchars($old['message']) ?></textarea></label>
  <?= problem('message', $errors) ?>
  <button>Send</button>
</form>
