import Foundation

func mergeIntervals(_ intervals: [[Int]]) -> [[Int]] {
    var items: [(Int, Int)] = []
    for iv in intervals where iv.count == 2 {
        items.append((min(iv[0], iv[1]), max(iv[0], iv[1])))
    }
    items.sort { $0.0 != $1.0 ? $0.0 < $1.0 : $0.1 < $1.1 }
    var result: [[Int]] = []
    for (s, e) in items {
        if let last = result.last, s <= last[1] {
            if e > last[1] { result[result.count - 1][1] = e }
        } else {
            result.append([s, e])
        }
    }
    return result
}
