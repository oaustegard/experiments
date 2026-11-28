import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    var fieldStarted = false

    while i < line.endIndex {
        let c = line[i]
        if inQuotes {
            if c == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: i)
                } else {
                    inQuotes = false
                }
            } else {
                current.append(c)
            }
        } else {
            if c == "\"" && !fieldStarted {
                inQuotes = true
            } else if c == "," {
                fields.append(current)
                current = ""
                fieldStarted = false
            } else {
                current.append(c)
                fieldStarted = true
            }
        }
        i = line.index(after: i)
    }
    fields.append(current)
    return fields
}
