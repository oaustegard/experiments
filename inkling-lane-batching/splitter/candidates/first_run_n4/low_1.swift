import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex

    while i < line.endIndex {
        let ch = line[i]

        if inQuotes {
            if ch == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: line.index(after: i))
                } else {
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                current.append(ch)
                i = line.index(after: i)
            }
        } else {
            if ch == "\"" && current.isEmpty {
                inQuotes = true
                i = line.index(after: i)
            } else if ch == "," {
                fields.append(current)
                current = ""
                i = line.index(after: i)
            } else {
                current.append(ch)
                i = line.index(after: i)
            }
        }
    }

    fields.append(current)
    return fields
}
