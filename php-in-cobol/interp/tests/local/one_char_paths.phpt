--TEST--
One-character file and directory names, and relative paths after is_dir
--FILE--
<?php
@unlink("d/b");
if (!is_dir("d")) mkdir("d");
var_dump(is_dir("d"), is_dir("/"), is_file("d"));
file_put_contents("d/b", "x\ny\n");
var_dump(is_file("d/b"), count(file("d/b")));
file_put_contents("a", "1");
var_dump(is_file("a"), is_dir("a"), unlink("a"), file_exists("a"), unlink("d/b"));
?>
--EXPECT--
bool(true)
bool(true)
bool(false)
bool(true)
int(2)
bool(true)
bool(false)
bool(true)
bool(false)
bool(true)
