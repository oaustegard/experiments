func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex

    while i < line.endIndex {
        if current.isEmpty && line[i] == "\"" {
            i = line.index(after: i)
            while i < line.endIndex {
                if line[i] == "\"" {
                    let next = line.index(after: i)
                    if next < line.endIndex && line[next] == "\"" {
                        current.append("\"")
                        i = line.index(after: next)
                    } else {
                        i = next
                        break
                    }
                } else {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }

            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
            }
            fields.append(current)
            current = ""
            continue
        }

        if line[i] == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(line[i])
            i = line.index(after: i)
        }
    }

    fields.append(current)
    return fields
}
