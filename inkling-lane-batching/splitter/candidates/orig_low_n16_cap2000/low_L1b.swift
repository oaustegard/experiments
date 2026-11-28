import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    let chars = Array(line)
    var i = 0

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
            }
            current.append(c)
            i += 1
        } else {
            if c == "\"" && current.isEmpty {
                inQuotes = true
                i += 1
            } else if c == "," {
                fields.append(current)
                current = ""
                i += 1
            } else {
                current.append(c)
                i += 1
            }
        }
    }

    fields.append(current)
    return fields
}
