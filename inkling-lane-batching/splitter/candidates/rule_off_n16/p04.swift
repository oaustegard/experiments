import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let end = line.endIndex
    while i < end {
        let ch = line[i]
        if ch == "\"" && current.isEmpty {
            // start of quoted field
            i = line.index(after: i)
            var quoted = ""
            while i < end {
                let c = line[i]
                if c == "\"" {
                    if line.index(after: i) < end && line[line.index(after: i)] == "\"" {
                        quoted.append("\"")
                        i = line.index(i, offsetBy: 2)
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    quoted.append(c)
                    i = line.index(after: i)
                }
            }
            current = quoted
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
