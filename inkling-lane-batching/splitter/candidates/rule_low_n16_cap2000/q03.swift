func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var atFieldStart = true
    var i = line.startIndex

    while i < line.endIndex {
        let c = line[i]

        if atFieldStart && c == "\"" {
            i = line.index(after: i)
            var quoted = ""

            while i < line.endIndex {
                let ch = line[i]
                if ch == "\"" {
                    let next = line.index(after: i)
                    if next < line.endIndex && line[next] == "\"" {
                        quoted.append("\"")
                        i = line.index(after: next)
                    } else {
                        i = next
                        break
                    }
                } else {
                    quoted.append(ch)
                    i = line.index(after: i)
                }
            }

            current = quoted

            if i < line.endIndex && line[i] == "," {
                fields.append(current)
                current = ""
                i = line.index(after: i)
                atFieldStart = true
            } else {
                fields.append(current)
                current = ""
                atFieldStart = true
            }
            continue
        }

        if c == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
            atFieldStart = true
            continue
        }

        current.append(c)
        atFieldStart = false
        i = line.index(after: i)
    }

    fields.append(current)
    return fields
}
