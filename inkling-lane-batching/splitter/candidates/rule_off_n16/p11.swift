import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var fieldStarted = false
    var i = line.startIndex

    while i < line.endIndex {
        let c = line[i]
        if inQuotes {
            if c == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: line.index(after: i))
                } else {
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                current.append(c)
                i = line.index(after: i)
            }
        } else {
            if c == "\"" && !fieldStarted {
                inQuotes = true
                fieldStarted = true
                i = line.index(after: i)
            } else if c == "," {
                fields.append(current)
                current = ""
                fieldStarted = false
                i = line.index(after: i)
            } else {
                current.append(c)
                fieldStarted = true
                i = line.index(after: i)
            }
        }
    }
    fields.append(current)
    return fields
}
