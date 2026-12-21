<?php
$base = 50;
try {
    $base[$base] -= 0;
} catch (Error $e) {
    echo $e::class, ': ', $e->getMessage(), "\n";
}
?>
