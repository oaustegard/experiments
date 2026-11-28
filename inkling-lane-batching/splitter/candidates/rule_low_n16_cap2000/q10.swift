func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex

    while i < line.endIndex {
        current = ""
        if line[i] == "\"" {
            i = line.index(after: i)
            while i < line.endIndex {
                if line[i] == "\"" {
                    if line.index(after: i) < line.endIndex && line[line.index(after: i)] == "\"" {
                        current.append("\"")
                        i = line.index(line.index(after: i), offsetBy: 1)
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }
            if i < line.endIndex && line[i] != "," {
                while i < line.endIndex && line[i] != "," {
                    current.append(line[i])
                    i = line.index(after: i)
                }
            }
        } else {
            while i < line.endIndex && line[i] != "," {
                current.append(line[i])
                i = line.index(after: i)
            }
        }

        if i < line.endIndex && line[i] == "," {
            fields.append(current)
            i = line.index(after: i)
        } else {
            fields.append(current)
            break
        }
    }

    return fields
}
