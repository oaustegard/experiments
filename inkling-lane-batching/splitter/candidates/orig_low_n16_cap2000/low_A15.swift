func splitCSVLine(_ line: String) -> [String] {
    let arr = Array(line)
    var fields: [String] = []
    var current = ""
    var inQuotes = false
    var i = 0
    while i < arr.count {
        let c = arr[i]
        if inQuotes {
            if c == "\"" {
                if i + 1 < arr.count && arr[i + 1] == "\"" {
                    current.append("\"")
                    i += 2
                } else {
                    inQuotes = false
                    i += 1
                }
            } else {
                current.append(c)
                i += 1
            }
        } else {
            if c == "\"" {
                inQuotes = true
                i += 1
            } else if c == "," {
                fields.append(current)
                current = ""
                i += 1
            } else {
                current.append(c)
                i += 1
            }
        }
    }
    fields.append(current)
    return fields
}
