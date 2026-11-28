import XCTest
import Foundation
@testable import csvstat

final class StatsTests: XCTestCase {
    func test_singleNumericColumn() {
        let stats = computeStats(headers: ["A"], rows: [["1"], ["2"], ["3"]])
        XCTAssertEqual(stats.count, 1)
        XCTAssertEqual(stats[0].name, "A")
        XCTAssertEqual(stats[0].count, 3)
        XCTAssertEqual(stats[0].mean, 2, accuracy: 1e-9)
        XCTAssertEqual(stats[0].median, 2, accuracy: 1e-9)
        XCTAssertEqual(stats[0].min, 1, accuracy: 1e-9)
        XCTAssertEqual(stats[0].max, 3, accuracy: 1e-9)
        XCTAssertEqual(stats[0].stdDev, sqrt(2.0 / 3.0), accuracy: 1e-9)
    }

    func test_evenCountMedian() {
        let stats = computeStats(headers: ["A"], rows: [["1"], ["2"], ["3"], ["4"]])
        XCTAssertEqual(stats[0].median, 2.5, accuracy: 1e-9)
        XCTAssertEqual(stats[0].stdDev, sqrt(1.25), accuracy: 1e-9)
    }

    func test_textOnlyColumnDropped() {
        let stats = computeStats(headers: ["A"], rows: [["x"], ["y"]])
        XCTAssertTrue(stats.isEmpty)
    }

    func test_mixedColumnWithOneTextCellDropped() {
        let stats = computeStats(headers: ["A"], rows: [["1"], ["bad"], ["3"]])
        XCTAssertTrue(stats.isEmpty)
    }

    func test_emptyCellsSkipped() {
        let stats = computeStats(headers: ["A"], rows: [["1"], [""], ["3"]])
        XCTAssertEqual(stats[0].count, 2)
        XCTAssertEqual(stats[0].mean, 2, accuracy: 1e-9)
        XCTAssertEqual(stats[0].stdDev, 1, accuracy: 1e-9)
    }

    func test_whitespaceTrimmed() {
        let stats = computeStats(headers: ["A"], rows: [[" 5 "]])
        // Check the count before indexing so a missing column fails as an assertion, not a crash.
        XCTAssertEqual(stats.count, 1)
        guard let s = stats.first else { return }
        XCTAssertEqual(s.count, 1)
        XCTAssertEqual(s.mean, 5, accuracy: 1e-9)
    }

    func test_negativeAndDecimalValues() {
        let stats = computeStats(headers: ["A"], rows: [["-1.5"], ["2.5"]])
        XCTAssertEqual(stats[0].mean, 0.5, accuracy: 1e-9)
        XCTAssertEqual(stats[0].stdDev, 2, accuracy: 1e-9)
    }

    func test_shortRowsIgnoreMissingCells() {
        let stats = computeStats(headers: ["A", "B"], rows: [["1", "2"], ["3"]])
        XCTAssertEqual(stats.count, 2)
        XCTAssertEqual(stats[0].name, "A")
        XCTAssertEqual(stats[0].count, 2)
        XCTAssertEqual(stats[0].mean, 2, accuracy: 1e-9)
        XCTAssertEqual(stats[1].name, "B")
        XCTAssertEqual(stats[1].count, 1)
    }

    func test_statsOrderFollowsHeaderOrder() {
        let stats = computeStats(headers: ["B", "A"], rows: [["1", "2"]])
        XCTAssertEqual(stats.map { $0.name }, ["B", "A"])
    }

    func test_headerWithNoRowsReturnsEmptyArray() {
        let stats = computeStats(headers: ["A", "B"], rows: [])
        XCTAssertTrue(stats.isEmpty)
    }

    func test_allEmptyColumnDropped() {
        let stats = computeStats(headers: ["A"], rows: [[""], [""]])
        XCTAssertTrue(stats.isEmpty)
    }

    func test_constantColumnStdDevZero() {
        let stats = computeStats(headers: ["A"], rows: [["4"], ["4"], ["4"]])
        XCTAssertEqual(stats[0].stdDev, 0, accuracy: 1e-9)
    }

    func test_singleValueColumnMedianEqualsValueAndStdDevZero() {
        let stats = computeStats(headers: ["A"], rows: [["7"]])
        XCTAssertEqual(stats[0].median, 7, accuracy: 1e-9)
        XCTAssertEqual(stats[0].stdDev, 0, accuracy: 1e-9)
    }

    func test_statNameMatchesHeaderName() {
        let stats = computeStats(headers: ["My Column"], rows: [["1"]])
        XCTAssertEqual(stats[0].name, "My Column")
    }
}
