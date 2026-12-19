# experiments-atlas

A clustered mind map of every experiment in this repo: a d3 radial tree with 333 experiments in 14 themed clusters. A timeline above the map has two handles for choosing a period (experiments outside it fade out, and each cluster shows its count for that period), a bar chart of experiments per day, and Play, which grows the period from the first handle's date to the last day. Click a cluster to fold or unfold it, search to fade non-matches, click an experiment for its purpose, date, status and a link to its directory on GitHub.

Page: [`web/index.html`](web/index.html) (live at https://experiments.austegard.com/experiments-atlas/web/).

## Phones

On a narrow screen a switch beside the search box picks between two views. Clusters opens with every cluster folded into a list of names; tapping a name, or its button in the row of cluster buttons, shows only that cluster, with labels at about 9px. Whole map shows every cluster and experiment at once as coloured points; tapping a cluster's name or button zooms to it. The experiment card appears at the bottom of the screen after a tap and closes with ×.

On any screen, experiment names are hidden while they would draw under 4px and appear as you zoom in, and while experiments are showing, cluster names stay at least 11px tall.

## Data

The 14 clusters: Embedding models, Vector quantization, Search and knowledge bases, WebGPU and browser compute, Decision models and routing, Model internals and fine-tuning, Shell command help, Agents and delegation, Muninn operations, Mathematics, Film, music and art, Phone, camera and sound toys, Documents, OCR and speech, and Local and on-device models.

- `data.json` is the source: one record per experiment directory with its id, cluster (`c`), date, purpose, status and optional secondary cluster (`s2`). Records are grouped by cluster in the order above and sorted by date within each cluster.
- `clusters.py` lists the same assignment as one line per cluster, for reading; `build.py` does not read it.
- `tpl.html` is the page with placeholders; `python3 build.py` inlines `data.json`, fills in the counts, date span and as-of date, writes `web/index.html`, and lists any experiment directory that `data.json` lacks. To add or move an experiment, edit `data.json`, update `clusters.py` to match, and run `build.py`.
- The link-preview image is `og/experiments-atlas.jpg` at the repo root, drawn by `og/src/experiments-atlas/card.html` from `data.js`, which `build.py` writes. After a data change, rerun `build.py`, then, from the repo root with Playwright installed globally, `NODE_PATH=$(npm root -g) node og/src/render.mjs $PWD/og/src/experiments-atlas/card.html og/experiments-atlas.jpg`.
- `_lib/` (shared code) and `og/` (link-preview images) are left off because they are not experiments.

## Known gaps

- It is a snapshot of 2026-12-19. A new experiment is missing until it is added to `data.json` and `build.py` is run; `build.py` prints the directories it is missing.
- Dates are each directory's first commit date, or the README index's Started date where the index has one; either can differ from when the work was started. The timeline spans 2026-04-21 to 2026-12-19, so any experiment whose date is wrong lands in the wrong period.
- `tilt-racer` has no README, so its purpose is a guess.
- `phase-a-bridges` and `te-bridges` are paper bridge-discovery pipelines and sit under Search and knowledge bases because no cluster fits them well; `micro-incidents` (enterprise IT risk odds) sits under Muninn operations for the same reason.
- Purpose lines come from the repo's top-level `README.md` index, or from the folder's own README or RESULTS file where the index has no row. About 200 were trimmed from that text automatically and some read clipped; the rest were written by hand.
