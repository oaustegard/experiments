// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "csvstat",
    targets: [
        .executableTarget(name: "csvstat", path: "Sources/csvstat"),
        .testTarget(name: "csvstatTests", dependencies: ["csvstat"], path: "Tests/csvstatTests")
    ]
)
