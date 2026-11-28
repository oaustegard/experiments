import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    
    while i < line.endIndex {
        let char = line[i]
        if inQuotes {
            if char == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: i)
                } else {
                    inQuotes = false
                }
            } else {
                current.append(char)
            }
        } else {
            if char == "\"" {
                inQuotes = true
            } else if char == "," {
                fields.append(current)
                current = ""
            } else {
                current.append(char)
            }
        }
        i = line.index(after: i)
    }
    fields.append(current)
    return fields
}
