import Foundation

struct LRUCache {
    private let capacity: Int
    private var values: [String: Int] = [:]
    private var order: [String] = []   // least recently used first

    init(capacity: Int) { self.capacity = capacity }

    var count: Int { values.count }
    var keys: [String] { Array(order.reversed()) }

    private mutating func touch(_ key: String) {
        if let i = order.firstIndex(of: key) { order.remove(at: i) }
        order.append(key)
    }

    mutating func get(_ key: String) -> Int? {
        guard let v = values[key] else { return nil }
        touch(key)
        return v
    }

    mutating func put(_ key: String, _ value: Int) {
        guard capacity > 0 else { return }
        if values[key] == nil && values.count >= capacity {
            let victim = order.removeFirst()
            values[victim] = nil
        }
        values[key] = value
        touch(key)
    }
}
