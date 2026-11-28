import Foundation

func splitCSVLine(_ line: String) -> [String] {
    var fields: [String] = []
    var current = ""
    var i = line.startIndex
    let n = line.count

    while i < n {
        let ch = line[i]
        if ch == "\"" && current.isEmpty && !fields.isEmpty == false && (i == line.startIndex || line[line.index(before: i)] == ",") {
            // quoted field start at beginning of field
            var field = ""
            i = line.index(after: i)
            while i < n {
                let c = line[i]
                if c == "\"" {
                    if line.index(after: i) < n && line[line.index(after: i)] == "\"" {
                        field.append("\"")
                        i = line.index(after: line.index(after: i))
                        continue
                    } else {
                        i = line.index(after: i)
                        break
                    }
                } else {
                    field.append(c)
                    i = line.index(after: i)
                }
            }
            fields.append(field)
            if i < n && line[i] == "," {
                i = line.index(after: i)
            }
            current = ""
        } else if ch == "," {
            fields.append(current)
            current = ""
            i = line.index(after: i)
        } else {
            current.append(ch)
            i = line.index(after: i)
        }
    }
    fields.append(current)
    return fields
}
