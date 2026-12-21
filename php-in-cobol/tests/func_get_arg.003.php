<?php

try {
    var_dump(func_get_arg(0));
} catch (\Error $e) {
    echo $e::class, ': ', $e->getMessage(), PHP_EOL;
}

?>
