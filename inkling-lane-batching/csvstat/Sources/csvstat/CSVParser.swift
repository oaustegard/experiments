import Foundation

enum CSVError: Error {
    case unterminatedQuote
}

func parseCSV(_ text: String) throws -> [[String]] {
    var rows: [[String]] = []
    var field = ""
    var row: [String] = []
    var inQuotes = false
    var fieldStarted = false
    var i = text.startIndex
    let end = text.endIndex

    func endField() {
        row.append(field)
        field = ""
        fieldStarted = false
    }

    func endRow() {
        endField()
        rows.append(row)
        row = []
    }

    while i < end {
        let c = text[i]
        if inQuotes {
            if c == "\"" {
                if text.index(after: i) < end && text[text.index(after: i)] == "\"" {
                    field.append("\"")
                    i = text.index(after: text.index(after: i))
                } else {
                    inQuotes = false
                    i = text.index(after: i)
                }
            } else {
                field.append(c)
                i = text.index(after: i)
            }
        } else {
            if c == "\"" {
                inQuotes = true
                fieldStarted = true
                i = text.index(after: i)
            } else if c == "," {
                endField()
                i = text.index(after: i)
            } else if c == "\r\n" || c == "\r" || c == "\n" {
                // Swift treats "\r\n" as a single Character, so match it explicitly.
                i = text.index(after: i)
                endRow()
            } else if c == "\n" {
                i = text.index(after: i)
                endRow()
            } else {
                field.append(c)
                fieldStarted = true
                i = text.index(after: i)
            }
        }
    }

    if inQuotes {
        throw CSVError.unterminatedQuote
    }

    // If the input ended with a newline, endRow already consumed the final row.
    // Otherwise, flush any pending field/row.
    if fieldStarted || !row.isEmpty {
        endRow()
    }

    // A trailing newline: after endRow, row is empty and field is empty, so nothing flushed.
    // But if the input was empty, we should return zero rows.
    if rows.isEmpty && !fieldStarted && field.isEmpty && text.isEmpty {
        return []
    }

    return rows
}
