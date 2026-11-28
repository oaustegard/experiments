import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let end = line.endIndex
    
    while i < end {
        // skip leading spaces before field? Keep simple: no trim
        if line[i] == "\"" {
            // quoted field at start of current field
            current = ""
            i = line.index(after: i)
            while i < end {
                if line[i] == "\"" {
                    if line.index(after: i) < end && line[line.index(after: i)] == "\"" {
                        current.append("\"")
                        i = line.index(i, offsetBy: 2)
                    } else {
                        i = line.index(after: i)
                        // after closing quote, skip spaces until comma or end
                        while i < end && line[i] == " " { i = line.index(after: i) }
                        if i < end && line[i] != "," {
                            // trailing junk after closing quote: treat as literal
                            while i < end && line[i] != "," {
                                current.append(line[i])
                                i = line.index(after: i)
                            }
                        }
                        break
                    }
                } else {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }
            fields.append(current)
            if i < end && line[i] == "," {
                i = line.index(after: i)
            }
        } else {
            // unquoted field: read until comma; quotes in middle are literal
            current = ""
            while i < end && line[i] != "," {
                current.append(line[i])
                i = line.index(after: i)
            }
            fields.append(current)
            if i < end && line[i] == "," {
                i = line.index(after: i)
            }
        }
    }
    
    return fields
}
