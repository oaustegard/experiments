func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex

    while true {
        if i == line.endIndex {
            fields.append(current)
            return fields
        }

        if line[i] == "\"" {
            i = line.index(after: i)
            while i != line.endIndex {
                let c = line[i]
                if c == "\"" {
                    let next = line.index(after: i)
                    if next < line.endIndex && line[next] == "\"" {
                        current.append("\"")
                        i = line.index(after: next)
                    } else {
                        i = next
                        break
                    }
                } else {
                    current.append(c)
                    i = line.index(after: i)
                }
            }

            if i == line.endIndex {
                fields.append(current)
                return fields
            }

            if line[i] == "," {
                i = line.index(after: i)
                current = ""
                continue
            }

            while i != line.endIndex && line[i] != "," {
                current.append(line[i])
                i = line.index(after: i)
            }
            if i == line.endIndex {
                fields.append(current)
                return fields
            } else {
                i = line.index(after: i)
                current = ""
                continue
            }
        } else {
            while i != line.endIndex && line[i] != "," {
                current.append(line[i])
                i = line.index(after: i)
            }

            if i == line.endIndex {
                fields.append(current)
                return fields
            } else {
                i = line.index(after: i)
                current = ""
            }
        }
    }
}
