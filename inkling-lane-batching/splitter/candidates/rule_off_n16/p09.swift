import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    while i < line.endIndex {
        let ch = line[i]
        if ch == "\"" && current.isEmpty {
            // Start of quoted field
            current = ""
            i = line.index(after: i)
            while i < line.endIndex {
                let c = line[i]
                if c == "\"" {
                    if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                        current.append("\"")
                        i = line.index(i, offsetBy: 2)
                        continue
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    current.append(c)
                    i = line.index(after: i)
                }
            }
            // After quoted field, skip to next comma
            while i < line.endIndex && line[i] != "," {
                current.append(line[i])
                i = line.index(after: i)
            }
            fields.append(current)
            current = ""
            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
            }
        } else if ch == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(ch)
            i = line.index(after: i)
        }
    }
    fields.append(current)
    return fields
}
