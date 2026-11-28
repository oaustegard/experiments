func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var current = ""
    var i = 0

    while true {
        if i >= chars.count {
            fields.append(current)
            break
        }

        if chars[i] == "\"" {
            current = ""
            i += 1
            while i < chars.count {
                if chars[i] == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
                        current.append("\"")
                        i += 2
                    } else {
                        i += 1
                        break
                    }
                } else {
                    current.append(chars[i])
                    i += 1
                }
            }

            if i < chars.count && chars[i] == "," {
                i += 1
                fields.append(current)
                current = ""
                continue
            } else {
                fields.append(current)
                break
            }
        } else {
            while i < chars.count && chars[i] != "," {
                current.append(chars[i])
                i += 1
            }

            if i < chars.count && chars[i] == "," {
                fields.append(current)
                current = ""
                i += 1
                continue
            } else {
                fields.append(current)
                break
            }
        }
    }

    return fields
}
