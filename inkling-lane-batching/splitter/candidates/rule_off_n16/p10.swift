import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex
    let chars = Array(line)
    var index = 0
    while index < chars.count {
        let c = chars[index]
        if inQuotes {
            if c == "\"" {
                if index + 1 < chars.count && chars[index + 1] == "\"" {
                    current.append("\"")
                    index += 2
                    continue
                } else {
                    inQuotes = false
                    index += 1
                    continue
                }
            }
            current.append(c)
            index += 1
        } else {
            if c == "\"" && current.isEmpty {
                inQuotes = true
                index += 1
            } else if c == "," {
                fields.append(current)
                current = ""
                index += 1
            } else {
                current.append(c)
                index += 1
            }
        }
    }
    fields.append(current)
    return fields
}
