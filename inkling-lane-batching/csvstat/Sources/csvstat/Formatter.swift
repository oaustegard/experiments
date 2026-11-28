import Foundation

func renderTable(_ stats: [ColumnStats]) -> String {
    if stats.isEmpty {
        return "No numeric columns found"
    }

    let headers = ["Column", "Count", "Mean", "Median", "Min", "Max", "StdDev"]

    var rows: [[String]] = []
    for s in stats {
        rows.append([
            s.name,
            String(s.count),
            String(format: "%.3f", s.mean),
            String(format: "%.3f", s.median),
            String(format: "%.3f", s.min),
            String(format: "%.3f", s.max),
            String(format: "%.3f", s.stdDev)
        ])
    }

    var widths = headers.map { $0.count }
    for row in rows {
        for (i, cell) in row.enumerated() {
            if cell.count > widths[i] {
                widths[i] = cell.count
            }
        }
    }

    func pad(_ cell: String, width: Int, rightAligned: Bool) -> String {
        let padding = width - cell.count
        if padding <= 0 { return cell }
        let spaces = String(repeating: " ", count: padding)
        return rightAligned ? spaces + cell : cell + spaces
    }

    var lines: [String] = []

    let headerLine = headers.enumerated().map { i, h in
        pad(h, width: widths[i], rightAligned: i > 0)
    }.joined(separator: "  ")
    lines.append(headerLine)

    let separator = widths.enumerated().map { i, w in
        String(repeating: "-", count: w)
    }.joined(separator: "  ")
    lines.append(separator)

    for row in rows {
        let line = row.enumerated().map { i, cell in
            pad(cell, width: widths[i], rightAligned: i > 0)
        }.joined(separator: "  ")
        lines.append(line)
    }

    return lines.joined(separator: "\n")
}
