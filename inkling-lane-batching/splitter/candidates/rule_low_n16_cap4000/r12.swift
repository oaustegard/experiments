func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    let n = chars.count
    var fields: [String] = []
    var i = 0

    while i <= n {
        var field = ""

        if i < n && chars[i] == "\"" {
            i += 1
            while i < n {
                if chars[i] == "\"" {
                    if i + 1 < n && chars[i + 1] == "\"" {
                        field.append("\"")
                        i += 2
                    } else {
                        i += 1
                        break
                    }
                } else {
                    field.append(chars[i])
                    i += 1
                }
            }

            if i < n && chars[i] != "," {
                while i < n && chars[i] != "," {
                    field.append(chars[i])
                    i += 1
                }
            }
        } else {
            while i < n && chars[i] != "," {
                field.append(chars[i])
                i += 1
            }
        }

        fields.append(field)

        if i < n && chars[i] == "," {
            i += 1
            continue
        }
        break
    }

    return fields
}
