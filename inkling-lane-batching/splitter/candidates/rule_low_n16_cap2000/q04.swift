func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var current = ""
    var i = 0

    while i < chars.count {
        let c = chars[i]

        if c == "\"" && current.isEmpty {
            i += 1
            var out = ""
            while i < chars.count {
                if chars[i] == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
                        out.append("\"")
                        i += 2
                    } else {
                        i += 1
                        break
                    }
                } else {
                    out.append(chars[i])
                    i += 1
                }
            }
            current = out
        } else if c == "," {
            fields.append(current)
            current = ""
            i += 1
        } else {
            current.append(c)
            i += 1
        }
    }

    fields.append(current)
    return fields
}
