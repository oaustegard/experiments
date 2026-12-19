# A Rust ViewModel in WebAssembly behind a Preact view

The page is a CRM of 91,054 synthetic accounts, built to test the Model-View-ViewModel (MVVM) split. A Rust crate
compiled to WebAssembly is the ViewModel. It keeps every account in memory, runs each search, stage filter and sort,
and decides which buttons the selected account gets and why the others are disabled. Preact is the View. It draws
the snapshot the ViewModel hands it and sends clicks and keystrokes back. A Web Worker loads the same `.wasm` file
and stands in for the server. It applies a command only if `transition` accepts it, and `transition` accepts
exactly what `offer`, the function that drew the buttons, enables. The page changes only when the worker confirms.
The page is at <https://experiments.austegard.com/wasm-viewmodel-preact/web/>.

Three other pages use the same split, each with a Rust crate, a worker and a Preact view of its own design. A
seat drop sells 60,834 seats at a made-up concert while simulated buyers take them
(<https://experiments.austegard.com/wasm-viewmodel-preact/seats/web/>). A crossfilter dashboard shows linked charts
over the same 91,054 accounts, where dragging across one chart recounts the others
(<https://experiments.austegard.com/wasm-viewmodel-preact/crossfilter/web/>). An agent board is a kanban worked by
eight simulated agents while the user approves their work (<https://experiments.austegard.com/wasm-viewmodel-preact/kanban/web/>).

## Answer

After dj.kz's [You Don't Need React](https://dj.kz/posts/you-dont-need-react/), Oskar proposed WebAssembly as the
ViewModel and Preact as the View. Does that split work, and what does Rust add over JavaScript? All timings come from
headless Chromium on a 4-CPU cloud machine.

The split works, and the boundary between the languages is cheap. Each update sends one JSON snapshot of the
screen (26 visible rows, stage counts, the selected account's buttons) of 4.5 KB. <!-- @evidence[[results/summary.json#snapshot.kb]] -->
Serializing, decoding and parsing it takes at most 0.04 ms. <!-- @evidence[[results/summary.json#snapshot.max_ms]] -->
A keystroke takes a median 2.8 ms from the input event to the updated DOM. <!-- @evidence[[results/summary.json#typing_ms.simd_median_total]] -->

The fastest search was Rust built with WebAssembly SIMD, scanning one buffer of all the search text. Across eight
selective queries its median was 0.63 ms. <!-- @evidence[[results/summary.json#selective_median_ms.simd_scan]] -->
JavaScript running the same algorithm took 2.21 ms, <!-- @evidence[[results/summary.json#selective_median_ms.js_scan]] -->
and WebAssembly without SIMD was slower than that.

Rust did not make the in-memory rows smaller. With a heap `String` for each text field, they weigh 13.8 MB, <!-- @evidence[[results/summary.json#memory_mb.rust_comparable]] -->
against 7.8 MB for the same rows in JavaScript, <!-- @evidence[[results/summary.json#memory_mb.js_rows_hay_perm]] -->
mostly because V8 shares this data's repeated strings. Phones and unique real names may change these numbers.

## Findings

1. **The WASM-to-JS boundary costs little when the ViewModel sends one snapshot per update.**
   The snapshot of 26 rows, counts and buttons is 4.5 KB <!-- @evidence[[results/summary.json#snapshot.kb]] -->
   and costs at most 0.04 ms to cross. <!-- @evidence[[results/summary.json#snapshot.max_ms]] -->
   Of a keystroke's median 2.8 ms, <!-- @evidence[[results/summary.json#typing_ms.simd_median_total]] -->
   the query takes 1.5 ms <!-- @evidence[[results/summary.json#typing_ms.simd_median_query]] -->
   and Preact's render 0.9 ms. <!-- @evidence[[results/summary.json#typing_ms.median_render]] -->
   An update for one scroll step of the list takes 1.1 ms. <!-- @evidence[[results/summary.json#scroll_ms.median_total]] -->
   The View never calls into WebAssembly per field or per row. A design that did was not measured.
2. **WebAssembly beats the best JavaScript only with SIMD and a single-buffer scan.**
   The SIMD scan is 10.8 times faster than a per-row `includes` in JavaScript <!-- @evidence[[results/summary.json#speedup_selective.js_includes_over_simd_scan]] -->
   and 3.5 times faster than the same one-buffer scan written in JavaScript. <!-- @evidence[[results/summary.json#speedup_selective.js_scan_over_simd_scan]] -->
   The algorithm alone makes JavaScript 3.1 times faster. <!-- @evidence[[results/summary.json#speedup_selective.js_includes_over_js_scan]] -->
   Without SIMD, the WebAssembly scan takes 1.6 times as long as the JavaScript scan. <!-- @evidence[[results/summary.json#speedup_selective.plain_scan_over_js_scan]] -->
   SIMD also helps per row: a `Finder` per term and row in the SIMD build is 2.0 times faster than `includes`. <!-- @evidence[[results/summary.json#speedup_selective.js_includes_over_simd_finder]] -->
   `memchr::memmem::Finder` uses 128-bit SIMD only when the crate is compiled with `+simd128`. (`vm/src/lib.rs` `scan`)
3. **Rust's standard `str::contains`, called per row, is slower than JavaScript's `includes`.**
   It took 1.4 times as long on the same queries. <!-- @evidence[[results/summary.json#speedup_selective.plain_contains_over_js_includes]] -->
   Each call builds a new searcher for a haystack of about 36 bytes. Building a `Finder` once per term brings the SIMD
   build to 3.36 ms, <!-- @evidence[[results/summary.json#selective_median_ms.simd_finder]] -->
   and one pass over a single buffer brings it to 0.63 ms. <!-- @evidence[[results/summary.json#selective_median_ms.simd_scan]] -->
4. **Rust structs with a heap `String` per text field were not smaller than V8 objects.**
   Each `Account` struct is 52 bytes before its name, company and city strings, <!-- @evidence[[results/summary.json#memory_mb.account_struct_bytes]] -->
   and the rows, per-row search strings and one sort order come to 13.8 MB, <!-- @evidence[[results/summary.json#memory_mb.rust_comparable]] -->
   1.8 times the 7.8 MB JavaScript copy of the same parts. <!-- @evidence[[results/summary.json#memory_mb.rust_over_js]] -->
   V8's `JSON.parse` shares repeated short strings. In Node 22, 182,108 values (two per row) drawn from 1,600 strings
   took 5.84 MB less heap than the same number of unique ones. <!-- @evidence[[results/intern.json#saved_mb]] -->
   This data has 1,600 names, 1,920 companies and 32 cities. With unique strings the two copies would come out about
   even, and a Rust layout that packs all text into one buffer would likely be smaller; neither was measured.
   The whole Rust heap is 18.0 MB, <!-- @evidence[[results/summary.json#memory_mb.rust_live]] -->
   of which the one-buffer search text is 3.3 MB. <!-- @evidence[[results/summary.json#memory_mb.rust_hay_all]] -->
   The rest is rows (9.5 MB), per-row search strings (3.9 MB) and sort orders (1.3 MB).
5. **WebAssembly memory never shrinks, so loading sets its size.**
   Parsing the 5.36 MB JSON of all accounts peaks the Rust heap at 23.1 MB, <!-- @evidence[[results/summary.json#memory_mb.rust_peak]] -->
   and the module's linear memory, which grows in 64 KiB pages and is never returned, stays at 27.5 MB, <!-- @evidence[[results/summary.json#memory_mb.wasm_memory]] -->
   while the heap in use falls to 18.0 MB. <!-- @evidence[[results/summary.json#memory_mb.rust_live]] -->
   Parsing in a streaming pass should lower that peak; it was not tried.
6. **The page waits for the worker, and each account's version number stops a click on out-of-date data.**
   In the race test, another user edits the account and the user clicks before the change arrives. The worker
   answers "Reopen refused: Changed since you looked (v1 is now v2)", <!-- @evidence[[results/summary.json#race.outcome]] -->
   and every button for that account is disabled while the command is in flight. A Rust test checks that
   `transition` accepts exactly what `offer` enables, for all 432 combinations of nine owners, six stages, two roles
   and four actions (`transition_refuses_whatever_offer_refuses`).
   With the page's latency set to 0 ms, a command takes 12.6 ms from click to confirmed row. <!-- @evidence[[results/summary.json#command_round_trip_ms]] -->
   That path is two `postMessage` calls and two zero-delay timers in the worker. Sharing the rule needs one language
   on both sides, not Rust as such: a JavaScript worker could share a JavaScript rule. Rust matters when the real
   server is Rust, as in dj.kz's framework.
7. **The download is close to the size dj.kz reports.**
   The 91,054 accounts serialize to 5.36 MB of JSON and 1.46 MB gzipped, <!-- @evidence[[results/summary.json#book.gzip_mb]] -->
   against 1.51 MB in his post. The SIMD module is 89.3 KB gzipped, <!-- @evidence[[results/summary.json#wasm_kb.simd_gzip]] -->
   and Preact, its signals and htm are 28.3 KB before compression. <!-- @evidence[[results/summary.json#wasm_kb.preact_vendor]] -->
   Parsing and indexing the accounts in WebAssembly takes 93 ms, <!-- @evidence[[results/summary.json#book.load_ms]] -->
   and the first full screen appears 338 ms after the page starts loading the module, from a local server. <!-- @evidence[[results/summary.json#book.first_paint_ms]] -->
   dj.kz reports 6 to 9 ms for search, filter and sort; his hardware is not stated, so the two are not compared.
8. **An edit from another user re-runs the whole query.**
   With an empty search box, that took a median 4.7 ms per edit, <!-- @evidence[[results/summary.json#delta_ms.median_query]] -->
   against 1.22 ms for the same empty query in the timed loop. <!-- @evidence[[results/summary.json#empty_query_ms.simd_scan]] -->
   I did not find the cause of the gap. Either figure is small at one edit every 0.7 s, the rate of the page's
   "Other users editing" switch. A fast change feed would need the ViewModel to patch its match list and counts in
   place.
9. **Red Badger's [Crux](https://github.com/redbadger/crux) has the same core-and-shell split.**
   It has a Rust core, a serialized view model and React or Leptos shells. This prototype adds a stand-in server
   that runs the same rule before it commits, and it measures the boundary and the search against JavaScript. Three
   web searches found no published Preact shell for a WebAssembly view model.

10. **The seat drop, the crossfilter dashboard and the agent board each send one snapshot per update too.**
   In each, a worker loads that page's `.wasm` and stands in for the server, and the page applies no change until
   the worker confirms it. The seat drop draws 60,834 seats <!-- @evidence[[seats/results/bench.json#seats]] -->
   on a canvas that reads three per-seat byte arrays (sale state, price tier and a glow value) directly from
   WebAssembly memory, so the seat states never cross as JSON. After each keystroke in the section filter, Rust
   rechecks every seat in a median 0.4 ms <!-- @evidence[[seats/results/bench.json#filter_keystrokes.rust_refresh_ms_median]] -->
   and the canvas draws a frame in 1.6 ms. <!-- @evidence[[seats/results/bench.json#canvas_render_ms_median]] -->
   The crossfilter page recounts every chart in one Rust pass for each step of a drag across the value histogram.
   In the page that took a median 0.7 ms, <!-- @evidence[[crossfilter/results/bench.json#brushSweep.viewModelMs.median]] -->
   and the snapshot it sends is 2,937 bytes. <!-- @evidence[[crossfilter/results/bench.json#brushSweep.snapshotBytes.median]] -->
   On the agent board, working out which of the five columns would take a dragged card, and why the others would
   not, takes 0.003 ms. <!-- @evidence[[kanban/results/bench.json#offersForDragMsMedian]] -->
11. **For the crossfilter counts, Rust in WebAssembly was 1.8 times as fast as JavaScript over typed arrays.**
   In a benchmark loop run apart from the page's own updates, the crossfilter aggregation over 91,054 rows took a median 0.6 ms in Rust <!-- @evidence[[crossfilter/results/bench.json#javascriptComparison.rustWasm.median]] -->
   and 1.1 ms in JavaScript over typed arrays, <!-- @evidence[[crossfilter/results/bench.json#javascriptComparison.jsTypedArrays.median]] -->
   with identical counts in all 14 filter cases checked. <!-- @evidence[[crossfilter/results/bench.json#javascriptComparison.casesChecked]] -->
   Rows as JavaScript objects were no slower than typed arrays here. WebAssembly sped up the search scan far more
   (finding 2). The likely reason is that the counting loop only compares and increments integers, which V8 also
   compiles well, and it has no string search for SIMD to speed up. That explanation was not tested.
12. **Seats and cards carry version numbers too, and they catch the simulated buyers and agents.**
   The page runs the same rule as the worker, but on its own copy of the data, which can be out of date while a
   click is on its way. With 600 ms of simulated network delay, a bot took a seat during the user's click; the
   seat's version had moved on, and the worker answered "Held by another buyer". <!-- @evidence[[seats/results/bench.json#refusal.text]] -->
   On the agent board, where Atlas is one of the agents, the message names both versions: "Atlas got there first: it is now In progress (you saw v3, it is v4)". <!-- @evidence[[kanban/results/bench.json#race.refusalText]] -->

## Method

**Fixture.** `generate(seed 20261219, 91,054)` in `vm/src/lib.rs` builds each account from 40 first names, 40 last
names, 1,920 company names and 32 cities. The owner is one of eight people or Unassigned (15%). The stage is one of
Lead, Qualified, Proposal, Negotiation, Won and Lost. Each account has id, name, company, city, owner, stage, value
and version. The worker generates all the accounts and sends them to the page once as JSON, one eight-field array
per account, in a transferred buffer. dj.kz calls this per-user dataset the book.

**ViewModel.** `vm/src/lib.rs` exports a plain C ABI. `web/vm.js` writes strings into WebAssembly memory with
`alloc` and `dealloc` and reads every answer as JSON from one output buffer. Search lowercases the query, splits it
on whitespace and requires every term as a substring of the lowercased name, company and city. The two sort orders
(value and name) are permutations computed once, so a query filters one of them and never sorts. `vm_refresh` runs
the query only when something changed. `vm_snapshot` serializes the visible window of rows, the stage counts, the
selected account's offers and the last six commands. At load, the page checks for SIMD with `WebAssembly.validate`
on a small probe module and loads `vm-simd.wasm` where it validates, otherwise `vm.wasm`. Current Chrome, Firefox
and Safari support WebAssembly SIMD.

**Page controls.** The role switch makes Ava a rep or a manager, and the latency menu (default 150 ms) delays each
worker answer. "Other users editing" makes the worker change a random account every 0.7 s. "Someone else edits this
account" changes the selected one at once and delivers the change one latency later. That last control produces
the race in Finding 6.

**Arms.** Each build, `vm.wasm` and `vm-simd.wasm` (`build.sh`), has three search strategies. Strategy 0 calls
`str::contains` per row. Strategy 1 builds a `memchr::memmem::Finder` once per term and runs it per row. Strategy 2
runs a `Finder` per term once over one buffer of all rows (`\x02` between rows), marks matching rows in a bitset and
jumps to the next row after each hit. Two JavaScript arms run in the same page on a JavaScript copy of the same
rows. One calls `String.prototype.includes` per row. The other runs `indexOf` over one joined string, which is
strategy 2 written in JavaScript. The ten queries are `a`, `an`, `ann`, `anna`, `oslo`, `berg`, `graniteworks`,
`ada berg`, `zzz` and the empty query. "Selective" means all but `a`, which matches 95% of rows, and the empty
query; each selective query matches at most 20.5% of rows. All arms return the same counts on all ten queries
(`matched`, `jsMatched` and `jsScanMatched` in each run file), and a Rust test checks that the three strategies agree
on nine queries of its own, one of which contains the field separator.

**Timing.** `bench/measure.cjs` drives the page in headless Chromium 158 with a 1280 × 860 viewport. Each query runs
once per arm untimed, then three passes time 25 runs of each arm, and the result is the median of the three pass
means. Each build ran twice (`results/vm-simd-r*.json`, `results/vm-r*.json`), and `bench/summarize.py` writes the
median across runs, and ratios of the selective medians, to `results/summary.json`. Absolute times varied by up to
40% between runs on this shared machine. Keystroke, scroll and edit timings come from `update()` in `web/app.js`: from
the start of the event handler to the end of Preact's DOM update, before layout and paint. The page sets
`options.debounceRendering` to render at once so that this interval can be measured. Preact's default batches
renders to a later microtask. The bench also clicks the first enabled button on 12 accounts at 0 ms latency and
runs the race at 600 ms latency, as a manager.

**Memory.** The Rust figures come from a counting global allocator in `vm/src/lib.rs` (requested bytes, without
allocator overhead) and from `vm_weigh`, which sums the capacities of the rows, the per-row search strings, the
one-buffer search text and the sort orders. The JavaScript figure is the change in `performance.memory.usedJSHeapSize`
across building the rows, the per-row search strings and one sort order, with a `gc()` before each reading and the
JSON text already released. `bench/intern.js` measures V8's string sharing in Node 22.

**Reproduce.** Needs Rust with the `wasm32-unknown-unknown` target, Node with Playwright and its Chromium, and
Python 3. From `wasm-viewmodel-preact/`:

```bash
rustup target add wasm32-unknown-unknown && ./build.sh
```

In a second shell, from the repository root, so that the page's `../../gpu-bridge/web/relay.js` resolves:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Back in `wasm-viewmodel-preact/`, run each build twice. The arguments are the run's name, the page URL (empty for
the default) and the build:

```bash
for b in vm-simd vm; do for i in 1 2; do node bench/measure.cjs $b-r$i "" $b.wasm; done; done
python3 bench/summarize.py
node --expose-gc bench/intern.js > results/intern.json
```

The page also accepts `?n=` for the account count, `?seed=`, and `?wasm=vm.wasm` to force the build without SIMD.

**The other three pages.** `seats/`, `crossfilter/` and `kanban/` each hold `vm/` (a Rust crate with tests), `build.sh`, `web/` and `bench/measure.cjs`. The bench script serves the repository root, drives the page in
headless Chromium and writes `results/bench.json` and two screenshots. The seat drop's rule is in `seats/vm/src/rule.rs`
(sold, held, presale tier until 20:00 on the page's simulated sale clock, accessible seats, 4 per buyer, N side by side in one row),
and `transition` calls `offer` before it writes. The crossfilter page reuses the first page's generator and SIMD
scan, and its bench times the same aggregation in JavaScript over typed arrays and over row objects. The agent
board's rule is in `kanban/vm/src/lib.rs`: work-in-progress (WIP) limits per column and per agent, only the
agent that claimed a card starts and submits it, only the Lead (the user) approves, Done is final, and a card's dependency must be done first. To reproduce one: `cd seats && (cd vm && cargo
test --release) && ./build.sh && NODE_PATH=$(npm root -g) node bench/measure.cjs`; the bench starts a
server on port 8781 (seats), 8782 (crossfilter) or 8783 (kanban).

## Log

### Round 1 — 2026-12-19: prototype and the first comparison

After dj.kz's post on ag-framework, his Rust framework that compiles one crate to a server and a browser client,
Oskar asked for a quick prototype of the MVVM split. Earlier the same day I had told him that Rust's gain over
JavaScript would be memory density and checked types, not speed. The first build searched with `str::contains` per
row. In the page it took 10 to 13 ms per query, against 5 to 10 ms for plain JavaScript in the same page. The
WebAssembly memory reached 24 MB against 13 MB measured for JavaScript, which contradicted the memory claim.

### Round 2 — 2026-12-19: search strategies and SIMD against a matching JavaScript arm

Strategies 1 and 2 and the `+simd128` build brought the SIMD scan to 0.3 to 1.4 ms. To separate the algorithm from
the language, a JavaScript arm ran the same one-buffer scan with `indexOf`. It took 0.4 to 3.4 ms, faster than
WebAssembly without SIMD, so the gain comes from SIMD and the algorithm together. The JavaScript heap figure had
moved between 5.7 and 13.2 MB from run to run, because the 5.36 MB JSON text was sometimes collected between the two
readings. Releasing the text before the second reading gave 7.8 MB in all four runs. The Rust allocator count gave
18.0 MB in use, 13.8 MB of it for the same parts as the JavaScript copy. Two cold reads of this write-up found that
the snapshot carries 26 rows, not 40, and that SIMD also beats `includes` per row. Both are corrected above.

| selective queries, median ms | SIMD build | build without SIMD | JavaScript |
|---|---|---|---|
| per-row `contains` / `includes` | 9.20 | 9.44 | 6.78 |
| per-row `Finder` | 3.36 | 8.22 | n/a |
| one-buffer scan | 0.63 | 3.53 | 2.21 |

### Round 3 — 2026-12-19: a seat map, linked charts and an agent board

Oskar found the first page unconvincing ("a list with a preview. Yawn") and asked for all three of the richer demos
proposed: a seat drop, a crossfilter dashboard and an agent kanban. Three subagents built them in parallel, one crate
and page each. The crossfilter comparison came out at 1.8 times, well below the search's 10.8 times, probably because
the counting loop has no string work for SIMD to speed up. The crossfilter sweep held 54 fps rather than 60 while the
other two benches ran on the same four CPUs. The seat page dropped CSS `backdrop-filter` and `mix-blend-mode` over
the canvas. In headless software rendering they had cost it about two thirds of its frame rate.
