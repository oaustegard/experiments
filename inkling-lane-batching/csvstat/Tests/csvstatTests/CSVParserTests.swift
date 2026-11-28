import XCTest
@testable import csvstat

final class CSVParserTests: XCTestCase {
    func test_simpleTwoByTwoGrid() throws {
        let rows = try parseCSV("a,b\nc,d")
        XCTAssertEqual(rows, [["a", "b"], ["c", "d"]])
    }

    func test_trailingNewlineDoesNotAddEmptyRow() throws {
        let rows = try parseCSV("a,b\n")
        XCTAssertEqual(rows, [["a", "b"]])
    }

    func test_noTrailingNewlineReturnsLastRow() throws {
        let rows = try parseCSV("a,b\nc,d")
        XCTAssertEqual(rows, [["a", "b"], ["c", "d"]])
    }

    func test_crlfLineEndingsMatchLF() throws {
        let rows = try parseCSV("a,b\r\nc,d")
        XCTAssertEqual(rows, [["a", "b"], ["c", "d"]])
    }

    func test_bareCRLineEnding() throws {
        let rows = try parseCSV("a,b\rc,d")
        XCTAssertEqual(rows, [["a", "b"], ["c", "d"]])
    }

    func test_quotedFieldContainingComma() throws {
        let rows = try parseCSV("\"a,b\",c")
        XCTAssertEqual(rows, [["a,b", "c"]])
    }

    func test_quotedFieldContainingNewline() throws {
        let rows = try parseCSV("\"a\nb\",c")
        XCTAssertEqual(rows, [["a\nb", "c"]])
    }

    func test_doubledQuotesInsideQuotedField() throws {
        let rows = try parseCSV("\"a\"\"b\",c")
        XCTAssertEqual(rows, [["a\"b", "c"]])
    }

    func test_emptyUnquotedFieldBetweenCommas() throws {
        let rows = try parseCSV("a,,b")
        XCTAssertEqual(rows, [["a", "", "b"]])
    }

    func test_emptyQuotedField() throws {
        let rows = try parseCSV("a,\"\",b")
        XCTAssertEqual(rows, [["a", "", "b"]])
    }

    func test_emptyInputReturnsZeroRows() throws {
        let rows = try parseCSV("")
        XCTAssertEqual(rows, [])
    }

    func test_singleFieldWithNoNewline() throws {
        let rows = try parseCSV("hello")
        XCTAssertEqual(rows, [["hello"]])
    }

    func test_emptyLineInMiddleProducesRowWithOneEmptyField() throws {
        let rows = try parseCSV("a\n\nb")
        XCTAssertEqual(rows, [["a"], [""], ["b"]])
    }

    func test_lineWithTrailingCommaGivesTrailingEmptyField() throws {
        let rows = try parseCSV("a,b,")
        XCTAssertEqual(rows, [["a", "b", ""]])
    }

    func test_unterminatedQuoteThrows() {
        XCTAssertThrowsError(try parseCSV("\"abc")) { error in
            guard case CSVError.unterminatedQuote = error else {
                XCTFail("Expected CSVError.unterminatedQuote, got \(error)")
                return
            }
        }
    }

    func test_quoteAtEndOfInputClosesCorrectly() throws {
        let rows = try parseCSV("\"abc\"")
        XCTAssertEqual(rows, [["abc"]])
    }

    func test_unicodeContentPassesThroughUnchanged() throws {
        let rows = try parseCSV("café,😀")
        XCTAssertEqual(rows, [["café", "😀"]])
    }

    func test_whitespaceInsideFieldsIsPreserved() throws {
        let rows = try parseCSV("  a  , b ")
        XCTAssertEqual(rows, [["  a  ", " b "]])
    }
}
