import Foundation

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("Usage: <program> <csv-file>\n".data(using: .utf8)!)
    exit(1)
}

let path = CommandLine.arguments[1]

let text: String
do {
    text = try String(contentsOfFile: path, encoding: .utf8)
} catch {
    FileHandle.standardError.write("Error: could not read file '\(path)': \(error.localizedDescription)\n".data(using: .utf8)!)
    exit(1)
}

let rows: [[String]]
do {
    rows = try parseCSV(text)
} catch {
    FileHandle.standardError.write("Error: \(error)\n".data(using: .utf8)!)
    exit(2)
}

guard let headers = rows.first else {
    FileHandle.standardError.write("Error: CSV file is empty\n".data(using: .utf8)!)
    exit(1)
}

let dataRows = Array(rows.dropFirst())
let stats = computeStats(headers: headers, rows: dataRows)
print(renderTable(stats))
