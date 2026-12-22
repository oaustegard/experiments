<?php
// Links and a search box that change the query string: read it from $_GET.
$products = [
    ['name' => 'Punched cards, box of 2,000', 'price' => 12.50, 'cat' => 'supplies', 'year' => 1928],
    ['name' => 'Green-bar paper',             'price' => 8.75,  'cat' => 'supplies', 'year' => 1955],
    ['name' => 'COBOL-60 language report',    'price' => 24.00, 'cat' => 'books',    'year' => 1960],
    ['name' => 'PHP 8 pocket guide',          'price' => 39.95, 'cat' => 'books',    'year' => 2021],
    ['name' => 'Tape reel, 2,400 feet',       'price' => 17.20, 'cat' => 'storage',  'year' => 1964],
    ['name' => 'Floppy disk, 8 inch',         'price' => 3.10,  'cat' => 'storage',  'year' => 1971],
];

$sort = $_GET['sort'] ?? 'name';
$cat  = $_GET['cat'] ?? '';
$q    = trim($_GET['q'] ?? '');

$shown = array_filter($products, fn($p) =>
    ($cat === '' || $p['cat'] === $cat) && ($q === '' || stripos($p['name'], $q) !== false));
usort($shown, fn($a, $b) => $sort === 'name' ? strcasecmp($a['name'], $b['name']) : $a[$sort] <=> $b[$sort]);

function link_to(array $change, string $label): string {
    $query = http_build_query(array_merge($_GET, $change));
    return '<a href="?' . htmlspecialchars($query) . '">' . htmlspecialchars($label) . '</a>';
}
?>
<!doctype html>
<meta charset="utf-8">
<title>The card shop</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 1.5rem; }
  table { border-collapse: collapse; margin-top: 1rem; }
  td, th { border-bottom: 1px solid #ddd; padding: .35rem .8rem; text-align: left; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  nav a { margin-right: .6rem; }
</style>
<h1>The card shop</h1>
<form>
  <input name="q" value="<?= htmlspecialchars($q) ?>" placeholder="Search">
  <?php if ($cat): ?><input type="hidden" name="cat" value="<?= htmlspecialchars($cat) ?>"><?php endif; ?>
  <button>Search</button>
</form>
<nav>
  <?= link_to(['cat' => ''], 'Everything') ?>
  <?php foreach (array_unique(array_column($products, 'cat')) as $c): ?>
    <?= link_to(['cat' => $c], ucfirst($c)) ?>
  <?php endforeach; ?>
</nav>
<table>
  <tr>
    <th><?= link_to(['sort' => 'name'], 'Product') ?></th>
    <th><?= link_to(['sort' => 'year'], 'Since') ?></th>
    <th class="num"><?= link_to(['sort' => 'price'], 'Price') ?></th>
  </tr>
  <?php foreach ($shown as $p): ?>
    <tr>
      <td><?= htmlspecialchars($p['name']) ?></td>
      <td><?= $p['year'] ?></td>
      <td class="num">$<?= number_format($p['price'], 2) ?></td>
    </tr>
  <?php endforeach; ?>
</table>
<p><?= count($shown) ?> of <?= count($products) ?> products,
   total $<?= number_format(array_sum(array_column($shown, 'price')), 2) ?></p>
