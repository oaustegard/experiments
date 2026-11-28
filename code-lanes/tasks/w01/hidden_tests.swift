import Foundation
var passed = 0
var total = 0
func check(_ c: Bool) { total += 1; if c { passed += 1 } }

check(csvJoinRow([]) == "")
check(csvJoinRow(["a", "b", "c"]) == "a,b,c")
check(csvJoinRow(["a,b", "c"]) == "\"a,b\",c")
check(csvJoinRow(["say \"hi\""]) == "\"say \"\"hi\"\"\"")
check(csvJoinRow(["line1\nline2"]) == "\"line1\nline2\"")
check(csvJoinRow(["a\r\nb"]) == "\"a\r\nb\"")
check(csvJoinRow(["\r"]) == "\"\r\"")
check(csvJoinRow([""]) == "\"\"")
check(csvJoinRow(["", ""]) == ",")
check(csvJoinRow(["a", ""]) == "a,")
check(csvJoinRow(["", "a"]) == ",a")
check(csvJoinRow([" a "]) == " a ")
check(csvJoinRow(["\""]) == "\"\"\"\"")
check(csvJoinRow([",", ","]) == "\",\",\",\"")
check(csvJoinRow(["é,ü", "日本"]) == "\"é,ü\",日本")
check(csvJoinRow(["a;b", "c\td"]) == "a;b,c\td")
check(csvJoinRow(["x"]) == "x")
check(csvJoinRow(["a\"b"]) == "\"a\"\"b\"")
check(Array(csvJoinRow(["\"\u{301}"]).unicodeScalars) == ["\"", "\"", "\"", "\u{301}", "\""])
check(csvJoinRow(["1", "2", "3", "4", "5"]) == "1,2,3,4,5")
check(csvJoinRow(["", "", ""]) == ",,")
check(csvJoinRow(["a", "b\nc", "", "d\"e,f"]) == "a,\"b\nc\",,\"d\"\"e,f\"")

print("PASS \(passed)/\(total)")
