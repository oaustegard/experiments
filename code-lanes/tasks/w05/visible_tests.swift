import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(mergeIntervals([[8, 10], [1, 3], [2, 6]]) == [[1, 6], [8, 10]])
check(mergeIntervals([[1, 4], [4, 5]]) == [[1, 5]])
check(mergeIntervals([[5, 1], [3]]) == [[1, 5]])
check(mergeIntervals([[1, 2], [3, 4]]) == [[1, 2], [3, 4]])
check(mergeIntervals([]) == [])
check(mergeIntervals([[1], [1, 2, 3]]) == [])
check(mergeIntervals([[1, 5], [1, 5], [2, 3]]) == [[1, 5]])
check(mergeIntervals([[Int.min, Int.max]]) == [[Int.min, Int.max]])
check(mergeIntervals([[Int.max, Int.max - 1], [Int.min, Int.min]]) == [[Int.min, Int.min], [Int.max - 1, Int.max]])

print("PASS \(passed)/\(total)")
