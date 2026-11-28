import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(csvJoinRow(["a", "b,c", "d"]) == "a,\"b,c\",d")
check(csvJoinRow(["say \"hi\""]) == "\"say \"\"hi\"\"\"")
check(csvJoinRow(["x", ""]) == "x,")
check(csvJoinRow([]) == "")
check(csvJoinRow([""]) == "\"\"")
check(csvJoinRow(["a\nb"]) == "\"a\nb\"")
check(csvJoinRow(["a\r\nb", "c"]) == "\"a\r\nb\",c")
check(csvJoinRow(["a b", "c\td", "e;f"]) == "a b,c\td,e;f")
check(csvJoinRow(["", ""]) == ",")
check(csvJoinRow(["plain"]) == "plain")

print("PASS \(passed)/\(total)")
