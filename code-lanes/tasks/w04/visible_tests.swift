import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(isBalanced("a(b[c]{d})"))
check(!isBalanced("([)]"))
check(!isBalanced("\\(("))
check(isBalanced("(\\))"))
check(isBalanced(""))
check(!isBalanced(")("))
check(!isBalanced("(("))
check(isBalanced("<(> 😀 [ ] {})"))
check(isBalanced("{[()()]}"))
check(!isBalanced("(]"))

print("PASS \(passed)/\(total)")
