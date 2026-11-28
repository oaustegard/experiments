import XCTest
import Foundation
@testable import csvstat

final class FormatterTests: XCTestCase {
    private func makeStats(name: String, count: Int = 3, mean: Double = 2.5, median: Double = 2.5, min: Double = 1.0, max: Double = 4.0, stdDev: Double = 1.5) -> ColumnStats {
        ColumnStats(name: name, count: count, mean: mean, median: median, min: min, max: max, stdDev: stdDev)
    }

    func test_emptyInputReturnsExactMessage() {
        XCTAssertEqual(renderTable([]), "No numeric columns found")
    }

    func test_headerRowContainsColumnsInOrder() {
        let header = renderTable([makeStats(name: "a")]).components(separatedBy: "\n")[0]
        XCTAssertTrue(header.hasPrefix("Column"))
        var last = header.range(of: "Column")!.upperBound
        for token in ["Count", "Mean", "Median", "Min", "Max", "StdDev"] {
            let range = header.range(of: token, range: last..<header.endIndex)
            XCTAssertNotNil(range, "missing \(token)")
            last = range!.upperBound
        }
    }

    func test_secondLineOnlyDashesAndSpaces() {
        let lines = renderTable([makeStats(name: "a")]).components(separatedBy: "\n")
        let separator = lines[1]
        XCTAssertTrue(separator.contains("-"))
        XCTAssertTrue(separator.allSatisfy { $0 == "-" || $0 == " " })
    }

    func test_numbersPrintWithThreeDecimals() {
        // Mean and median differ so a change to either one's format is detectable.
        let line = renderTable([makeStats(name: "a", mean: 2.5, median: 1.75, min: 1.0, max: 4.0, stdDev: 1.5)]).components(separatedBy: "\n")[2]
        XCTAssertTrue(line.contains("2.500"), "mean should print with 3 decimals")
        XCTAssertTrue(line.contains("1.750"), "median should print with 3 decimals")
        XCTAssertTrue(line.contains("1.000"))
        XCTAssertTrue(line.contains("4.000"))
        XCTAssertTrue(line.contains("1.500"))
    }

    func test_negativeNumberPrintsWithLeadingMinus() {
        let line = renderTable([makeStats(name: "a", min: -1.25, max: -0.5)]).components(separatedBy: "\n")[2]
        XCTAssertTrue(line.contains("-1.250"))
        XCTAssertTrue(line.contains("-0.500"))
    }

    func test_eachDataRowBeginsWithColumnName() {
        let stats = [makeStats(name: "alpha"), makeStats(name: "beta")]
        let lines = renderTable(stats).components(separatedBy: "\n")
        XCTAssertTrue(lines[2].hasPrefix("alpha"))
        XCTAssertTrue(lines[3].hasPrefix("beta"))
    }

    func test_lineCountEqualsTwoPlusNumberOfStats() {
        let stats = [makeStats(name: "a"), makeStats(name: "b"), makeStats(name: "c")]
        XCTAssertEqual(renderTable(stats).components(separatedBy: "\n").count, 5)
    }

    func test_outputHasNoTrailingNewline() {
        XCTAssertFalse(renderTable([makeStats(name: "a")]).hasSuffix("\n"))
    }

    // Counts are right-aligned, so each count's last digit lines up with the
    // last character of the "Count" header (its upperBound), not its first.
    func test_countColumnRightAlignedUnderHeader() {
        let stats = [makeStats(name: "short", count: 1), makeStats(name: "verylongcolumnname", count: 2)]
        let lines = renderTable(stats).components(separatedBy: "\n")
        let header = lines[0]
        let headerCountEnd = header.distance(from: header.startIndex, to: header.range(of: "Count")!.upperBound)
        for line in lines.dropFirst(2) {
            let digitIndex = line.firstIndex(where: { $0.isNumber })
            XCTAssertNotNil(digitIndex)
            let digitEnd = line.distance(from: line.startIndex, to: digitIndex!) + 1
            XCTAssertEqual(digitEnd, headerCountEnd)
        }
    }
}
