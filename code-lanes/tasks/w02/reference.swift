import Foundation

func compareSemver(_ a: String, _ b: String) -> Int? {
    func isDigit(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }
    func isNumeric(_ s: [UInt8]) -> Bool { !s.isEmpty && s.allSatisfy(isDigit) }
    func validNumber(_ s: [UInt8]) -> Bool {
        isNumeric(s) && (s.count == 1 || s[0] != 48)
    }
    func split(_ s: [UInt8], _ sep: UInt8) -> [[UInt8]] {
        var res: [[UInt8]] = [[]]
        for c in s {
            if c == sep { res.append([]) } else { res[res.count - 1].append(c) }
        }
        return res
    }
    func cmpNum(_ x: [UInt8], _ y: [UInt8]) -> Int {
        if x.count != y.count { return x.count < y.count ? -1 : 1 }
        for i in 0..<x.count where x[i] != y[i] { return x[i] < y[i] ? -1 : 1 }
        return 0
    }
    func parse(_ s: String) -> (core: [[UInt8]], pre: [[UInt8]]?)? {
        let bytes = Array(s.utf8)
        var corePart = bytes
        var pre: [[UInt8]]? = nil
        if let dash = bytes.firstIndex(of: 45) {
            corePart = Array(bytes[..<dash])
            let p = split(Array(bytes[(dash + 1)...]), 46)
            for id in p {
                if id.isEmpty { return nil }
                for c in id {
                    let ok = isDigit(c) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c == 45
                    if !ok { return nil }
                }
                if isNumeric(id) && !validNumber(id) { return nil }
            }
            pre = p
        }
        let core = split(corePart, 46)
        guard core.count == 3, core.allSatisfy(validNumber) else { return nil }
        return (core, pre)
    }
    guard let pa = parse(a), let pb = parse(b) else { return nil }
    for i in 0..<3 {
        let c = cmpNum(pa.core[i], pb.core[i])
        if c != 0 { return c }
    }
    switch (pa.pre, pb.pre) {
    case (nil, nil): return 0
    case (nil, _): return 1
    case (_, nil): return -1
    case let (x?, y?):
        for i in 0..<min(x.count, y.count) {
            let nx = isNumeric(x[i]), ny = isNumeric(y[i])
            if nx && ny {
                let c = cmpNum(x[i], y[i]); if c != 0 { return c }
            } else if nx { return -1 }
            else if ny { return 1 }
            else if x[i] != y[i] { return x[i].lexicographicallyPrecedes(y[i]) ? -1 : 1 }
        }
        if x.count == y.count { return 0 }
        return x.count < y.count ? -1 : 1
    }
}
