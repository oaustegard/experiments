import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    let chars = Array(line)
    while i < chars.count {
        let c = chars[i]
        if inQuotes {
            if c == "\"" {
                if i + 1 < chars.count && chars[i + 1] == "\"" {
                    current.append("\"")
                    i += 2
                    continue
                } else {
                    inQuotes = false
                    i += 1
                    continue
                }
            } else {
                current.append(c)
                i += 1
                continue
            }
        } else {
            if c == "\"" {
                inQuotes = true
                i += 1
                continue
            } else if c == "," {
                fields.append(current)
                current = ""
                i += 1
                continue
            } else {
                current.append(c)
                i += 1
                continue
            }
        }
    }
    fields.append(current)
    return fields
}
