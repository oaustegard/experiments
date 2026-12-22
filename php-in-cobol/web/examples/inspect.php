<?php
// Send something with the form or type a query string in the address bar.
function show(string $title, array $values): void {
    echo "<h2>$title</h2>";
    if (!$values) {
        echo '<p><em>empty</em></p>';
        return;
    }
    echo '<table>';
    foreach ($values as $key => $value) {
        $text = is_array($value) ? json_encode($value) : (string) $value;
        echo '<tr><th>', htmlspecialchars((string) $key), '</th><td>', htmlspecialchars($text), '</td></tr>';
    }
    echo '</table>';
}
?>
<!doctype html>
<meta charset="utf-8">
<title>What PHP receives</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 1.5rem; }
  th { text-align: left; padding-right: 1rem; font-weight: 600; }
  td { font-family: ui-monospace, monospace; word-break: break-all; }
</style>
<h1><?= $_SERVER['REQUEST_METHOD'] ?> <?= htmlspecialchars($_SERVER['REQUEST_URI']) ?></h1>
<form method="post" action="?from=form">
  <input name="fruit[]" value="apple">
  <input name="fruit[]" value="pear">
  <label><input type="checkbox" name="ripe" checked> ripe</label>
  <button>POST it</button>
</form>
<p><a href="?colour=green&amp;size[width]=3&amp;size[height]=4">A link with a query string</a></p>
<?php
show('$_GET', $_GET);
show('$_POST', $_POST);
show('$_COOKIE', $_COOKIE);
$server = [];
foreach (['REQUEST_METHOD', 'QUERY_STRING', 'SCRIPT_NAME', 'HTTP_HOST', 'HTTP_USER_AGENT'] as $key) {
    $server[$key] = $_SERVER[$key] ?? '';
}
show('$_SERVER', $server);
