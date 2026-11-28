import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    var inQuotes = false
    var fieldStarted = false
    var isQuotedField = false
    
    while i < line.endIndex {
        let char = line[i]
        
        if inQuotes {
            if char == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    current.append("\"")
                    i = line.index(after: i)
                } else {
                    inQuotes = false
                    fieldStarted = true
                }
            } else {
                current.append(char)
            }
        } else {
            if char == "\"" && !fieldStarted && current.isEmpty {
                inQuotes = true
                isQuotedField = true
                fieldStarted = true
            } else if char == "," && !isQuotedField {
                fields.append(current)
                current = ""
                fieldStarted = false
                isQuotedField = false
            } else {
                current.append(char)
                fieldStarted = true
            }
        }
        i = line.index(after: i)
    }
    
    fields.append(current)
    return fields
}
