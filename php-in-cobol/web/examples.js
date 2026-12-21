// The sample scripts offered by the page. Each one prints the same output on PHP 8.3
// and on this interpreter; wasm/check_examples.py verifies that.
export const EXAMPLES = [
  {
    id: "payroll",
    name: "Payroll report",
    code: `<?php
// A report in the style COBOL was built for.
$staff = [
    ['name' => 'Grace Hopper',     'dept' => 'Compilers', 'hours' => 42.5, 'rate' => 61.00],
    ['name' => 'Jean Sammet',      'dept' => 'Languages', 'hours' => 38.0, 'rate' => 58.50],
    ['name' => 'Howard Bromberg',  'dept' => 'Committee', 'hours' => 45.0, 'rate' => 49.25],
    ['name' => 'Mary Hawes',       'dept' => 'Committee', 'hours' => 40.0, 'rate' => 52.75],
];

function gross(float $hours, float $rate): float {
    $overtime = max(0, $hours - 40);
    return ($hours - $overtime) * $rate + $overtime * $rate * 1.5;
}

printf("%-18s %-10s %6s %10s\\n", "NAME", "DEPT", "HOURS", "GROSS");
echo str_repeat('-', 47), "\\n";
$total = 0;
foreach ($staff as $s) {
    $g = gross($s['hours'], $s['rate']);
    $total += $g;
    printf("%-18s %-10s %6.1f %10s\\n", $s['name'], $s['dept'], $s['hours'], number_format($g, 2));
}
echo str_repeat('-', 47), "\\n";
printf("%36s %10s\\n", "TOTAL", number_format($total, 2));
`,
  },
  {
    id: "arrays",
    name: "Arrays and sorting",
    code: `<?php
$langs = ['COBOL' => 1959, 'Lisp' => 1958, 'Fortran' => 1957, 'PHP' => 1995, 'ALGOL' => 1958];

asort($langs);
foreach ($langs as $name => $year) {
    echo str_pad($name, 8), " $year\\n";
}

$old = array_filter($langs, fn($y) => $y < 1960);
echo "Before 1960: ", implode(', ', array_keys($old)), "\\n";

$ages = array_map(fn($y) => 2026 - $y, $langs);
arsort($ages);
print_r($ages);

$byYear = [];
foreach ($langs as $name => $year) {
    $byYear[$year][] = $name;
}
ksort($byYear);
var_dump($byYear[1958]);
`,
  },
  {
    id: "functions",
    name: "Recursion and closures",
    code: `<?php
function fib(int $n): int {
    static $memo = [];
    return $memo[$n] ??= $n < 2 ? $n : fib($n - 1) + fib($n - 2);
}
echo "fib(80) = ", fib(80), "\\n";

function counter(): callable {
    $count = 0;
    return function () use (&$count) {
        return ++$count;
    };
}
$tick = counter();
$tick();
$tick();
echo "counter: ", $tick(), "\\n";

$words = explode(' ', 'the quick brown fox jumps over the lazy dog');
$lengths = array_reduce($words, function ($acc, $w) {
    $acc[strlen($w)] = ($acc[strlen($w)] ?? 0) + 1;
    return $acc;
}, []);
ksort($lengths);
foreach ($lengths as $len => $n) {
    echo "$len letters: ", str_repeat('#', $n), "\\n";
}
`,
  },
  {
    id: "errors",
    name: "Exceptions and warnings",
    code: `<?php
function divide($a, $b) {
    if ($b === 0) {
        throw new InvalidArgumentException("cannot divide $a by zero");
    }
    return intdiv($a, $b);
}

foreach ([[10, 3], [1, 0]] as [$a, $b]) {
    try {
        echo "$a / $b = ", divide($a, $b), "\\n";
    } catch (InvalidArgumentException $e) {
        echo get_class($e), ": ", $e->getMessage(), "\\n";
    } finally {
        echo "done with $a and $b\\n";
    }
}

$row = ['id' => 7];
echo "name is '", $row['name'], "'\\n";   // a warning, as in PHP
echo 7 % 0;                               // an uncaught DivisionByZeroError
`,
  },
  {
    id: "html",
    name: "An HTML page",
    code: `<?php
// Tick "Show as HTML" to see the page this prints.
$title = "Multiplication table";
?>
<h2><?= htmlspecialchars($title) ?></h2>
<table border="1" cellpadding="4" style="border-collapse: collapse; font-family: sans-serif">
<?php for ($r = 1; $r <= 9; $r++): ?>
  <tr>
<?php for ($c = 1; $c <= 9; $c++): ?>
    <td style="text-align: right<?= $r === $c ? '; background: #ffe08a' : '' ?>"><?= $r * $c ?></td>
<?php endfor; ?>
  </tr>
<?php endfor; ?>
</table>
`,
  },
  {
    id: "mandelbrot",
    name: "Mandelbrot set",
    code: `<?php
$chars = " .:-=+*#%@";
for ($y = -1.2; $y <= 1.21; $y += 0.12) {
    $line = '';
    for ($x = -2.1; $x <= 0.6; $x += 0.042) {
        $re = $im = 0.0;
        for ($i = 0; $i < 30 && $re * $re + $im * $im <= 4; $i++) {
            [$re, $im] = [$re * $re - $im * $im + $x, 2 * $re * $im + $y];
        }
        $line .= $i === 30 ? '@' : $chars[$i % 9];
    }
    echo $line, "\\n";
}
`,
  },
];
