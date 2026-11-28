import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    let end = line.endIndex

    while i < end {
        let c = line[i]
        if inQuotes {
            if c == "\"" {
                if line.index(after: i) < end && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: i)
                } else {
                    inQuotes = false
                }
            } else {
                current.append(c)
            }
        } else {
            if c == "\"" {
                inQuotes = true
            } else if c == "," {
                fields.append(current)
                current = ""
            } else {
                current.append(c)
            }
        }
        i = line.index(after: i)
    }
    fields.append(current)
    return fields
}
