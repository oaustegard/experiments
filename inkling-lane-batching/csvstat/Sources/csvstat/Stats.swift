import Foundation

struct ColumnStats {
    let name: String
    let count: Int
    let mean: Double
    let median: Double
    let min: Double
    let max: Double
    let stdDev: Double
}

func computeStats(headers: [String], rows: [[String]]) -> [ColumnStats] {
    var values: [[Double]] = Array(repeating: [], count: headers.count)
    // A column is numeric only if every non-empty cell parses as a Double.
    var isNumeric = Array(repeating: true, count: headers.count)
    for row in rows {
        for i in headers.indices {
            if i < row.count {
                let trimmed = row[i].trimmingCharacters(in: .whitespaces)
                if trimmed.isEmpty { continue }
                if let d = Double(trimmed) {
                    values[i].append(d)
                } else {
                    isNumeric[i] = false
                }
            }
        }
    }
    var stats: [ColumnStats] = []
    for (i, name) in headers.enumerated() {
        let vals = values[i]
        if !isNumeric[i] || vals.isEmpty { continue }
        let sorted = vals.sorted()
        let count = sorted.count
        let mean = sorted.reduce(0, +) / Double(count)
        let median: Double
        if count % 2 == 1 {
            median = sorted[count / 2]
        } else {
            median = (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
        }
        let min = sorted.first!
        let max = sorted.last!
        let variance = sorted.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(count)
        let stdDev = variance.squareRoot()
        stats.append(ColumnStats(name: name, count: count, mean: mean, median: median, min: min, max: max, stdDev: stdDev))
    }
    return stats
}
