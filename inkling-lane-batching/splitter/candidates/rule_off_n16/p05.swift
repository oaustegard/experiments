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
                let next = line.index(after: i)
                if next < line.endIndex && line[next] == "\"" {
                    current.append("\"")
                    i = line.index(after: next)
                } else {
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                current.append(char)
                i = line.index(after: i)
            }
        } else {
            if char == "," {
                fields.append(current)
                current = ""
                i = line.index(after: i)
            } else if char == "\"" && current.isEmpty {
                inQuotes = true
                i = line.index(after: i)
            } else {
                current.append(char)
                i = line.index(after: i)
            }
        }
    }
    
    fields.append(current)
    return fields
}
