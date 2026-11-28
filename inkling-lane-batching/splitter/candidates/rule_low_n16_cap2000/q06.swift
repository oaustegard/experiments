func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var fieldStart = true
    var idx = 0

    while idx < chars.count {
        let c = chars[idx]

        if inQuotes {
            if c == "\"" {
                if idx + 1 < chars.count && chars[idx + 1] == "\"" {
                    current.append("\"")
                    idx += 2
                    continue
                } else {
                    inQuotes = false
                    fieldStart = false
                    idx += 1
                    continue
                }
            } else {
                current.append(c)
                idx += 1
                continue
            }
        } else {
            if c == "\"" && fieldStart {
                inQuotes = true
                fieldStart = false
                idx += 1
                continue
            } else if c == "," {
                fields.append(current)
                current = ""
                fieldStart = true
                idx += 1
                continue
            } else {
                current.append(c)
                fieldStart = false
                idx += 1
                continue
            }
        }
    }

    fields.append(current)
    return fields
}
