import Foundation

func rleDecode(_ s: String) -> String? {
    var out = ""
    var digits = ""
    for ch in s {
        if let v = ch.asciiValue, v >= 48 && v <= 57 {
            digits.append(ch)
        } else {
            guard !digits.isEmpty, digits.first != "0", digits.count <= 6,
                  let n = Int(digits), n <= 100000 else { return nil }
            out += String(repeating: String(ch), count: n)
            digits = ""
        }
    }
    return digits.isEmpty ? out : nil
}
