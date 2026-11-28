func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var field = ""
    var fieldAtStart = true
    var i = 0

    while i < chars.count {
        let c = chars[i]

        if c == "," {
            fields.append(field)
            field = ""
            fieldAtStart = true
            i += 1
            continue
        }

        if fieldAtStart && c == "\"" {
            field = ""
            fieldAtStart = false
            i += 1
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
            continue
        }

        field.append(c)
        fieldAtStart = false
        i += 1
    }

    fields.append(field)
    return fields
}
