func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var field = ""
    var inQuotes = false
    var i = line.startIndex

    while i < line.endIndex {
        let c = line[i]
        if inQuotes {
            if c == "\"" {
                let next = line.index(after: i)
                if next < line.endIndex && line[next] == "\"" {
                    field.append("\"")
                    i = line.index(after: next)
                } else {
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                field.append(c)
                i = line.index(after: i)
            }
        } else if c == "\"" && field.isEmpty {
            inQuotes = true
            i = line.index(after: i)
        } else if c == "," {
            fields.append(field)
            field = ""
            i = line.index(after: i)
        } else {
            field.append(c)
            i = line.index(after: i)
        }
    }

    fields.append(field)
    return fields
}
