# Crossfiltering any table on the GPU

## Answer

[The page](https://experiments.austegard.com/webgpu-crossfilter/web/) opens a CSV, Parquet, JSON, Arrow or Excel file in the browser and draws a bar chart for each column. Drag across one chart to filter the rows, and all the others recount. The question is whether a graphics card, used through WebGPU, can recount millions of rows fast enough to follow the drag.

On a server with a Tesla T4 it can. Recounting 13 charts over 13,069,067 taxi trips takes 2.7 ms, against 289 ms for the same method in JavaScript on two threads and 1,850 ms for DuckDB, a database that runs in the browser, on one thread. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.js2]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.duckdb]] --> All three gave the same counts.

- Drawing the charts afterwards takes longer than counting, about 10 ms on another machine.
- Up to 100,000 rows JavaScript is as fast or faster.
- Just after a pause a step takes 28 ms at 13 million rows, because an idle T4 lowers its clock. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_first]] -->
- Opening the file is the slow part, taking 53 seconds for the 13 million rows after the download.

No laptop or phone has been measured. That server's processor is slow, so the gap may be smaller on a laptop. The page's "Run the comparison" button measures the visitor's own device.

## Findings

1. From 300,000 rows up, the GPU is faster than JavaScript and DuckDB, and the gap grows with the table (`results/t4-summary.json`). Times are in milliseconds for one step: move the filter on one column, recount all 13 charts, and have the counts back in JavaScript. Finding 2 explains "without the waiting" and finding 5 "just after a pause".

| rows | GPU | GPU, just after a pause | GPU, without the waiting | JavaScript, 1 thread | JavaScript, 2 threads | DuckDB |
|---:|---:|---:|---:|---:|---:|---:|
| 10,000 | 2.6 | 2.8 | 0.44 | 0.40 | 0.40 | 10.0 |
| 100,000 | 2.6 | 3.8 | 0.24 | 2.5 | 2.5 | 33 |
| 300,000 | 2.6 | 5.5 | 0.26 | 5.5 | 4.5 | 37 |
| 987,805 | 2.6 | 6.4 | 0.34 | 18.2 | 14.8 | 155 |
| 2,964,624 | 2.6 | 11.4 | 0.57 | 62 | 53 | 583 |
| 13,069,067 | 2.7 | 28 | 2.3 | 445 | 289 | 1,850 |

The JavaScript and DuckDB times differ between runs by a factor of up to 2.2, and only at 13 million rows were two threads faster than one in every run. The server has two processors, and the browser uses them too.

