import Foundation

// core: unambiguous RFC 4180 behaviour.
// edge: a quote in the middle of an unquoted field is literal in RFC 4180 (scored).
// amb:  malformed or debatable input; reported, never scored.
let manyFields = Array(repeating: "x", count: 2000)

let core: [(String, [String])] = [
    ("a,b,c", ["a", "b", "c"]),
    ("abc", ["abc"]),
    ("", [""]),
    ("a,,c", ["a", "", "c"]),
    (",", ["", ""]),
    ("a,", ["a", ""]),
    (",a", ["", "a"]),
    (",,", ["", "", ""]),
    ("\"\",x", ["", "x"]),
    ("\"\"", [""]),
    ("\"\",\"\"", ["", ""]),
    (",\"\",", ["", "", ""]),
    (#""a,b",c"#, ["a,b", "c"]),
    (#""a,b","c,d""#, ["a,b", "c,d"]),
    (#""he said ""hi""",x"#, [#"he said "hi""#, "x"]),
    (#""a""",b"#, [#"a""#, "b"]),
    (#""""a""",b"#, [#""a""#, "b"]),
    (#""""""#, [#"""#]),
    (#""a"",b""#, [#"a",b"#]),
    (#"x,"y""#, ["x", "y"]),
    (" a , b ", [" a ", " b "]),
    ("héllo,wörld", ["héllo", "wörld"]),
    (#""😀,😀",😀"#, ["😀,😀", "😀"]),
    ("a\tb,c", ["a\tb", "c"]),
    ("\"line1\nline2\",b", ["line1\nline2", "b"]),
    (manyFields.joined(separator: ","), manyFields),
]
let edge: [(String, [String])] = [
    (#"a"b,c"#, [#"a"b"#, "c"]),
    (#"5" pipe,x"#, [#"5" pipe"#, "x"]),
    (#"x,a"b"c,y"#, ["x", #"a"b"c"#, "y"]),
    (#"ab"",c"#, [#"ab"""#, "c"]),
]
let amb: [String] = [
    #" "a",b"#,
    #"a,"b"#,
    #""a,b"#,
    "a,b\r",
    #""a"b,c"#,
    #"""#,
]

func run(_ cases: [(String, [String])], label: String) -> Int {
    var passed = 0
    for (input, expected) in cases {
        let got = splitCSVLine(input)
        if got == expected {
            passed += 1
        } else {
            let shown = input.count > 40 ? "<long>" : input.debugDescription
            print("  FAIL [\(label)] \(shown)")
        }
    }
    return passed
}

let c = run(core, label: "core")
let e = run(edge, label: "edge")
let a = amb.map { "\(splitCSVLine($0))" }.joined(separator: " | ")
print("core \(c)/\(core.count) edge \(e)/\(edge.count)")
print("amb \(a)")
