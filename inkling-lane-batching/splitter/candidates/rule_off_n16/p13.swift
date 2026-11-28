import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    while i < line.endIndex {
        let ch = line[i]
        if ch == "\"" && current.isEmpty {
            // Quoted field
            i = line.index(after: i)
            while i < line.endIndex {
                if line[i] == "\"" {
                    if line.index(after: i, limitedBy: line.endIndex) == line.endIndex {
                        // closing quote at end of line
                        i = line.index(after: i)
                        break
                    }
                    let next = line.index(after: i)
                    if line[next] == "\"" {
                        current.append("\"")
                        i = line.index(after: next)
                        continue
                    } else {
                        i = next
                        break
                    }
                } else {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }
            // Expect a comma or end of line after closing quote
            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
                fields.append(current)
                current = ""
                continue
            }
            fields.append(current)
            current = ""
            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
            }
            continue
        }
        if ch == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
            continue
        }
        current.append(ch)
        i = line.index(after: i)
    }
    fields.append(current)
    return fields
}
