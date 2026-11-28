import Foundation

func rotateMatrix(_ m: [[Int]], quarterTurns: Int) -> [[Int]]? {
    guard let first = m.first else { return [] }
    if m.contains(where: { $0.count != first.count }) { return nil }
    if first.isEmpty { return [] }
    var cur = m
    let t = ((quarterTurns % 4) + 4) % 4
    for _ in 0..<t {
        let rows = cur.count, cols = cur[0].count
        var next = [[Int]](repeating: [Int](repeating: 0, count: rows), count: cols)
        for r in 0..<rows {
            for c in 0..<cols {
                next[c][r] = cur[rows - 1 - r][c]
            }
        }
        cur = next
    }
    return cur
}