2. Up to 3 million rows, most of a GPU step is waiting. Single steps come in at about 2.6, 3.7 or 4.8 ms with little in between, which suggests that Chrome looks for finished GPU work about once a millisecond. Why the shortest is 2.6 ms is not known. When 32 steps are started together, each takes 0.57 ms at 3 million rows and 2.3 ms at 13 million. <!-- @evidence[[results/t4-summary.json#sizes.3m.gpu_alone]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_alone]] --> Below a million rows that figure is mostly fixed cost and varies from batch to batch.
3. A step also has to be drawn, and that takes longer than the counting. Redrawing the 13 charts took 9.6 ms of the browser's time in Chromium on a 4-core server with no graphics card (`run/draw.mjs`). <!-- @evidence[[results/draw.json#drawMs]] --> With the 2.7 ms of counting that still fits in the 16.7 ms between frames at 60 frames a second. Both together have not been timed on one machine.
4. The GPU's time varies less with the filter than JavaScript's does. The benchmark sets one filter. A row that passes it counts in all 13 charts and a row that fails it counts only in the filtered chart, so a step has more to do when the filter keeps more rows. At 13 million rows the median JavaScript step on two threads took 289 ms and the slowest twentieth more than 537 ms. <!-- @evidence[[results/t4-summary.json#sizes.13m.js2]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.js2_p95]] --> For the GPU those figures are 2.7 and 3.8 ms, partly because the waiting hides small differences. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_p95]] -->
5. The T4 lowers its clock when idle. At 13 million rows, steps reach their usual 2.7 ms only after 242 ms of work. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_until_ms]] --> The benchmark runs its steps back to back, so a drag by hand, with its pauses, may fall between the "GPU" and "GPU, just after a pause" columns.
6. Opening a Parquet file takes far longer than any step. DuckDB first reads the file into a table ("convert"). It then hands over one column at a time as Arrow arrays, which the page copies to the GPU ("send"). On the 4-core server without a graphics card, handing over the 987,805 rows took 1.0 s with nothing receiving them. How the time divides on the T4 server has not been measured.

| rows | convert, s | send, s | sent, MB | held on the GPU, MB |
|---:|---:|---:|---:|---:|
| 987,805 | 1.5 | 3.5 | 69 | 51 |
| 2,964,624 | 4.0 | 7.2 | 208 | 154 |
| 13,069,067 | 20.1 | 33.3 | 915 | 680 |

The GPU holds 4 bytes a row for the values of each of the 8 number and time columns, 16 for the bars of up to 16 charts, and 4 for the filters. The 5 text columns need only their bars, because a filter on text picks bars.

7. The counts are exact for the filter as the page applies it, with its ends rounded as described under Method. On the T4, all three versions agreed on the 1,010,530 counts of the benchmark runs. <!-- @evidence[[results/t4-summary.json#compared]] --> They also agreed on 145,132 counts over 9 small files made to be awkward, with every column type the page charts, missing values, NaN, infinities, 64-bit integers and dates before 1970. <!-- @evidence[[results/check.json#compared]] --> <!-- @evidence[[results/check.json#files]] --> That second check ran the shaders on SwiftShader, which runs WebGPU on the processor.
8. DuckDB could be faster than shown. Its multi-threaded version needs HTTP headers that this site does not send, so it runs on one thread, and it counts each chart in a separate query. One thing helps it: its table has the bar of every value worked out beforehand, as the other two versions have.

## Method

**Use.** Open the page and drop in a file, give the address of one, or pick a taxi sample. Drag across a chart to filter, type a range under it, or click the values of a text column. An address works only if its server allows other sites to read the file. `?url=` and `?sample=taxi-3m` in the page's address do the same. The page also lists the first 25 rows that match the filters. Without WebGPU, or with `?engine=js`, it counts in JavaScript. A file's rows never leave the device. Up to 16 columns are charted at a time. Lists, nested records and text that differs in nearly every row are not charted, and the page says why. DuckDB has about 3.1 GB of memory in the browser, which sets the limit on file size; the 13-million-row file, 143 MB of Parquet, fits. The page has been tested in Chromium only.

**The data path.**

1. *Read.* DuckDB-Wasm 1.33.1 reads the file into a table and measures each column: smallest and largest value, missing values, and the most frequent texts.
2. *Arrow.* The page asks DuckDB for one column at a time. It arrives as Arrow batches: an array of values and a bit per row for "has a value". The page copies both to the GPU without looking at the values. Text goes as numbered entries of a dictionary, the most frequent first. The 61 most frequent texts of a column get a bar each and the rest share one.
3. *Codes.* WGSL, the language of WebGPU shaders, has no 64-bit numbers. A shader therefore turns each value into a 32-bit code that sorts the same way. Integers and times are counted from the column's smallest value; decimals keep 24 significant bits, about 7 digits, rounded down.
4. *Bars.* A second shader finds each code's bar by binary search, and stores four columns' bars in one 32-bit word.
5. *Filter.* Each row has a 32-bit word with one bit per chart, set when the row fails that chart's filter. Moving a filter rewrites one bit per row.
6. *Count.* The last shader goes over the rows once. A row with no bit set counts in every chart. A row with exactly one bit set counts only in that chart, because a chart ignores its own filter. Any other row counts nowhere. The totals, 64 numbers a chart, are all that comes back.

A code loses the low bits of a decimal or a very wide integer. The page therefore rounds the ends of a filter and the edges of the bars to values that have a code of their own, and uses those same rounded values in the SQL.

The shaders are in `columnar.js` of [webgpu-kit](https://github.com/oaustegard/webgpu-kit), release v0.13.0, copied into `web/webgpu-kit/`. `web/data.js` is steps 1 and 2, `web/spec.js` chooses the bars, `web/cpu.js` is steps 3 to 6 in JavaScript, and `web/race.js` is the comparison.

**Data.** Yellow-taxi trips from the [NYC Taxi and Limousine Commission](https://www.nyc.gov/site/tlc/about/tlc-trip-record-data.page), January to April 2024, with zone names joined in by `run/make_samples.py`. The 13,069,067 rows are all four months, the 2,964,624 rows are January, and the 987,805 rows are a third of January, picked by a hash. The page offers these three as samples. The smaller sizes in the table are the first rows of the smallest sample. The 13 charts are pick-up time, hour, weekday, minutes, miles, fare, tip, total, passengers, payment type, pick-up borough, pick-up zone and drop-off zone; weekday, payment type and the last three are text. Odd values, such as negative fares, are left in.

**Timing.** The server is a Colab virtual machine with a Tesla T4 and 2 virtual CPUs, and the browser is headless Chrome 161. A filter a quarter of a chart wide moves across the chart in 24 steps. Each engine first repeats the sweep untimed for 1.5 seconds, so that the GPU is at full clock and the JavaScript is compiled. An engine that spends 10 seconds stops early, with its steps spread over the sweep; DuckDB at 13 million rows got through 5 of the 24. The tables have the median step of each run, and the median of 3 runs. "Without the waiting" is the time for 32 steps started together, divided by 32. "Just after a pause" is the median of the first three warm-up steps, which follow seconds of work that leaves the GPU idle. `run/colab/run.sh` repeats a run and `run/summary.py` makes the table.

**Checks.** `run/make_odd.py` writes the awkward files and `run/check.mjs` compares the engines on them under random filters. To show that this comparison can fail, `run/check_red.py` plants five bugs in the page's code, one at a time, and all five are caught (`results/check-red.txt`). The shaders have tests of their own in webgpu-kit. `run/ui.mjs` operates the page in a browser: dragging, typing, adding columns, broken files, and no WebGPU (`results/ui.txt`).

**Earlier work.** [Crossfilter](https://square.github.io/crossfilter/) (2012) brought linked charts of this kind to the browser. [Falcon](https://github.com/vega/falcon) and [Mosaic](https://idl.uw.edu/mosaic/) take another route: when the pointer enters a chart they compute a small table of counts for every position of the filter, and dragging then takes the same time for any number of rows. That should beat this method for dragging one chart on a large table, but the counts have to be redone when the active chart changes. [luma.gl](https://luma.gl/docs/packages/graph/gpu-crossfilter) has a WebGPU crossfilter for developers, with a demo on a million rows. A crossfilter in Rust is in [`wasm-viewmodel-preact/`](../wasm-viewmodel-preact/RESULTS.md) in this repository.

## Log

### Round 1 (2026-12-29): the page

Oskar, who runs this repository, asked how row-by-row processing could become parallel and run in WGSL. The plan was a page that turns any file into Arrow first, does as much as possible on the GPU, and draws the charts straight from GPU memory.

Two parts differ from that plan. The charts are drawn as SVG from counts read back from the GPU, because the labels need the numbers in any case and they are only 4 KB a step. An Arrow file also goes through DuckDB, because the list of matching rows and the comparison both need the table there.

### Round 2 (2026-12-29): the timings

The first T4 benchmark gave a median step of 10.2 ms for 3 million rows and 3.5 ms for 13 million. The counts were right. Recording every step showed the time at 3 million rows dropping from 9.3 to 2.7 ms partway through, as the GPU's clock went up. The benchmark now warms up first, keeps every timing and logs the clock.

After that, 13 million rows still measured only 0.05 ms slower than 3 million, which is less time than the card needs to read the extra rows. Steps started 32 at a time gave the GPU's own time.

At 13 million rows DuckDB ran out of its 3.1 GB of memory, because the comparison's table held a second copy of every column. That table now has the values only for the columns being filtered.
