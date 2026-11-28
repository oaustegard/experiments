func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = line.startIndex

    while i < line.endIndex {
        let c = line[i]

        if inQuotes {
            if c == "\"" {
                let next = line.index(after: i)
                if next < line.endIndex && line[next] == "\"" {
                    current.append("\"")
                    i = line.index(after: next)
                } else {
                    inQuotes = false
                    i = line.index(after: i)
                }
            } else {
                current.append(c)
                i = line.index(after: i)
            }
        } else if c == "\"" && current.isEmpty {
            inQuotes = true
            i = line.index(after: i)
        } else if c == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(c)
            i = line.index(after: i)
        }
    }

    fields.append(current)
    return fields
}
