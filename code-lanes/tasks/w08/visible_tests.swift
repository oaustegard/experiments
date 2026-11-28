import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: 1) == [[4, 1], [5, 2], [6, 3]])
check(rotateMatrix([[1, 2], [3, 4]], quarterTurns: -1) == [[2, 4], [1, 3]])
check(rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: 2) == [[6, 5, 4], [3, 2, 1]])
check(rotateMatrix([[1, 2], [3]], quarterTurns: 1) == nil)
check(rotateMatrix([[1, 2], [3]], quarterTurns: 0) == nil)
check(rotateMatrix([], quarterTurns: 1) == [])
check(rotateMatrix([[], []], quarterTurns: 3) == [])
check(rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: 4) == [[1, 2, 3], [4, 5, 6]])
check(rotateMatrix([[1, 2], [3, 4]], quarterTurns: 5) == rotateMatrix([[1, 2], [3, 4]], quarterTurns: 1))
check(rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: -1) == [[3, 6], [2, 5], [1, 4]])

print("PASS \(passed)/\(total)")
