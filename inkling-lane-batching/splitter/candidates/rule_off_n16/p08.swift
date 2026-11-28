import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let end = line.endIndex
    while i < end {
        let c = line[i]
        if c == "\"" && current.isEmpty {
            // Start of quoted field
            i = line.index(after: i)
            var quoted = ""
            while i < end {
                let ch = line[i]
                if ch == "\"" {
                    if line.index(after: i) < end && line[line.index(after: i)] == "\"" {
                        quoted.append("\"")
                        i = line.index(i, offsetBy: 2)
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    quoted.append(ch)
                    i = line.index(after: i)
                }
            }
            // After closing quote, skip spaces before delimiter
            while i < end && line[i] == " " {
                i = line.index(after: i)
            }
            if i < end && line[i] == "," {
                i = line.index(after: i)
            }
            fields.append(quoted)
        } else if c == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(c)
            i = line.index(after: i)
        }
    }
    fields.append(current)
    return fields
}
