func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var index = line.startIndex

    while index < line.endIndex {
        let char = line[index]

        if inQuotes {
            if char == "\"" {
                let next = line.index(after: index)
                if next < line.endIndex && line[next] == "\"" {
                    current.append("\"")
                    index = line.index(after: next)
                } else {
                    inQuotes = false
                    index = line.index(after: index)
                }
            } else {
                current.append(char)
                index = line.index(after: index)
            }
        } else {
            if char == "\"" {
                inQuotes = true
                index = line.index(after: index)
            } else if char == "," {
                fields.append(current)
                current = ""
                index = line.index(after: index)
            } else {
                current.append(char)
                index = line.index(after: index)
            }
        }
    }

    fields.append(current)
    return fields
}
