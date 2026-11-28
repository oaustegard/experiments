import Foundation

func topWords(_ text: String, _ k: Int) -> [String] {
    if k <= 0 { return [] }
    var counts: [[UInt8]: Int] = [:]
    var cur: [UInt8] = []
    func flush() {
        if !cur.isEmpty { counts[cur, default: 0] += 1; cur = [] }
    }
    for b in text.utf8 {
        if b >= 65 && b <= 90 { cur.append(b + 32) }
        else if (b >= 97 && b <= 122) || (b >= 48 && b <= 57) { cur.append(b) }
        else { flush() }
    }
    flush()
    let sorted = counts.sorted { x, y in
        if x.value != y.value { return x.value > y.value }
        return x.key.lexicographicallyPrecedes(y.key)
    }
    return sorted.prefix(k).map { String(decoding: $0.key, as: UTF8.self) + ":" + String($0.value) }
}
