import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let end = line.endIndex
    
    while i < end {
        let char = line[i]
        if char == "\"" {
            // Start of a quoted field only if we're at the beginning of the field
            if current.isEmpty && fields.isEmpty == false || (current.isEmpty && i == line.startIndex) {
                // Simplified: check if current is empty and this is the start of a field
                if current.isEmpty {
                    i = line.index(after: i)
                    var field = ""
                    while i < end {
                        let c = line[i]
                        if c == "\"" {
                            if line.index(after: i) < end && line[line.index(after: i)] == "\"" {
                                field.append("\"")
                                i = line.index(i, offsetBy: 2)
                            } else {
                                i = line.index(after: i)
                                break
                            }
                        } else {
                            field.append(c)
                            i = line.index(after: i)
                        }
                    }
                    fields.append(field)
                    if i < end && line[i] == "," {
                        i = line.index(after: i)
                    }
                    continue
                }
            }
            current.append(char)
            i = line.index(after: i)
        } else if char == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(char)
            i = line.index(after: i)
        }
    }
    fields.append(current)
    return fields
}
