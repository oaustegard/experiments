import Foundation

func parseRoman(_ s: String) -> Int? {
    func toRoman(_ n: Int) -> String? {
        guard n >= 1 && n <= 3999 else { return nil }
        let table: [(Int, String)] = [(1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"),
                                      (90, "XC"), (50, "L"), (40, "XL"), (10, "X"), (9, "IX"),
                                      (5, "V"), (4, "IV"), (1, "I")]
        var rest = n
        var out = ""
        for (v, sym) in table {
            while rest >= v { out += sym; rest -= v }
        }
        return out
    }
    let values: [Unicode.Scalar: Int] = ["I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000]
    let scalars = Array(s.unicodeScalars)
    if scalars.isEmpty { return nil }
    var nums: [Int] = []
    for u in scalars {
        guard let v = values[u] else { return nil }
        nums.append(v)
    }
    var total = 0
    for i in 0..<nums.count {
        if i + 1 < nums.count && nums[i] < nums[i + 1] { total -= nums[i] } else { total += nums[i] }
    }
    guard let canon = toRoman(total), canon.unicodeScalars.elementsEqual(scalars) else { return nil }
    return total
}
