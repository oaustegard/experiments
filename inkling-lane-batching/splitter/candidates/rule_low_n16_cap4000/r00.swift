func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var field = ""
    var atFieldStart = true
    var i = 0

    while i < chars.count {
        let c = chars[i]

        if atFieldStart && c == "\"" {
            field = ""
            i += 1
            atFieldStart = false

            while i < chars.count {
                if chars[i] == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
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

            if i < chars.count {
                if chars[i] == "," {
                    fields.append(field)
                    field = ""
                    i += 1
                    atFieldStart = true
                } else {
                    fields.append(field)
                    field = ""
                    atFieldStart = true
                }
            } else {
                atFieldStart = true
            }
            continue
        }

        if c == "," {
            fields.append(field)
            field = ""
            i += 1
            atFieldStart = true
        } else {
            field.append(c)
            i += 1
            atFieldStart = false
        }
    }

    fields.append(field)
    return fields
}
