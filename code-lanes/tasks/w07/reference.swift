import Foundation

func isValidISODate(_ s: String) -> Bool {
    let b = Array(s.utf8)
    guard b.count == 10, b[4] == 45, b[7] == 45 else { return false }
    func digit(_ c: UInt8) -> Int? { (c >= 48 && c <= 57) ? Int(c) - 48 : nil }
    var nums: [Int] = []
    for i in [0, 1, 2, 3, 5, 6, 8, 9] {
        guard let d = digit(b[i]) else { return false }
        nums.append(d)
    }
    let year = nums[0] * 1000 + nums[1] * 100 + nums[2] * 10 + nums[3]
    let month = nums[4] * 10 + nums[5]
    let day = nums[6] * 10 + nums[7]
    guard year >= 1, month >= 1, month <= 12, day >= 1 else { return false }
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
    let days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    return day <= days[month - 1]
}
