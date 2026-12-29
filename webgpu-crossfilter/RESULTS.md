# Crossfiltering any table on the GPU

## Answer

[The page](https://experiments.austegard.com/webgpu-crossfilter/web/) opens a CSV, Parquet, JSON, Arrow or Excel file in the browser and draws a bar chart for each column. Drag across one chart to filter the rows, and the others recount (crossfiltering). Can a graphics card, through WebGPU, recount millions of rows fast enough to follow?

On a server with a Tesla T4 the counting is fast enough. Recounting 13 charts over 13,069,067 taxi trips takes 2.7 ms, against 289 ms for the same method in two JavaScript threads and 1,850 ms for DuckDB, the database that opens the files, on one thread. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.js2]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.duckdb]] --> All three gave the same counts.

- Drawing took about 10 ms on another server. At 60 frames a second both must fit in 16.7 ms.
- Up to 100,000 rows JavaScript is no slower.
- After a pause, recounting 13 million rows takes 28 ms, because an idle T4 lowers its clock. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_first]] -->
- Opening that file takes 53 seconds.

Recounting 9 charts over 72 million rows of gene data takes 10.7 ms. <!-- @evidence[[results/genome-summary.json#sizes.alphamissense-all.gpu]] -->

No laptop or phone has been measured. The server's processor is slow; a laptop may show a smaller gap. A button on the page times your device.

## Findings

1. From 300,000 rows up, the GPU is faster than JavaScript and DuckDB, and the gap grows with the table (`results/t4-summary.json`). Times are in milliseconds for one step: move the filter on one column, recount all 13 charts, and have the counts back in JavaScript. "Just after a pause" is when the GPU has been idle and has lowered its clock (finding 5). "Without the waiting" leaves out the time the browser takes to notice that the GPU has finished (finding 2).

| rows | GPU | GPU, just after a pause | GPU, without the waiting | JavaScript, 1 thread | JavaScript, 2 threads | DuckDB |
|---:|---:|---:|---:|---:|---:|---:|
| 10,000 | 2.6 | 2.8 | 0.44 | 0.40 | 0.40 | 10.0 |
| 100,000 | 2.6 | 3.8 | 0.24 | 2.5 | 2.5 | 33 |
| 300,000 | 2.6 | 5.5 | 0.26 | 5.5 | 4.5 | 37 |
| 987,805 | 2.6 | 6.4 | 0.34 | 18.2 | 14.8 | 155 |
| 2,964,624 | 2.6 | 11.4 | 0.57 | 62 | 53 | 583 |
| 13,069,067 | 2.7 | 28 | 2.3 | 445 | 289 | 1,850 |

The JavaScript and DuckDB times differ between runs by a factor of up to 2.2, and only at 13 million rows were two threads faster than one in every run. A second thread probably helps little because the server has only two processors and the browser needs them too.

2. Up to 3 million rows, most of a GPU step is waiting. Single steps come in at about 2.6, 3.7 or 4.8 ms with little in between, which suggests that Chrome looks for finished GPU work about once a millisecond. Why the shortest is 2.6 ms is not known. When 32 steps are started together, each takes 0.57 ms at 3 million rows and 2.3 ms at 13 million. <!-- @evidence[[results/t4-summary.json#sizes.3m.gpu_alone]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_alone]] --> Below a million rows that figure is mostly fixed cost and varies from batch to batch. A step on the page always includes the waiting.
3. A step also has to be drawn, and that takes longer than the counting. Redrawing the 13 charts took 9.6 ms of the browser's time in Chromium on a 4-core server with no graphics card (`run/draw.mjs`). <!-- @evidence[[results/draw.json#drawMs]] --> With the 2.7 ms of counting that fits in the 16.7 ms between frames at 60 frames a second, except just after a pause, when counting alone takes 28 ms at 13 million rows. Both together have not been timed on one machine.
4. The GPU's time varies less with the filter than JavaScript's does. A step has more to count when the filter keeps more rows. At 13 million rows the median JavaScript step on two threads took 289 ms and the slowest twentieth more than 537 ms. <!-- @evidence[[results/t4-summary.json#sizes.13m.js2]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.js2_p95]] --> For the GPU those figures are 2.7 and 3.8 ms, partly because the waiting hides small differences. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_p95]] -->
5. The T4 lowers its clock when idle. At 13 million rows, steps reach their usual 2.7 ms only after 242 ms of work. <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu]] --> <!-- @evidence[[results/t4-summary.json#sizes.13m.gpu_until_ms]] --> The benchmark runs its steps back to back, so a drag by hand, with its pauses, may fall between the "GPU" and "GPU, just after a pause" columns.
6. Opening a Parquet file takes far longer than any step. DuckDB first reads the file into a table ("convert"). It then hands over one column at a time as arrays in the Apache Arrow layout, which the page copies to the GPU ("send").

| rows | convert, s | send, s | sent, MB | held on the GPU, MB |
|---:|---:|---:|---:|---:|
| 987,805 | 1.5 | 3.5 | 69 | 59 |
| 2,964,624 | 4.0 | 7.2 | 208 | 178 |
| 13,069,067 | 20.1 | 33.3 | 915 | 784 |

Convert and send together are the time to open the file. The last column is calculated, at 60 bytes a row for this table.

7. The counts are exact for the filter as the page applies it, which rounds the ends of a range on a decimal column to about 7 digits. On the T4, all three versions agreed on the 1,010,530 counts of the benchmark runs, a count being the height of one bar after one step. <!-- @evidence[[results/t4-summary.json#compared]] --> They also agreed on 145,132 counts over 9 small files made to be awkward, with every column type the page charts, missing values, NaN, infinities, 64-bit integers and dates before 1970. <!-- @evidence[[results/check.json#compared]] --> <!-- @evidence[[results/check.json#files]] --> That second check ran the shaders on SwiftShader, which runs WebGPU on the processor.
8. DuckDB could be faster than shown. Its multi-threaded version works only on sites that send certain security headers, which this one does not, so it runs on one thread, and it counts each chart in a separate query. One thing helps it: the bar of every value is worked out beforehand, as it is for the GPU and JavaScript.
9. Two tables from genomics give the same picture as the taxi trips: ClinVar, variants found in people, and AlphaMissense, possible variants scored by a model. A step takes the GPU 2.6 and 2.7 ms, against 93 and 327 ms for JavaScript on one thread, which was faster here than on two. <!-- @evidence[[results/genomics-summary.json#sizes.clinvar.gpu]] --> <!-- @evidence[[results/genomics-summary.json#sizes.alphamissense.gpu]] --> <!-- @evidence[[results/genomics-summary.json#sizes.clinvar.js1]] --> <!-- @evidence[[results/genomics-summary.json#sizes.alphamissense.js1]] --> JavaScript's times differed between runs by a factor of up to 2. The table has milliseconds, as in finding 1.

| table | GPU | GPU, just after a pause | GPU, without the waiting | JavaScript, 1 thread | JavaScript, 2 threads | DuckDB |
|---|---:|---:|---:|---:|---:|---:|
| ClinVar, 4,629,229 rows, 15 charts | 2.6 | 15.4 | 0.83 | 93 | 140 | 977 |
| AlphaMissense, 12,619,718 rows, 12 charts | 2.7 | 23 | 1.5 | 327 | 358 | 884 |

Opening them on the T4 server took 28 and 45 seconds after the download. All three versions agreed on the 307,209 counts of these runs. <!-- @evidence[[results/genomics-summary.json#compared]] -->

10. The largest table is AlphaMissense for all chromosomes, with 71,697,556 rows and 9 charts. A GPU step takes 10.7 ms, which leaves 6 ms of a frame at 60 frames a second for drawing, and that may not be enough. <!-- @evidence[[results/genome-summary.json#sizes.alphamissense-all.gpu]] --> JavaScript takes about 2,000 ms on one thread and 1,870 ms on two. <!-- @evidence[[results/genome-summary.json#sizes.alphamissense-all.js1]] --> <!-- @evidence[[results/genome-summary.json#sizes.alphamissense-all.js2]] --> DuckDB cannot be compared: it ran out of its 3.1 GB of memory while building the table of bar numbers that it counts from (finding 8). The GPU and JavaScript agreed on all 27,151 counts. <!-- @evidence[[results/genome-summary.json#compared]] --> The table takes 2.3 GB on the GPU, by calculation. Opening it took 150 seconds on the T4 server after the 236 MB download.

## Method

**Use.** Open the page in Chrome or another Chromium browser; no other has been tested. Drop in a file, give the address of one, or pick a sample. An address works only if its server allows other sites to read the file. `?url=` and `?sample=clinvar` in the page's address do the same.

Drag across a chart to filter, type a range under it, or click the values of a text column. A text column with more than 61 values also has a search box, which finds and filters on any of them. The page lists the first 25 rows that match. Up to 16 columns are charted at a time, and a list of columns at the bottom of the page chooses which. Lists, nested records and text that differs in nearly every row are not charted, and the page says why.

A file's rows never leave the device. DuckDB has about 3.1 GB of memory in the browser, which limits the size of a file. A Parquet file that would take more than 2.4 GB as a table is read in place instead, so only the compressed file has to fit. The graphics card needs room as well: 2.3 GB for the 72-million-row sample. Without WebGPU, or with `?engine=js`, the page counts in JavaScript.

**The data path.**

1. *Read.* DuckDB-Wasm 1.33.1 reads the file into a table, or leaves a large Parquet file as it is, and measures each column: smallest and largest value, missing values, and the most frequent texts.
2. *Arrow.* The page asks DuckDB for one column at a time. It arrives as Arrow batches: an array of values and a bit per row for "has a value". The page copies both to the GPU as they are. Text goes as numbered entries of a dictionary, the most frequent first. The 61 most frequent texts of a column get a bar each and the rest share one. The GPU keeps the entry numbers of such a column, so that a filter can still pick one of the texts without a bar.
3. *Codes.* WGSL, the language of WebGPU shaders, has no 64-bit numbers. A shader therefore turns each value into a 32-bit code that sorts the same way. Integers and times are counted from the column's smallest value; decimals keep 24 significant bits, about 7 digits, rounded down.
4. *Bars.* A second shader finds each code's bar by binary search, and stores four columns' bars in one 32-bit word.
5. *Filter.* Each row has a 32-bit word with one bit per chart, set when the row fails that chart's filter. Moving a filter rewrites one bit per row.
6. *Count.* The last shader goes over the rows once. A row with no bit set counts in every chart. A row with exactly one bit set counts only in that chart, because a chart ignores its own filter. Any other row counts nowhere. The totals are all that comes back: 64 numbers a chart, of which 62 are for bars, one is for missing values and one is unused.

A code loses the low bits of a decimal or a very wide integer. The page therefore rounds the ends of a filter and the edges of the bars to values that have a code of their own, and uses those same rounded values when DuckDB counts or lists rows.

The GPU holds 4 bytes a row for each number or time column and each text column with more than 61 values, 4 for every four charts, and 4 for the filters.

The shaders are in `columnar.js` of [webgpu-kit](https://github.com/oaustegard/webgpu-kit), the WGSL library these experiments share, release v0.13.0, copied into `web/webgpu-kit/`. `web/data.js` is steps 1 and 2, `web/spec.js` chooses the bars, `web/cpu.js` is steps 3 to 6 in JavaScript, and `web/race.js` is the comparison.

**Taxi data.** Yellow-taxi trips from the [NYC Taxi and Limousine Commission](https://www.nyc.gov/site/tlc/about/tlc-trip-record-data.page), January to April 2024, with zone names joined in by `run/make_samples.py`. The 13,069,067 rows are all four months, the 2,964,624 rows are January, and the 987,805 rows are a third of January, picked by a hash. All three are samples on the page. The smaller sizes in the table are the first rows of the smallest sample. The 13 charts are pick-up time, hour, weekday, minutes, miles, fare, tip, total, passengers, payment type, pick-up borough, pick-up zone and drop-off zone; weekday, payment type and the last three are text. Odd values, such as negative fares, are left in.

**Genomics data.** `run/make_genomics.py` downloads the sources and builds all three tables.

- *ClinVar* has one row for each of the 4,629,229 variants in the [ClinVar](https://www.ncbi.nlm.nih.gov/clinvar/) VCF file for the GRCh38 genome, published on 29 December 2026. A variant is a difference in human DNA that laboratories have reported, with their verdict on whether it causes disease, which is most often "Uncertain". The details of each come from ClinVar's `variant_summary` file of the day before. `consequence` is the most severe one ClinVar lists, and `condition` is the first named condition.
- *AlphaMissense* has one row for each of the 12,619,718 single-letter changes that swap an amino acid in the genes of chromosomes 1, 13 and 17. [AlphaMissense](https://zenodo.org/records/10813168), a model by Google DeepMind, scores each from 0, probably harmless, to 1, probably harmful. ClinVar has an entry for 436,521 of them, or 3.5%.
- *AlphaMissense, all chromosomes* has all 71,697,556 changes the model scored, with 9 columns to save memory. ClinVar has an entry for 3.6% of them.

All three have ClinVar's verdict and AlphaMissense's score, joined on the chromosome, the position, and the DNA letters before and after the change. `percent_along_protein` is the position divided by the length of the protein, taken from the last position AlphaMissense scored; for a gene with several proteins, ClinVar's rows use the longest. Gene names in the AlphaMissense table come from [HGNC](https://www.genenames.org/), and the few proteins without one keep their UniProt number. [AlphaMissense's scores were adjusted with a model trained on ClinVar](https://www.ebi.ac.uk/training/online/courses/alphafold/classifying-the-effects-of-missense-variants-using-alphamissense/understanding-pathogenicity-scores-from-alphamissense), so agreement between the verdict and the score is not independent evidence. The page uses the scores under CC BY 4.0, the licence that their repository and the Zenodo record give. The header inside the downloaded file names a non-commercial one from 2023.

**Timing.** The server is a Colab virtual machine with a Tesla T4 and 2 virtual CPUs, and the browser is headless Chrome 161. A filter a quarter of a chart wide moves in 24 steps across the number or time chart with the most bars. Each version first repeats the sweep untimed for 1.5 seconds, so that the GPU is at full clock and the JavaScript is compiled. A version that spends 10 seconds stops early, with its steps spread over the sweep; from 3 million rows up DuckDB finished 5 to 18 of the 24 steps, and JavaScript 4 to 7 at 72 million rows, so those medians are rougher. The tables have the median step of each run, and the median of 3 runs. "Without the waiting" is the time for 32 steps started together, divided by 32, and comes from a single run. "Just after a pause" is the median of the first three warm-up steps, which follow seconds of work that leaves the GPU idle. `run/colab/run.sh` repeats a run and `run/summary.py` makes the tables.

**Checks.** `run/make_odd.py` writes the awkward files and `run/check.mjs` requires the GPU, JavaScript and DuckDB to give the same counts on them under random filters. It does the same for 60,000 random rows of each genomics table (`results/check-genomics.txt`), and with Parquet files read in place (`results/check-in-place.txt`). To show that this check can fail, `run/check_red.py` plants seven bugs in the page's code, one at a time, and all seven are caught (`results/check-red.txt`). The shaders have tests of their own in webgpu-kit. `run/ui.mjs` operates the page in a browser: dragging, typing, adding columns, broken files, and no WebGPU (`results/ui.txt`).

**Earlier work.** [Crossfilter](https://square.github.io/crossfilter/) (2012) brought linked charts of this kind to the browser. [Falcon](https://github.com/vega/falcon) and [Mosaic](https://idl.uw.edu/mosaic/) take another route: when the pointer enters a chart they compute a small table of counts for every position of the filter, and dragging then takes the same time for any number of rows. That should beat this method for dragging one chart on a large table, but the counts have to be redone when the active chart changes. [luma.gl](https://luma.gl/docs/packages/graph/gpu-crossfilter) has a WebGPU crossfilter for developers, with a demo on a million rows. A crossfilter in Rust is in [`wasm-viewmodel-preact/`](../wasm-viewmodel-preact/RESULTS.md) in this repository.

## Log

### Round 1 (2026-12-29): the page

Oskar, who runs this repository, asked how row-by-row processing could become parallel and run in WGSL. The plan was a page that turns any file into Arrow first, does as much as possible on the GPU, and draws the charts straight from GPU memory.

Two parts differ from that plan. The charts are drawn as SVG from counts read back from the GPU, because the labels need the numbers in any case and they are only 4 KB a step. An Arrow file also goes through DuckDB, because the list of matching rows and the comparison both need the table there.

### Round 2 (2026-12-29): the timings

The first T4 benchmark gave a median step of 10.2 ms for 3 million rows and 3.5 ms for 13 million. The counts were right. Recording every step showed the time at 3 million rows dropping from 9.3 to 2.7 ms partway through, as the GPU's clock went up. The benchmark now warms up first, keeps every timing and logs the clock.

After that, 13 million rows still measured only 0.05 ms slower than 3 million, which is less time than the card needs to read the extra rows. Steps started 32 at a time gave the GPU's own time.

At 13 million rows DuckDB ran out of its 3.1 GB of memory, because the comparison's table held a second copy of every column. That table now has the values only for the columns being filtered.

### Round 3 (2026-12-29): genomics

Oskar found the taxi trips a cliché and asked for a genomics dataset beside them. ClinVar has about 20,000 genes and only 61 bars, which is why the search box was added. For it the GPU now keeps the entry numbers of long text columns, which raised its memory for the 13 million taxi trips from 680 to 784 MB. The taxi timings are from before that change, which does not touch the shaders.

The first version charted the position within the protein as a plain number. Most rows fell in the first few bars, because the longest protein, titin, is about 36,000 amino acids long. The share of the protein's length replaced it near the top.

### Round 4 (2026-12-29): 72 million rows

Oskar asked for an even larger dataset, and the rest of AlphaMissense's chromosomes were the natural one. As a DuckDB table it would have needed over 6 GB, which is why large Parquet files are now read in place. Listing the rows for one gene then took 5.4 seconds, because DuckDB turned every gene name into a number before comparing. Comparing the names themselves lets it skip most of the file, and takes 0.06 seconds.

The first three benchmark runs failed because Colab closes a connection after 5 minutes without output. The benchmark now prints a line every minute.
