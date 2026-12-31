# paper-watch procedure

A scheduled task runs this daily. It reviews the papers in [@paper.bsky.social](https://bsky.app/profile/paper.bsky.social)'s
"arXiv Upvote Trends Top 30" that have not been reviewed before, plus the best of a wider candidate pool:
Hugging Face Daily Papers, arXiv searches on Oskar's topics (`sources.json`), and Semantic Scholar recommendations
seeded by the papers already rated MEDIUM or above or carrying a signal. Candidates are triaged by abstract and at most 12 a day get a full review.
It also gives a full review, without triage, to every paper on [rxiv](https://rxiv.mino.mobi/), where papers are AT Protocol records
in their authors' repositories, mostly written by AI agents under a person's direction. `seen.json` is the ledger; git history is the audit trail.
Edit this file to change the routine. The scheduled task's prompt only points here.

## Steps

The session never executes code from the clone. `paperwatch.py` runs only in the `paper-watch` GitHub Action
(`.github/workflows/paper-watch.yml`), which builds `queue.json` daily ahead of this task and, when a commit adds
`results.json`, merges it into `seen.json` and deletes it. The session reads and writes those JSON files as data.
If any step would need running a repo script, stop and report instead.

1. **State.** Clone `https://github.com/oaustegard/experiments` (public; anonymous read works) into the scratchpad and `cd paper-watch`.
2. **Queue.** Read `queue.json`. Check `generated`: if it is missing or more than 30 hours old, the Action has not run;
   stop and report that, with no commit. If `paper-watch/results.json` exists in the clone, the previous run's record step
   has not run yet; stop and report that too.
   The queue holds posts since `last_run` minus one day, ranked from the summary post, with titles/upvotes from the per-paper posts.
   A paper is queued when it is not in the ledger, or when its last read was not full text, it was rated above NONE, and it has had fewer than 2 attempts.
   A `queue` entry is either a Top 30 paper (arXiv `id`, `rank`, `upvotes`) or an rxiv paper (`"source": "rxiv"`, the version's at-uri as `id`,
   no rank, and `record`, `pds`, `did` and reader-page `url` fields that step 3 uses to fetch it). A Top 30 paper the ledger holds only as triaged
   carries a `triaged` field with that triage line; pass it to the reviewer.
   `queue.json` also holds `candidates` (each with its abstract and the sources that found it) and `sources`, each source's count or its error.
   A source with `count: null` failed; name it and its error in the report. If both `queue` and `candidates` are empty, stop: no commit, and a one-line final message saying so.
2b. **Prior work.** The bot ranks papers by upvote trend, so a trending paper may be one Oskar has already acted on, sometimes days earlier. Before any review, the orchestrating session checks, for each queued paper (and, after step 2d, each promoted candidate):
   - Muninn `recall` with the arXiv id (e.g. `2611.09501`; for an rxiv paper, its slug, the part of the at-uri before `-v<n>`), and again with the paper's short name or 2–3 title keywords (e.g. `e-means k-means`).
   - `grep -il "<id>\|<short name>" README.md METHODS.md` at the repo root, which lists every experiment with its date and the request that started it.
   Keep each hit (memory id, or experiment directory with its README line) as the paper's `prior` list in the session's working notes; it goes into the reviewer's prompt, not into any file. If the Muninn tools are absent, say so in the report; do not skip the grep.
   A paper with prior work is not reviewed cold. Its reviewer gets the `prior` summaries and is asked what the paper adds beyond them, and the rating reflects what that work measured. A paper already adopted or replicated rates at least MEDIUM. Its review names the experiments and says whether anything in the paper is still untested.
2c. **Active threads.** Before the review, the orchestrating session builds the active-threads list: the first 25 rows of the index table in the root `README.md` (newest first; for each, the directory name and the first clause of its Status cell), plus the memories tagged `watch-topic` (Muninn `recall` with `tags: ["watch-topic"]`), which name research topics Oskar asked to have surfaced.
2d. **Triage.** Send the candidates to `haiku` subagents, at most 50 each, all launched in one message, with the profile, the active-threads list and this instruction: score each paper from its title and abstract alone, 0 (nothing for him) to 3 (he would want the full paper today), with one line naming the reason or the thread, returned as a list of `{id, score, line}`. Promote up to 12 in all: those scored 3 first, then those scored 2, more sources first within each score. The promoted papers join the queue: run step 2b on them, and review them in steps 3 and 4 like the Top 30 papers. Each candidate not promoted goes into `results.json` in step 5 as `{id, title, sources, stage: "triage", triage: <score>, review: <the one line>}`, so it is not offered again.
3. **Review.** Send the queue to `haiku` subagents (Agent tool, `model: haiku`), at most 5 papers each, all launched in one message so they run in parallel.
   Give each agent the profile and output format below, the active-threads list from step 2c, and the `prior` summaries for its papers. Fetching facts established in earlier runs:
   - `curl -sL https://arxiv.org/html/<id>v1` works from the shell. The unversioned `/html/<id>` URL is refused by WebFetch's allowlist.
     Fall back to `https://arxiv.org/pdf/<id>v1` (PDF), and retry once if rate-limited.
   - The full text is required. A third-party summary, alphaXiv page, model card or blog does not count as reading the paper.
     If the body text cannot be retrieved, the agent reports `read: abstract` or `read: none` and the ledger queues the paper for one more attempt next run.
   - An rxiv paper (`"source": "rxiv"` in the queue; its `id` is the version's at-uri) is read from its version record: `curl -s "<record>"`.
     `value.source.files` lists the source files, short ones inline as `text`, the rest as blobs fetched from
     `<pds>/xrpc/com.atproto.sync.getBlob?did=<did>&cid=<blob.ref.$link>`. The entry document named in `value.source.entry` is the full text.
     The `url` is for the review file only; don't fetch it, since most reader pages need JavaScript.
     Besides the usual ratings, the reviewer reports how the paper was made: who the authors are and what each one did (people and agents),
     what audit or review documents it carries and what they changed, whether it pins code and a command that reproduces its numbers,
     and any reviews it already has (`https://constellation.microcosm.blue/links?target=<at-uri>&collection=com.minomobi.rxiv.review&path=.paper`).
     A practice worth borrowing for the experiments repo goes in `signal`; compare the repo's own `ERRORS.md` (mistakes and how they were caught), `recheck.py` (re-checks prose against artifacts) and `ANCHORS.md` (published constants relied on). Nobody runs the paper's code.
   - For a retry (`"retry": true` in the queue), pass the previous review and ask the agent to confirm or revise it from the full text.
   If an agent fails or returns malformed output, spawn a fresh agent with a revised spec carrying the diagnostic and what is already ruled out. Never patch the failed one.
4. **Check the ratings.** For every reviewed paper (Top 30, promoted or rxiv) rated MEDIUM or HIGH, the orchestrating session (not a subagent) opens the full text itself.
   It verifies the one or two numbers or claims the rating rests on, plus any code or weights links, and corrects the rating if they don't hold.
   Haiku tends to inflate relevance and to trust model cards.
   It also opens every LOW or NONE paper that carries a `signal`, and verifies the number or claim the signal rests on: it keeps the signal, corrects it, or drops it. `practical` changes only if the paper meets the `practical` definition in the profile; a true signal alone does not raise it.
   Any rating change in either direction is checked against the `prior` hits from step 2b first. The profile below is a sketch, while memory and the experiments README record what Oskar actually uses. On 2026-11-13 the orchestrator downgraded e-means to LOW from the profile alone, even though three experiments and a k-means trigger procedure already built on it.
5. **Record.** Write `results.json`: a list of `{id, title, rank, upvotes, read, practical, signal, review}`, one entry per queued or promoted paper (`signal` is omitted when there is none; `rank` is null for rxiv and promoted papers, `upvotes` is 0 for them, never null; a promoted paper also carries its `sources`), plus one triage entry per candidate not promoted (step 2d).
   `review` is 1–3 plain sentences: the concrete use, or why there is none. Do not edit `seen.json`; the Action merges `results.json` into it.
   Write `reviews/<local date>.md`, using the local date from `TZ=America/New_York date +%F`. List HIGH and MEDIUM first, then a **Signals** section with one line per LOW or NONE paper that has a `signal` (the finding, and the thread or decision it bears on), then the remaining LOW, then NONE as a single line of ids and titles, then one **Triage** line: candidates per source, how many were promoted, and any source that failed. Link each paper to its arXiv abstract page (`https://arxiv.org/abs/<id>`), or an rxiv paper to its reader page (`url`). A LOW entry is one line: title, id, and the `review` sentence.
6. **Commit.** Commit `paper-watch/results.json` and the review file in one commit to `main` of `oaustegard/experiments` via the Muninn `github` tool (`commit_files`).
   Get an upload ticket with the Muninn `muninn_config` tool (op `get`, key `stage-ticket`): it returns a curl line with a ticket that works for 15 minutes and any number of files. Run that line once per file, with the file's path in place of `FILE`. Each upload returns `{id, sha256}`; copy both into `@stage:<id>:<sha256>` and pass that as the file's content in `commit_files`, so the text is not retyped into the tool call. On a 401, get a new ticket.
   Commit message: `paper-watch: <date>, <n> reviewed (<k> medium+), <t> triaged`. The push triggers the Action, which records the ledger within a minute or two.
7. **Report.** The final message is short. List each HIGH and MEDIUM paper with its one-line use, then each signal in one line, give counts for the rest and for triage, and link the review file on GitHub.
   With nothing above LOW, no signals and no failed source, one line is enough. Mark papers that already had prior work, with the experiment or memory id, so a known paper is not presented as news.

## Profile for the subagents

The reader is an engineer who builds and runs:
- an LLM agent ("Muninn") with an external persistent memory (SQLite/Turso memories, FTS recall, boot context, skills) that delegates to cheaper subagents/models. He cares about model routing and cost, and already has a fast calibrated-probability `decide` tool for routing, triage and gating.
- retrieval and vector-quantization tooling: for new work he uses SAQ (arXiv 2509.12086), which needs 38 to 50% fewer bytes than remex, his older multi-bit library, at 0.9 recall@10 (the `pca-trellis-codec/` experiment in this repo: 104 bytes against 174 for 768-dimension vectors on 100,000 Quora questions, for a modified SAQ; 31 to 43% with only a bug fixed). A paper that claims fewer bytes or faster search than SAQ, or than RaBitQ, the method in FAISS that keeps 1 or more bits per dimension, at equal recall always gets a `signal` (defined below). He also has remax, a 1-bit library, and remax_kb, a search file that combines vectors and keywords. He also runs embeddings in the browser.
- custom WebGPU kernels for in-browser inference of small models (EmbeddingGemma), where weight bytes and download size matter.
- Claude Code tooling (hooks, skills, harness behaviour), client-side web apps, and Bluesky/ATProto tools.

He also has compute for small training runs: Colab (TPU/GPU), Kaggle (T4 x2, TPU v5e-8) and a GPU laptop his agent can run jobs on. A recipe that can be tested at small scale in one such session (a LoRA, a sub-1B model, a probe on open weights) counts as replicable; one that needs a cluster or a pretraining run does not.

He follows the thesis that a small reasoning model plus a large external knowledge base can stand in for a large model, and he works with cycling and fitness data from Strava.

Rate two things separately.
- `practical` means he could adopt, replicate or test it within weeks: a technique, a prompt pattern, or a released tool or model. HIGH: he should try it now, and it fits something he runs. MEDIUM: worth a test or a read in full. Pure theory and recipes that need large training budgets rate LOW or NONE.
- `signal` is one sentence naming a finding that bears on his work whatever the `practical` rating: a measured number that confirms or contradicts a design choice he has made, a result on a thread in the active-threads list you were given with this profile, or a failure mode his harness could hit. Name the thread or the decision. Leave it out when there is nothing specific; "relevant to agents" is not a signal.

## Subagent output format

```
### <rank>. <title> (<arxiv id>)
- what: one sentence on what the paper does
- read: full (which URL) / abstract / none (+ why)
- key numbers: the 1-3 numbers the rating rests on, with baselines
- code/weights: links stated in the paper / not stated
- practical: HIGH / MEDIUM / LOW / NONE
- signal: one sentence and the thread it bears on / none
- why: 1-3 sentences, concrete and skeptical
```
