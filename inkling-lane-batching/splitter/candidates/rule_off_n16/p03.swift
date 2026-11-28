import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    var fieldStarted = false
    
    while i < line.endIndex {
        let ch = line[i]
        
        if !fieldStarted && ch == "\"" {
            // Start of quoted field
            inQuotes = true
            fieldStarted = true
            i = line.index(after: i)
            continue
        }
        
        if inQuotes {
            if ch == "\"" {
                if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                    // Doubled quote -> literal quote
                    current.append("\"")
                    i = line.index(after: line.index(after: i))
                } else {
                    // End of quoted field
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                current.append(ch)
                i = line.index(after: i)
            }
            continue
        }
        
        if ch == "," {
            fields.append(current)
            current = ""
            fieldStarted = false
            i = line.index(after: i)
        } else {
            current.append(ch)
            fieldStarted = true
            i = line.index(after: i)
        }
    }
    
    fields.append(current)
    return fields
}
