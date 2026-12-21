--TEST--
built-in exceptions: catch by class, finally with return/break, throws from callbacks
--FILE--
<?php
function thrower($n) { if ($n > 0) throw new InvalidArgumentException("bad $n", 7); return "ok"; }
try { thrower(3); } catch (RuntimeException $e) { echo "no\n"; } catch (\LogicException | TypeError $e) {
    echo get_class($e), " ", $e->getMessage(), " ", $e->getCode(), " ", $e->getLine(), "\n"; }
try { echo intdiv(1, 0); } catch (DivisionByZeroError $e) { echo $e->getMessage(), "\n"; }
try { echo 1 % 0; } catch (Error $e) { echo get_class($e), ": ", $e->getMessage(), "\n"; }
function f() { try { return "from-try"; } finally { echo "finally "; } }
echo f(), "\n";
for ($i = 0; $i < 3; $i++) {
    try {
        try { if ($i == 1) throw new Exception("one"); if ($i == 2) break; echo "body$i "; }
        finally { echo "fin$i "; }
    } catch (Exception $e) { echo "caught ", $e->getMessage(), " "; continue; }
}
echo "\n";
try { array_map(function($x) { if ($x == 2) throw new Exception("in callback $x"); echo "cb$x "; }, [1,2,3]); }
catch (Exception $e) { echo $e->getMessage(), "\n"; }
function deep($d) { if ($d == 0) throw new ValueError("deep"); deep($d - 1); }
try { deep(50); } catch (ValueError $e) { echo $e->getMessage(), " ", $e instanceof Error ? "isError" : "no", "\n"; }
try { try { throw new Exception("inner"); } catch (Exception $e) { throw new RuntimeException("outer", 1, $e); } finally { echo "F "; } }
catch (RuntimeException $e) { echo $e->getMessage(), " <- ", $e->getPrevious()->getMessage(), "\n"; }
$x = null; try { $x->foo(); } catch (Error $e) { echo $e->getMessage(), "\n"; }
try { thrower(0); undefined_fn(); } catch (Error $e) { echo $e->getMessage(), "\n"; }
throw new Exception("final");
?>
--EXPECTF--
InvalidArgumentException bad 3 7 2
Division by zero
DivisionByZeroError: Modulo by zero
finally from-try
body0 fin0 fin1 caught one fin2 
cb1 in callback 2
deep isError
F outer <- inner
Call to a member function foo() on null
Call to undefined function undefined_fn()

Fatal error: Uncaught Exception: final in %s:24
Stack trace:
#0 {main}
  thrown in %s on line 24
