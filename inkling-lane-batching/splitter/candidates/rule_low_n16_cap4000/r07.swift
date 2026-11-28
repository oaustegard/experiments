func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var i = 0

    while true {
        var field = ""

        if i < chars.count && chars[i] == "\"" {
            i += 1
            while i < chars.count {
                if chars[i] == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
                        field.append("\"")
                        i += 2
                        continue
                    } else {
                        i += 1
                        break
                    }
                }
                field.append(chars[i])
                i += 1
            }
            while i < chars.count && chars[i] != "," {
                field.append(chars[i])
                i += 1
            }
        } else {
            while i < chars.count && chars[i] != "," {
                field.append(chars[i])
                i += 1
            }
        }

        fields.append(field)

        if i < chars.count && chars[i] == "," {
            i += 1
            continue
        }
        break
    }

    return fields
}
