func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var current = ""
    var i = 0

    while i < chars.count {
        if current.isEmpty && chars[i] == "\"" {
            i += 1
            var quoted = ""
            while i < chars.count {
                if chars[i] == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
                        quoted.append("\"")
                        i += 2
                    } else {
                        i += 1
                        break
                    }
                } else {
                    quoted.append(chars[i])
                    i += 1
                }
            }
            current = quoted
            continue
        }

        if chars[i] == "," {
            fields.append(current)
            current = ""
            i += 1
            continue
        }

        current.append(chars[i])
        i += 1
    }

    fields.append(current)
    return fields
}
