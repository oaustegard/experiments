import Foundation

func isBalanced(_ s: String) -> Bool {
    var stack: [Unicode.Scalar] = []
    var skip = false
    for u in s.unicodeScalars {
        if skip { skip = false; continue }
        switch u {
        case "\\": skip = true
        case "(", "[", "{": stack.append(u)
        case ")", "]", "}":
            guard let top = stack.popLast() else { return false }
            let ok = (top == "(" && u == ")") || (top == "[" && u == "]") || (top == "{" && u == "}")
            if !ok { return false }
        default: break
        }
    }
    return stack.isEmpty
}
