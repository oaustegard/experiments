func splitCSVLine(_ line: String) -> [String] {
    let a = Array(line)
    let n = a.count
    var fields: [String] = []
    var current = ""
    var i = 0

    while i < n {
        if a[i] == "\"" {
            i += 1
            while i < n {
                if a[i] == "\"" {
                    if i + 1 < n && a[i + 1] == "\"" {
                        current.append("\"")
                        i += 2
                    } else {
                        i += 1
                        break
                    }
                } else {
                    current.append(a[i])
                    i += 1
                }
            }
            if i < n && a[i] != "," {
                while i < n && a[i] != "," {
                    current.append(a[i])
                    i += 1
                }
            }
        } else {
            while i < n && a[i] != "," {
                current.append(a[i])
                i += 1
            }
        }

        if i < n && a[i] == "," {
            i += 1
            fields.append(current)
            current = ""
            if i >= n {
                fields.append(current)
            }
        } else {
            fields.append(current)
            break
        }
    }

    if fields.isEmpty {
        return [current]
    }
    return fields
}
