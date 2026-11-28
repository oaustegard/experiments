# csvstat

A small command-line tool that prints summary statistics for the numeric columns of a CSV file.

## Requirements

- macOS with Xcode installed (Swift 5.9 or later; built and tested with Swift 6.4.2)
- No third-party packages

## Build

From this folder:

```bash
swift build -c release
```

The binary is written to `.build/release/csvstat`.

## Run

```bash
swift run csvstat path/to/file.csv
```

or run the built binary directly:

```bash
.build/release/csvstat path/to/file.csv
```

Example input (`test.csv`):

```
name,score,weight,note
alice,10,1.5,"hi, there"
bob,20,,"said ""ok"""
carol,30,2.5,plain
```

Output:

```
Column  Count    Mean  Median     Min     Max  StdDev
------  -----  ------  ------  ------  ------  ------
score       3  20.000  20.000  10.000  30.000   8.165
weight      2   2.000   2.000   1.500   2.500   0.500
```

## Behaviour

- The first row is the header.
- A column is reported only if every non-empty cell in it parses as a number. A column with any text cell is left out.
- Empty cells are skipped, so `weight` above has a count of 2.
- Surrounding whitespace is trimmed before parsing numbers.
- `StdDev` is the population standard deviation (divides by n).
- For an even count, `Median` is the mean of the two middle values.
- Quoted fields may contain commas, newlines and doubled quotes (`""` is a literal quote).
- CRLF, LF and bare CR line endings are all accepted.
- If the file has a header but no numeric columns, the tool prints `No numeric columns found`.

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | Missing argument, file could not be read, or the file is empty |
| 2 | CSV parse error (currently: a quoted field that never closes) |

## Tests

```bash
swift test
```

The suite has 41 XCTest tests across three files:

- `Tests/csvstatTests/CSVParserTests.swift` (18 tests)
- `Tests/csvstatTests/StatsTests.swift` (14 tests)
- `Tests/csvstatTests/FormatterTests.swift` (9 tests)

Last run: 41 tests, 0 failures.

## Layout

```
Package.swift
Sources/csvstat/
  CSVParser.swift   parseCSV(_:) and CSVError
  Stats.swift       ColumnStats and computeStats(headers:rows:)
  Formatter.swift   renderTable(_:)
  main.swift        command-line entry point
Tests/csvstatTests/
  CSVParserTests.swift
  StatsTests.swift
  FormatterTests.swift
```

## Known limits

- Reads the whole file into memory.
- Only the first CSV row is treated as a header; there is no option for a different delimiter.
- Only standard text input encoding (UTF-8) is supported.
