<?php
// The kind of report COBOL was built for, as a web page.
$staff = [
    ['name' => 'Grace Hopper',    'dept' => 'Compilers', 'hours' => 42.5, 'rate' => 61.00],
    ['name' => 'Jean Sammet',     'dept' => 'Languages', 'hours' => 38.0, 'rate' => 58.50],
    ['name' => 'Howard Bromberg', 'dept' => 'Committee', 'hours' => 45.0, 'rate' => 49.25],
    ['name' => 'Mary Hawes',      'dept' => 'Committee', 'hours' => 40.0, 'rate' => 52.75],
];

function gross(float $hours, float $rate): float {
    $overtime = max(0, $hours - 40);
    return ($hours - $overtime) * $rate + $overtime * $rate * 1.5;
}

$totals = [];
foreach ($staff as $i => $s) {
    $staff[$i]['gross'] = gross($s['hours'], $s['rate']);
    $totals[$s['dept']] = ($totals[$s['dept']] ?? 0) + $staff[$i]['gross'];
}
arsort($totals);
$max = max($totals);
?>
<!doctype html>
<meta charset="utf-8">
<title>Payroll</title>
<style>
  body { font-family: ui-monospace, Menlo, monospace; margin: 1.5rem; background: #f7f3e3; }
  table { border-collapse: collapse; }
  td, th { padding: .25rem .9rem; text-align: left; }
  tr:nth-child(even) { background: #dcecd3; }
  .num { text-align: right; }
  .bar { display: inline-block; height: .8rem; background: #3d6b35; }
</style>
<h2>Payroll for the week of <?= date('j F Y') ?></h2>
<table>
  <tr><th>Name</th><th>Department</th><th class="num">Hours</th><th class="num">Gross</th></tr>
  <?php foreach ($staff as $s): ?>
    <tr>
      <td><?= $s['name'] ?></td>
      <td><?= $s['dept'] ?></td>
      <td class="num"><?= number_format($s['hours'], 1) ?></td>
      <td class="num">$<?= number_format($s['gross'], 2) ?></td>
    </tr>
  <?php endforeach; ?>
  <tr><th colspan="3">Total</th><th class="num">$<?= number_format(array_sum($totals), 2) ?></th></tr>
</table>
<h3>By department</h3>
<?php foreach ($totals as $dept => $sum): ?>
  <p><?= str_pad($dept, 10) ?>
     <span class="bar" style="width: <?= round($sum / $max * 16, 1) ?>rem"></span>
     $<?= number_format($sum) ?></p>
<?php endforeach; ?>
