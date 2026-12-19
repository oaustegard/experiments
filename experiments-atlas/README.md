# experiments-atlas

A clustered mind map of every experiment in this repo: a d3 radial tree with 333 experiments in 14 themed clusters. A timeline above the map has two handles for choosing a period (experiments outside it fade out, and each cluster shows its count for that period), a bar chart of experiments per day, and Play, which grows the period from the first handle's date to the last day. Click a cluster to fold or unfold it, search to fade non-matches, click an experiment for its purpose, date, status and a link to its directory on GitHub.

Page: [`web/index.html`](web/index.html) (live at https://experiments.austegard.com/experiments-atlas/web/).

## Data

- `clusters.py` holds the cluster assignment: one primary cluster per experiment directory.
- `data.json` holds the per-experiment purpose, date, status and secondary cluster.
- `tpl.html` is the page with placeholders; `python3 build.py` inlines `data.json`, fills in the counts, date span and as-of date, writes `web/index.html`, and lists any experiment directory that `data.json` lacks. To add or move an experiment, edit `data.json` (and `clusters.py`, which mirrors it), then run `build.py`.
- The link-preview image is `og/experiments-atlas.jpg` at the repo root, drawn by `og/src/experiments-atlas/card.html` from the real data (`build.py` writes its `data.js`). After a data change, rerun `build.py`, then `NODE_PATH=$(npm root -g) node og/src/render.mjs $PWD/og/src/experiments-atlas/card.html og/experiments-atlas.jpg` from the repo root.
- `_lib/` and `og/` are left off because they are shared code and preview images, not experiments.

## Known gaps

- It is a snapshot of 2026-12-19 (first built 2026-11-07). A new experiment is missing until it is added to `data.json` and `build.py` is run; `build.py` prints the directories it is missing.
- Dates are each directory's first commit date (or the README index's Started date), which can differ from when the work was started. The timeline spans 2026-04-21 to 2026-12-19, so any experiment whose date is wrong lands in the wrong period.
- `tilt-racer` has no README, so its purpose is a guess.
- `phase-a-bridges` and `te-bridges` are paper bridge-discovery pipelines and sit under Search and knowledge bases because no cluster fits them well; `micro-incidents` (enterprise IT risk odds) sits under Muninn operations beside `luna-onprem-tco` for the same reason.
- Two clusters were added on 2026-12-19 for the 116 experiments since the first snapshot: Documents, OCR and speech (with `minicpm-ocr-mlx`, `anything-to-text` and `pdf-streaming-test` moved in) and Local and on-device models (with `luna-onprem-tco` moved in). The 116 purpose lines were written by hand from the README index or each folder's README.
- Most purpose lines are trimmed automatically from the repo's top-level `README.md` index (or from the folder's own README or RESULTS file where the index has no row); about 15 were rewritten by hand, and some read clipped.
- On a phone the map opens in the Clusters view with every cluster folded; tapping a cluster shows only that cluster, with labels at about 9px. The Whole map view shows every cluster and experiment at once as coloured points, and tapping a cluster button zooms to it. Experiment names fade in once they would be at least 4px on screen, so pinch to zoom to read them. The experiment card appears at the bottom of the screen after a tap and closes with ×.
