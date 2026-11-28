func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var i = line.startIndex

    while true {
        if i < line.endIndex && line[i] == "\"" {
            i = line.index(after: i)
            var field = ""
            while i < line.endIndex {
                if line[i] == "\"" {
                    if let next = line.index(after: i, limitedBy: line.endIndex), line[next] == "\"" {
                        field.append("\"")
                        i = line.index(after: next)
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    field.append(line[i])
                    i = line.index(after: i)
                }
            }
            fields.append(field)
            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
            } else {
                break
            }
        } else {
            var field = ""
            while i < line.endIndex && line[i] != "," {
                field.append(line[i])
                i = line.index(after: i)
            }
            fields.append(field)
            if i < line.endIndex && line[i] == "," {
                i = line.index(after: i)
            } else {
                break
            }
        }
    }

    return fields
}
