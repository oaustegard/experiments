import Foundation

func csvJoinRow(_ fields: [String]) -> String {
    if fields.count == 1 && fields[0].isEmpty { return "\"\"" }
    var parts: [String] = []
    for f in fields {
        let scalars = f.unicodeScalars
        let needs = scalars.contains { $0 == "," || $0 == "\"" || $0 == "\n" || $0 == "\r" }
        if !needs { parts.append(f); continue }
        var out = String.UnicodeScalarView()
        out.append("\"")
        for s in scalars {
            if s == "\"" { out.append("\"") }
            out.append(s)
        }
        out.append("\"")
        parts.append(String(out))
    }
    return parts.joined(separator: ",")
}
