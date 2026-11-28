# inkling-lane-batching

Real work through the lane-batched Inkling 2 Mini MCP tool: a Swift CLI built from lane output, a 16-sample-per-arm test of thinking effort against token caps on a CSV-line splitter, a lane sweep from 1 to 64, and a staged (unrun) transcript-chunking benchmark. Results: [`RESULTS.md`](RESULTS.md).

| Folder | What |
|---|---|
| `csvstat/` | The Swift CLI (`swift build -c release`), 41 XCTests, `mutate.py` (mutation testing), `install-finder-action.sh` (a macOS "Open With" app) |
| `splitter/` | `harness/main.swift` (26 core, 4 edge, 6 ambiguous inputs), `run_candidates.sh`, and every generated candidate under `candidates/<arm>/` |
| `transcript-map/` | `prep.py` (chunk a Claude Code transcript, check the questions), `run_bench.py` (one chunk per lane, quotes verified), `questions.json`. Run once per arm; see `RESULTS.md` Finding 7. |
| `results/` | The numbers `RESULTS.md` cites; `candidates.jsonl` is the output of `splitter/run_candidates.sh` on the committed candidates |

Re-run the splitter table: `splitter/run_candidates.sh > results/candidates.jsonl` (needs Xcode's `swiftc`). Run the staged benchmark: `python3 transcript-map/prep.py <transcript.jsonl>`, then `python3 transcript-map/run_bench.py --arm off` (needs the GPU; the server takes a shared GPU lease).
