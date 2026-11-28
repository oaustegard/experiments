import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var index = line.startIndex

    while index < line.endIndex {
        let char = line[index]
        if inQuotes {
            if char == "\"" {
                if line.index(after: index) < line.endIndex && line[line.index(after: index)] == "\"" {
                    current.append("\"")
                    index = line.index(after: index)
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
        index = line.index(after: index)
    }
    fields.append(current)
    return fields
}
