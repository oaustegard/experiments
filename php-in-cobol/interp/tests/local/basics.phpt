--TEST--
echo, arithmetic, strings, arrays, control flow, functions, closures
--FILE--
<?php
echo "hello\n";
$a = 1; $b = 2;
echo $a + $b, " ", $a - $b, " ", 7/2, " ", 7 % 3, " ", 2**10, " ", 0.1+0.2, "\n";
$s = "x";
for ($i = 0; $i < 3; $i++) { $s .= $i; }
echo "s=$s {$s}y\n";
$arr = [1, 2, "a" => 3];
$arr[] = 4;
var_dump($arr);
foreach ($arr as $k => $v) { echo "$k:$v,"; }
echo "\n";
function fact($n) { return $n <= 1 ? 1 : $n * fact($n - 1); }
echo fact(20), "\n";
$i = 0; while (true) { if (++$i > 5) break; if ($i == 2) continue; echo $i; }
echo "\n";
switch ($i) { case 6: echo "six"; break; default: echo "no"; }
echo "\n";
$f = function($x) use ($a) { return $x + $a; };
echo $f(10), "\n";
$g = fn($x) => $x * $b;
print_r(array_map($g, [1,2,3]));
printf("%05.1f|%-6s|%d\n", 3.14159, "ab", 42);
var_export([1, [true, null, 1.5, "q'"]]);
echo "\n";
function byref(array &$x) { $x[] = 9; }
$z = []; byref($z); var_dump($z);
echo intdiv(7,2), " ", str_repeat("-", 10), "\n";
echo $arr["nope"] ?? "dflt", "\n";
$m = [[1,2],[3,4]];
$m[1][0] += 10;
$m[1][0]++;
echo $m[1][0], " ", count($m), "\n";
[$p, $q] = [5, 6]; echo "$p$q\n";
?>
--EXPECT--
hello
3 -1 3.5 1 1024 0.3
s=x012 x012y
array(4) {
  [0]=>
  int(1)
  [1]=>
  int(2)
  ["a"]=>
  int(3)
  [2]=>
  int(4)
}
0:1,1:2,a:3,2:4,
2432902008176640000
1345
six
11
Array
(
    [0] => 2
    [1] => 4
    [2] => 6
)
003.1|ab    |42
array (
  0 => 1,
  1 => 
  array (
    0 => true,
    1 => NULL,
    2 => 1.5,
    3 => 'q\'',
  ),
)
array(1) {
  [0]=>
  int(9)
}
3 ----------
dflt
14 2
56
