import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let end = line.endIndex
    
    while i < end {
        if current.isEmpty && line[i] == "\"" {
            // Quoted field starts at beginning of field
            i = line.index(after: i)
            current = ""
            while i < end {
                if line[i] == "\"" {
                    if i == end - 1 {
                        // Quote at very end of line: treat as literal
                        current.append("\"")
                        i = line.index(after: i)
                        break
                    }
                    let next = line.index(after: i)
                    if line[next] == "\"" {
                        // Escaped double quote
                        current.append("\"")
                        i = line.index(after: next)
                        continue
                    } else {
                        // Closing quote
                        i = next
                        break
                    }
                } else {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }
            // After quoted section, consume optional comma
            if i < end && line[i] == "," {
                i = line.index(after: i)
            }
            fields.append(current)
            current = ""
            continue
        }
        
        if line[i] == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
            continue
        }
        
        current.append(line[i])
        i = line.index(after: i)
    }
    fields.append(current)
    return fields
}
