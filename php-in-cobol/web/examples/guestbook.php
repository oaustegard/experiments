<?php
// Entries are saved to a file with json_encode and survive between requests.
$file = 'guestbook.json';
$entries = file_exists($file)
    ? json_decode(file_get_contents($file), true)
    : [['who' => 'Grace', 'text' => "It's easier to ask forgiveness\nthan it is to get permission.", 'at' => 0]];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (isset($_POST['delete'])) {
        array_splice($entries, (int) $_POST['delete'], 1);
    } elseif (trim($_POST['text'] ?? '') !== '') {
        array_unshift($entries, [
            'who' => trim($_POST['who'] ?? '') ?: 'Anonymous',
            'text' => trim($_POST['text']),
            'at' => time(),
        ]);
    }
    file_put_contents($file, json_encode($entries, JSON_PRETTY_PRINT));
    header('Location: /');
    exit;
}
?>
<!doctype html>
<meta charset="utf-8">
<title>Guestbook</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Georgia, serif; max-width: 30rem; margin: 1.5rem auto; padding: 0 1rem; }
  input, textarea { display: block; width: 100%; margin-bottom: .5rem; font: inherit; }
  article { border-top: 1px solid #ccc; padding: .5rem 0; }
  footer { color: #777; font-size: .85rem; display: flex; gap: 1rem; align-items: center; }
  footer form { margin: 0; }
</style>
<h1>Guestbook</h1>
<form method="post">
  <input name="who" placeholder="Your name">
  <textarea name="text" rows="3" placeholder="Say something"></textarea>
  <button>Sign</button>
</form>
<?php foreach ($entries as $i => $e): ?>
  <article>
    <p><?= nl2br(htmlspecialchars($e['text'])) ?></p>
    <footer>
      <span><?= htmlspecialchars($e['who']) ?>, <?= $e['at'] ? date('j M Y \a\t H:i', $e['at']) : 'long ago' ?></span>
      <form method="post"><input type="hidden" name="delete" value="<?= $i ?>"><button>Delete</button></form>
    </footer>
  </article>
<?php endforeach; ?>
<p><?= count($entries) ?> <?= count($entries) === 1 ? 'entry' : 'entries' ?></p>
