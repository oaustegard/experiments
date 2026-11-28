func splitCSVLine(_ line: String) -> [String] {
    let chars = Array(line)
    var fields: [String] = []
    var field = ""
    var i = 0
    var inQuotes = false
    var atFieldStart = true

    while i < chars.count {
        let c = chars[i]
        if inQuotes {
            if c == "\"" {
                if i + 1 < chars.count && chars[i + 1] == "\"" {
                    field.append("\"")
                    i += 2
                } else {
                    inQuotes = false
                    i += 1
                }
            } else {
                field.append(c)
                i += 1
            }
        } else {
            if c == "," {
                fields.append(field)
                field = ""
                atFieldStart = true
                i += 1
            } else if c == "\"" && atFieldStart && field.isEmpty {
                inQuotes = true
                atFieldStart = false
                i += 1
            } else {
                field.append(c)
                atFieldStart = false
                i += 1
            }
        }
    }

    fields.append(field)
    return fields
}
