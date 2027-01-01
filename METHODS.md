# Methods ledger — oaustegard/experiments

Portable methods, gotchas, and negative results extracted from the 40
experiments in this repo. Each entry names the experiment that produced it.
**Grep this file before starting a new experiment.**

Convention follows `ms13-campaign/NOGOS.md`, which is already this shape.

## Why this is one file and not forty

The tempting design is a `TECHNIQUES.md` inside each experiment. The repo's
own history argues against it: `te-bridges` repeated `phase-a-bridges`'
Cloudflare-gateway concurrency lesson from the adjacent directory, and
`recall-per-byte` re-derived an ITQ overfitting result that `remax#46` had
already documented. Co-location did not prevent rediscovery, because the
failure mode is not "I found the experiment but missed the reusable bit" —
it is "I never looked". One greppable file at the root is the smallest
thing that answers "has anyone here already hit this?"

## Adding to it

When an experiment ends, add any finding that would change what a *different*
experiment does. Three tests for whether it belongs:

- Would it save someone an hour, a rerun, or a wrong conclusion?
- Is it true outside the experiment that produced it?
- Is it findable by someone who does not know that experiment exists?

End a negative result with the change that would make it worth another try, such
as a new memory limit, model version or dataset size. For an idea rejected
because it needed 20 MB on a page limited to 16 MB:
`Reopen only if: the page may use more than 16 MB.` If an entry has no such line,
work out from its experiment's writeup what the result depended on.

If a finding is code rather than prose, put the code in `_lib/` (see below)
and leave a one-line pointer here.

---

## Cross-cutting principles

- **When several runs give the same answer against your answer key, run the input they name before scoring it as their mistake.**
  In `facts-only-semiformal`, a code edit was labelled "no change" because about 130,000 calls gave the same results before and after it. 10 of 12 Haiku
  runs said it did change something, and the inputs they named showed that it did. A second label was wrong in the same way. With both corrected, the lead of the skill
  under test over its shortened copy fell from 5 passes in 32 to 1. (`facts-only-semiformal/RESULTS.md`)
- **When comparing two versions of a skill, also run the scored tasks with no skill.** In the same experiment the full skill passed 42 of 64 and
  the shortened copy 39, and Haiku with neither passed 50. (`facts-only-semiformal/RESULTS.md`)
- **When every run fails a check in the same way, read a failing document before calling it a gap in the model or the
  prompt.** In `downskill-agent-skill`, a diagram grader took an arrow's label from the arrow running the opposite way, so it failed
  correct diagrams. The repeated failure looked like a missing rule in the skill. The grader had passed its
  one known-good answer per task, so that check did not catch it. Test a grader with several good answers written in different ways. (`downskill-agent-skill/RESULTS.md`)
- **Before saying an optimiser "discovered" a value, compare it with the centre of its search range, then fix it on a
  grid and optimise everything else.** In `raven-first-flight`, an evolutionary search over 14 flight settings settled near 4
  wingbeats a second, about what Pennycuick's 1996 formula gives for a raven. The range for that setting was centred on 4.5. With the wingbeat fixed anywhere from
  3 to 8, the cheapest flight cost at most 9% more, so energy had not chosen it. The cruising speed, which is an outcome and not a
  setting, came out between 13.7 and 15.3 m/s at every fixed wingbeat, so it does not depend on that range.
- **Score a simulator against the best single constant before reporting how well it matches.** The bird-flight simulator in
  `raven-first-flight` hit a raven's measured speed to 0.2%, yet over 27 bird species its median error was 24%, and one speed for every bird (14 m/s,
  fitted to the measurements) scored 14%. One matching case near the middle of a range says little.
- **Do not clip the score an evolutionary search ranks by.** If lower is better and everything worse than 3 is recorded as 3, all
  candidates past the limit tie and the search has no direction to move in (`raven-first-flight`: runs stalled at three of nine
  fixed wingbeats). Squash the score `c` with a function that keeps the order, such as `3c/(3+c)`.
- **A learned pruner is only as general as its labels: test it on a second domain against BM25 before calling it a
  technique.** The tool-output skimmer (0.809 AUC on its own data) ranked HotpotQA supporting facts at 0.564, near
  random, while BM25 with titles prefixed scored 0.881 and Provence 0.861. Retraining
  closed most of the gap: the same trainer with 6,000 SQuAD and HotpotQA paragraphs added scored 0.906 on HotpotQA
  and kept its tool-output AUC (0.827), but on unseen 2WikiMultihopQA it reached 0.776 against Provence's 0.836,
  and with SQuAD alone 0.673 on 2Wiki. One seed per arm. Train on the question shape you test. (`skimmer-vs-provence/RESULTS.md` Findings 1-5)
- **To find where a document supports a sentence of its own summary, use BM25, not a question-trained relevance
  model.** With each arXiv abstract sentence as the query, a blind model judge rated BM25's top sentence as full
  support 61% of the time and the 17M skimmer's (trained on questions) 31%; fusing the two rankings gave 51%. One
  model, one judge, 120 claims; Provence was not tried on this task. (`abstract-coverage/RESULTS.md` Finding 1)
- **On papers, the opening is the baseline any sentence picker must beat, and it rarely loses.** Covering the
  abstract (ROUGE-2 at 250-1,000 words), only Provence with five fixed questions beat the first sentences, by 0.028
  at 250 words; a 17M skimmer, BM25, and extracts that start with the opening and fill the rest by question tied or
  lost. `ccdv/arxiv-summarization` keeps the abstract out of the article, so the opening's strength is not a leak.
  (`abstract-coverage/RESULTS.md` Findings 3-6)
- **Provence runs without `trust_remote_code`.** It is a stock DebertaV2Model, a ContextPooler, a 1-output ranking
  head and a 2-way token head; load them by name from `model.safetensors` and use `DebertaV2TokenizerFast`
  directly (`AutoTokenizer` asks to run remote code because of `auto_map`). Reproduces the model card example.
  (`skimmer-vs-provence/run/provence.py`)
- **A tool-output cap tested on a small fixture never fires: the agent truncates for itself.** A Sonnet agent fixing a
  one-bug repo always ran `pytest -q 2>&1 | tail -30`, so no tool output passed 2,404 characters and a 7,000-character
  tool-output cap (about the 2,000 tokens HarnessTax, arXiv 2612.05657, used) cut nothing in the 10 runs where a cap or the skimmer could have cut (5 runs each). Log raw output sizes in a pilot and confirm the
  policy fires before comparing arms. (`tool-output-skimmer-agent-pilot/RESULTS.md` Finding 2)
- **Set the task difficulty on a dev split before comparing methods, or every arm scores 100%.** Inkling 2 Mini answered "which candidate meets all the
  requirements" correctly in 100% of samples at 17K tokens when the requirements were stated as sentences, however many (4 or 8) and however many decoys. It
  dropped to 90.6% and then 68.0% only when each candidate's facts were scattered across the document (8 then 12 candidates, 48 then 96 facts). Pick the
  lowest level with clear headroom, on dev, before the registered run. (`inkling-fact-forwarding/RESULTS.md` Finding 6)
- **A strategy comparison is only as good as each arm's answer prompt; read tokens per answer lane before the registered run.** With an answer prompt that was
  developed for one arm only, 42 of 60 forwarding lanes answered in under 60 tokens with no reasoning, and that arm scored 26.7% against 80.0% for the baseline on 15
  tasks. One shared answer format (profile each candidate, then name the match, then `ANSWER:`) for every arm removed it. Check the share of lanes under a few
  tokens and the share hitting the cap on dev. (`inkling-fact-forwarding/RESULTS.md` Finding 4)
- **Estimate vote@n by averaging over random n-subsets of the samples, not by taking the first n.** On 79 tasks lane 0 scored 75.9% against 64.5% for the other 15
  lanes, by chance, and `vote@2` built from lanes 0 and 1 inflated the equal-budget baseline. Average pass@n in closed form (1 - C(m-k, n) / C(m, n)) and
  vote@n over seeded random subsets, and report first-n beside it. (`inkling-fact-forwarding/score.py`)
- **A benchmark from another session can cut GPU decode tenfold while using almost no CPU, so a CPU threshold misses it.** Decode fell from 105 to 10-13 tok/s
  while a `llama-bench` from a neighbouring project ran. Detect by process name (benchmarks flagged always, servers only when busy), check before every
  timed call, and skip shell wrappers whose command line merely mentions the name. (`inkling-fact-forwarding/tooling/inkling_batch_mcp.py`)
- **Min-over-k of noisy similarity scores is an order statistic — null it with
  random probes before believing it.** `bts-coordinates` ranked a cross-field
  target 5th of 1101 using the single best of 12 LLM-named semantic axes, and
  read that as evidence the naming step exposed a real direction. Twelve titles
  drawn at random from the same pool, used as axes, land the target in the top
  10 about half the time (median best-of-12 = 10, best draw 2, over 20 draws).
  The real axes' 5 sits near the 20th percentile of that distribution. Taking a
  min or max over k probes buys roughly k tries at the tail, and with k = 12
  over 1100 documents that alone reaches the top 1%. The null costs one cached
  embedding pass and no LLM calls. Run it on any best-of-k, max-over-k, or
  any-probe-hits metric. (`bts-coordinates/null_control.py`, `RESULTS.md`)

- **A long query text is a worse dense probe against short documents than
  averaging random short documents is.** In `bts-coordinates`, a 1300-character
  problem statement embedded against 1101 paper titles ranked its target 496th;
  the mean of 12 *random* titles used as probes ranked it 303rd. Any claim of
  the form "dense retrieval fails on this task" needs a length-matched probe
  before it means anything about semantics rather than about the asymmetry
  between a paragraph and an eight-word string. This blocked a cleaner reading
  of our own published claim that bridges are not near their endpoints in
  embedding space: the experiment could not separate the two. (`bts-coordinates`)

- **Paraphrase the target before believing a single-target retrieval number.**
  Replacing only the target document's title with a meaning-preserving
  paraphrase, holding pool, query, axes and encoder fixed, moved its rank by up
  to 383 places and moved reads-to-hit from 1 to never — larger than every
  effect the experiment was built to measure. Three paraphrases cost one
  subagent call. Without them the first pass would have shipped a mechanism
  claim built on one wording of one title. (`bts-coordinates/run_B_and_control.py`)

- **Re-probe an inherited infrastructure conclusion before building around it.**
  `claude-workspace` PR #180 killed the prior-art-probe in July 2026 because
  arXiv keyword search failed all six queries attempted. It works now, and a
  blind query from that same killed run returns the target at rank 77. In the
  same session, HuggingFace weight downloads — recorded as blocked in memory
  `6b190772` — returned 206 from `us.aws.cdn.hf.co` in the CCotw container.
  Two of five inherited constraints were stale. A kill that was correct on its
  evidence does not stay correct. (`bts-coordinates/RESULTS.md`, infra table)

- **Retrieval depth is a likelier cause of a missing target than query quality.**
  The first pool for the `bts-coordinates` P2 case missed its target and looked
  like a failure of the blind term hypotheses. The target sat at rank 77 of a
  query that was already in the blind set; the per-query cap was 40. Check the
  cap before rewriting the queries, because rewriting queries until the target
  appears is how the answer leaks into the corpus. (`bts-coordinates/fetch_corpus.py`)

- **A 34-row eval can report the opposite sign of a real effect — grow the eval
  before you believe the direction, not after.** The retriever `nl2sh-dense`
  recommends raises gold-in-sources on both halves of its eval (0.235 -> 0.382
  on the original 34 rows, 0.269 -> 0.400 on 130 new ones) and moves end-to-end
  routing in opposite directions on the two: **0.206 -> 0.147** on the old rows,
  **0.108 -> 0.169** on the new. Two queries flipping is 0.059 at n=34. Had the
  session kept the inherited eval, its headline would have been that better
  retrieval makes the system worse, with a plausible mechanism available to
  explain it. Extending it cost about 25 minutes: 149 more rows sampled from the
  corpus that eval already used, natural language written by the same model
  through the same prompt. When an eval is small enough that one query is worth
  0.03, treat "extend the eval" as the first experiment, not as diligence after
  the result. (`nl2sh-dense/sample_cyber.py`, `RESULTS.md`)

- **A cached matrix whose encode settings are not recorded is not reusable, no
  matter how exactly its shape and provenance match.** `ttt-embed-quantized`
  needed SciFact under jina-v5-nano; `rotation-decorrelation` already had a
  `jina_scifact_corpus.npy` — same corpus, same embedder, cached in a
  `claude-container-layers` release. It was declined and the 15-minute encode
  paid anyway, because nothing anywhere recorded its `dim` / `max_length` /
  prefix / pooling. The trap is that reuse would have *looked* fine: had it been
  256-dim, every shape, dtype and norm check would have passed and the
  incomparability would have been permanently silent. **"Prior art exists" and
  "prior art is usable" are different findings, and the second one needs
  recorded settings, not a matching filename.** Corollary for producers: an
  embedding artifact ships its full encode configuration next to it or it is
  write-only — `ttt-embed-quantized/data/meta.json` carries encoder repo,
  release tag, asset SHA256, dim, max_length, pooling rule, prefixes and text
  template for exactly this reason. (`ttt-embed-quantized/RESULTS.md`,
  `ERRORS.md`)
- **When the deliverable's job is to be *comparable*, pin the superseded
  artifact on purpose.** `ttt-embed-quantized` encoded with
  jina-v5-nano-mirror's `model.q4.onnx` while both that mirror's
  `PERFORMANCE.md` and this file's own "hand-rolled q4 is dominated by the
  official one" entry say the authors' upstream q4 is smaller *and* more
  faithful. Substituting the better encoder would have silently voided the
  premise — that the 2026-07-08 codec eval's fidelity numbers carry over —
  because comparability constrains **weights**, not just hyperparameters. The
  general rule: "use the better tool" and "match the prior run" are in genuine
  tension, the prior run wins whenever the output feeds a comparison, and the
  decision gets written down rather than made implicitly by whoever reads the
  model card last. (`ttt-embed-quantized/RESULTS.md`)
- **A quantization ladder measured on one corpus does not transfer by
  assumption — but on this pair it did, and got *stronger* on the harder task.**
  The byte/quality ladder here was first run on 179 blog chunks by
  self-retrieval, where remex 1-bit @48 B vs Matryoshka d=64 @256 B was
  directionally right but **not significant** (p=0.169). Re-run over 11,380
  scikit-learn AST chunks and scored on a real NL->file task (n=59), the same
  comparison is **+0.087, 12 wins to 3, p=0.035** — supported. Two things
  generalize: **quantize wide rather than truncate narrow** held on both
  distributions, and **2-bit at 96 B is statistically indistinguishable from an
  uncompressed 1536 B vector** on both. One caveat that only the code run
  exposed: **1-bit is not free** — it loses to full fp32 by a real margin
  (0 wins to 8, p=0.008), so the sweet spot is 2-bit, not 1-bit.
  (`bekko-embedding-bench/RESULTS.md`)
- **A retrieval sidecar for a *code repo* should not carry the corpus text — the
  working tree already is the corpus.** Storing `(path, start-line)` pointers
  instead of chunk bodies took the non-vector half of a scikit-learn index from
  **11.3 MB to 0.04 MB gzipped**, making a whole sidecar **0.56 MB at 1-bit /
  1.08 MB at 2-bit against a 14.1 MB source tree (4.0% / 7.7%)**. Staleness is
  also a non-issue if updates are incremental: measured churn over 197
  code-touching sklearn commits is **median 2 files / mean 3.9 / p90 7**, at
  ~16.9 chunks per file, so a median commit invalidates ~34 chunks — **1.9 s** to
  re-encode with a small model against ~10 min for a full rebuild. Requires a
  mutable index format (`.kb` v1 is immutable; v2 `.kbi`/`.kbc` has tombstones).
  The binding constraint is **not** size or freshness — it is that the dense arm
  only ties `rg`, so build it as a fusion partner, not a replacement.
  (`bekko-embedding-bench/RESULTS.md`)
These were each surfaced independently by separate surveys of disjoint
experiment sets — convergence is the evidence they generalize.

### 1. Verify with a deliberately disjoint code path, not a second implementation

Two independent implementations agree on a false result when they share a
modelling assumption. Vary the assumption and the author, not just the code.

- `ms13-campaign/NOGOS.md` NG-7 — two independently written verifiers both
  assumed a declared path menu instead of the full path set, and jointly
  certified a false counterexample.
- `discrepancy/verify_certificates.py` — reloads only raw stored witnesses and
  recomputes via brute-force `Fraction` enumeration, sharing nothing with the
  search engine; non-zero exit on mismatch. Same convention in `woodall/`.
- `te-bridges` stage 8 — a separately-prompted Opus pass re-verifies each
  claimed "bridge" against source text, deliberately not a re-run of the same
  prompt.
- `optimizing-skills-retro/VALIDATION.md` — ≥2 independent authors when the
  artifact under test is itself agent-compiled, to avoid author-variance
  confound.

**Use when:** any harness where a search proposes and a checker disposes.

### 2. Two-sided calibration gates

A verifier must both find a known-bad instance *and* certify a known-good one
clean. One-sided "found nothing" tests hide inverted signs.

- `ms13-campaign/NOGOS.md` NG-11 (GATE 5) — caught an inverted big-M polarity
  bug and a flipped epsilon sign that would have returned "no counterexample"
  everywhere.
- `optimizing-skills-retro` — the check set must include the failure that
  motivated the edit (held-in), plus a regression guard (held-out).

**Two-sided is necessary, not sufficient — measure the known-bad's *reach*.**
`remex-vs-higgs-ablation/calibrate.py` was two-sided by this principle's own
standard and still had three checks that could not fail. Its single known-bad
(an under-trained grid) exercised exactly one of eight checks; the check axis C
actually rested on *accepted* the same bad grid. Audited with the `gating`
skill's procedure (`audit.py` in that directory):

- **A relative check has no anchor.** "RHT's incoherence is within 25% of
  Haar's" passes when *both* rotations are replaced by the identity — the
  worst possible incoherence — because nothing compares either to an absolute
  reference. Shared failure modes are exactly what a relative check cannot see,
  and two arms of one factorial share almost everything. Fix: bracket against a
  reference computed by a path that touches neither arm.
- **A fallback candidate can make an assertion true by construction.** Adding
  the scalar product grid as a training candidate — itself a good fix, for a
  real bug — made "the vector grid beats the scalar grid" nearly tautological:
  a vector arm doing no vector quantization degrades to the fallback and lands
  on the right side of the inequality by sampling noise. An inequality with no
  stated margin cannot distinguish "worked" from "did nothing." Fix: require a
  margin derived from measured noise (a *paired* estimator, so the shared
  fluctuation cancels), against the degenerate baseline rather than a
  differently-computed one.
- **State the anchor's range, then check past it.** Max (1960) stops at 5 bits;
  the sweep runs to 8. Beyond the table there was no assertion at all, only a
  printed note — and since the scalar MSE is the vector arm's threshold, an
  inflated value *loosens* the check downstream. Fix: Panter–Dite
  (2.7207·2⁻²ᵇ) as a hard upper bracket at the unanchored rates.

**Score the artifact, and also run the code that produces it.** Mutation
testing (`gating/scripts/mutate.py`, 91 mutants over that experiment's two core
modules) found the gate scored codebook *contents* — the MSE of a point set —
but never invoked the *encoder*. Mutating the decision boundaries, the
nearest-neighbour k, and the axis-B norm-mode branch all left it green, and
those functions run on every vector of every corpus. Cheap fixes with real
anchors: idempotence (`Q(Q(x)) == Q(x)`), membership (every output is a
codepoint), and the encoder attaining the point set's own distortion. Two
further survivors were tautologies *in the rebuilt gate* — payload bytes
compared between two arms computed by the same expression, and a `total` field
nothing read. Kills verified individually and permanently in
`remex-vs-higgs-ablation/verify_kills.py`; equivalent mutants are listed there
with the reason each is unobservable, because an unexplained survivor and an
equivalent mutant look identical in a report.

**A statistical margin is not a practical floor, and a paired one gets weaker
the closer the comparison is.** Replacing a bare inequality with "must beat the
baseline by 3 standard errors of a paired estimator" is the right move against
sampling noise, and it is still not a floor: the paired se *shrinks* as the two
things converge, so an arm with a real-but-worthless advantage clears it easily.
Measured in `remex-vs-higgs-ablation`: a product grid perturbed by N(0, 1e-3)
gains +0.0001 dB against a 3-se margin of 1.2e-06 and is accepted, while the
real grids gain 0.35–1.41 dB. "Significant" and "worth having" are different
assertions and need different thresholds — the second one has to come from an
anchor (there, a published E8-ball codebook), not from the estimator.

**Validate a known-bad at the configuration it will run in.** The same
experiment's zero-gain known-bad was built from one Lloyd iteration to avoid a
degenerate zero standard error. It passed in the fast configuration (m=2,
K=16) and failed at full size, because at m=8 with K=65536 a single iteration
relocates ~63,000 empty-cell codepoints toward the mode and earns a genuine
+0.10 dB — it was not a zero-gain arm at all. A known-bad that is only bad at
small scale certifies nothing at large scale.

**Ship a sub-5-minute re-verification fixture, and make it check the prose
against the artifacts.** The expensive parts of an experiment (corpora, trained
models, sweeps) are hours and are usually gitignored, so nobody rebuilds them to
check a one-line edit — which means the writeup and the data drift apart
silently. `remex-vs-higgs-ablation/recheck.py` is the shape: artifact integrity,
then the headline numbers **recomputed from the stored results by a path that
does not import the summariser**, compared against the numbers parsed out of the
prose; then internal consistency of the gate log against the counts the prose
quotes; then the fast gate and a sample of pinned mutants. 90 seconds. Two of
that experiment's logged errors were prose disagreeing with artifacts it
described, and no amount of re-running the science would have found them — the
numbers were right and the sentences about them were wrong. State plainly what
the fixture does *not* cover, which is normally the science itself.

**Keep an `ERRORS.md` per experiment: what was wrong, how it was caught, which
direction it pushed the conclusion.** The base rate is the most useful
calibration number about a body of work and the one nobody records; without it
the only options are "trust the writeup" and "trust nothing." Direction is the
column to read — an error that makes a check more permissive, or a result look
stronger, is far more dangerous than one that makes it look weaker, because the
second announces itself the moment someone tries to use the result.
`remex-vs-higgs-ablation/ERRORS.md` logs 23 errors across three runs, 7 of them
in the flattering direction, and records three things worth generalising: **an
estimate of one's own error count made an hour later was wrong** (seven, versus
eight counted); **not one of the twenty-three was caught by reading code
carefully** — every one came from executing something, comparing two artifacts,
or an outside party; and **a correction that lands in one paragraph is not a
correction** — run 3 #1 found a claim still standing in the reproduction
instructions that run 2 had already logged, diagnosed, and fixed elsewhere in
the same file. Buy execution and comparison, not care. Append, never tidy;
a cleaned log loses the base rate, which is the only thing it is for.

**Register anchors with their covered range, in one place.** See `ANCHORS.md`.
The failure it prevents is specific: Max (1960)'s quantizer table stops at 5
bits, the sweep ran to 8, and for two runs nothing checked past the end of the
table — where a 16%-high value sat, in the direction that *loosened* the check
downstream of it. The gap was discoverable at any moment by writing the range
next to the constant, and nobody did because there was nowhere to write it. Add
a row when you use a constant, not when you audit.

**A gate that does not block is a report.** That experiment's first run listed
the gate as step 3 of a documented command sequence, so nothing stopped the
sweep from running with it red or unrun. `run_ablation.py` now invokes it and
aborts on non-zero exit — including exit 2, INCONCLUSIVE, which the `gating`
harness returns when a gate registers no known-bad or states no coverage limit.

### 2a. Fail-first branching before you call an exact B&B compute-bound

`ms13-k4`: the `ms13-campaign` exact rational branch-and-bound (a
disjunction of `(row, side)` options per rounding, one exact LP per node)
had not finished the first `k = 4` type after 50,000 nodes and 900,000 LPs
in lexicographic rounding order. Choosing the next rounding as the one with
the fewest options still satisfied at the parent LP's optimum point proved
the same type in 909 nodes and 5 s, all 14 types in ~400 s, and re-proved
the campaign's `k = 3` theorem in 82 and 122 nodes against 15,975 and 14,440.
Ordering cannot change the answer of an exhaustive search, so this is free
soundness-wise. Try it before sizing a run as a no-go.

### 2b. Replace a tree census with its split system (Buneman)

`ms13-k4`: the campaign enumerated trees on up to 14 nodes with marked
endpoints (NG-14: ~2,070 h at `k = 4`). Every row is a split of the `2k`
endpoints; compatible split systems are exactly trees; refining a tree by
moving labels to pendant leaves keeps every split and adds trivial ones. If
the objective is monotone in the row-set, only binary trees with labels at
leaves matter: unrooted shapes × perfect pairings of the leaves (4 × 105 at
`k = 4`, 11 × 945 at `k = 5`). Validate by reproducing a smaller case the
old census closed (here `k = 3`: two maximal 6-row types, identical).

### 3. Fit and evaluate on the same corpus and learned methods look better than they are

- `recall-per-byte/RESULTS.md` — ITQ's apparent win over parameter-free random
  rotation reversed under a transfer split. **This experiment re-derived a
  mistake `remax#46` had already found and documented.**
- `rotation-decorrelation/RESULTS.md` — in-corpus vs transfer protocol split as
  a direct overfit measurement; parameter-free methods show zero gap by
  construction.
- `haiku-assessment/RESULTS.md` — held-out probes for prompt edits.

**Use when:** evaluating any learned transform — PCA, whitening, learned
hashing, PQ codebooks, pruning masks, or a prompt.

### 4. Score against your own uncompressed reference, not human labels

Human qrels conflate "is the base method good" with "did my approximation
damage it", and saturate.

- `jina-remex-vs-remax/score_fidelity.py` — recall@k vs fp32-kNN, per-query
  Spearman ρ, reconstruction cosine. Never touches labels. **Portable code.**

**Score the candidate under the same metric as the reference.** Scoring
`q @ x̂` against a cosine reference without dividing by `‖x̂‖` mixes the
angular question with a reconstruction-norm question, and does it *unevenly
across codecs*: a 1-bit code has constant reconstruction norm by construction
and pays no norm penalty at all, while a multi-bit code carries real norm
error. In `remex-vs-higgs-ablation` this manufactured a false low-rate
reversal (0.663 → 0.689 once renormalised). The same pattern was present in
`score_fidelity.py` above; both are fixed as of 2026-08-01. The failure is
invisible at high bit widths and grows as the codebook coarsens, so it
survives exactly the sanity checks people run.
- `kb-k-sweep/sweep.py::topk_float`/`recall_at_k` — float-cosine top-k as
  ground truth, self-excluded. ~10 lines, numpy only. **Portable code.**

### 5. Do the arithmetic before spending the compute

- `ms13-campaign/NOGOS.md` NG-14 — counted census size × canonicalization cost ×
  measured rate for k=4, concluded ~2,070 h, never launched it.
- `erdos-gyarfas/README.md` — `nauty-geng` + filter ran at 145 graphs/sec;
  `snarkhunter`, which constructs cubic graphs directly, ran the same pipeline
  at 385,000/sec. **2,600×.** Check for a specialised generator before writing
  a filter over a general one.

### 6. A plausible speed-hack filter can silently exclude the target

- `erdos-gyarfas/README.md` — restricting to girth ≥ 5 shrank the order-26
  search 60-fold and returned nothing; all 27 actual extremal graphs have
  girth 3. Before adding a structural pre-filter for speed, check explicitly
  that it cannot exclude the object class you want.

### 7. Checkpoint every stage — runs get reaped

- `phase-a-bridges`, `te-bridges` — numbered idempotent stage scripts, each
  reading the prior stage's JSON and writing its own atomically
  (tmp-then-rename), safe to re-run.
- **Validate a negative set with the positives' own nearest neighbours before
  reporting an AUC.** `msd-context-classifier` round 3: bibliography positives
  vs 20 hand-written topic queries scored AUC 0.98; vs PubMed's "similar
  articles" of each positive 0.82; the uncurated population vs its neighbours
  0.75; nonlinear classifiers on the same vectors all lower. A query-built
  negative set measures how well the classifier separates your queries from
  your positives. PubMed elink `neighbor_score` gives the hard set for free;
  PMC full-text search gives the label-noise rate of any negative set (0.5–1.7%
  here). (`msd-context-classifier/RESULTS-paper.md` checks 1 and 5, ERRORS #13)
- **Before designing a vocabulary-bound task, measure how often the vocabulary
  is in the input.** `msd-context-classifier` round 3: 11% of MSD's own
  bibliography names the platform in title + abstract (predicted 30–60%), so
  an abstract-level "does this paper use MSD" filter is topic recognition, and
  a domain-adapted encoder that knows the platform's terms scores the same
  AUC (0.98) as the stock one. Compute the cue rate on the positives first;
  it decides whether adaptation, a regex, or full text is the lever.
  (`msd-context-classifier/RESULTS-paper.md`, ERRORS.md #9)
- **A delegate brief that allows "launch it in the background" produces an
  untracked process that dies with the container.** Twice in one session, both
  workers ran their long job under plain background bash despite a
  checkpoint-and-resume instruction. Brief the worker to write the script and
  hand back; the parent launches it as `Bash run_in_background:true`.
  (`msd-context-classifier/ERRORS.md` #2, #12)
- **Token-level masked-LM loss cannot see a vocabulary gap; mask whole terms.**
  `msd-context-classifier` round 2: under 15% random masking, domain-term tokens
  were *easier* than ordinary tokens for every stock encoder (ettin-150m CE 1.24
  vs 1.60) because one masked piece of `IL-6` is predicted from the other two.
  Masking every piece of a term at once and scoring exact recovery showed the
  gap (0.32 vs 0.39 on ordinary words for ettin-32m) and the adaptation (0.32 →
  0.83 after two epochs with whole-term masking). Score one target per pass or
  keep co-listed terms apart; report a per-type table from the same counters
  the aggregate uses (ERRORS.md #5). (`msd-context-classifier/mlm_ppl.py`)
- **A new BPE vocabulary cannot merge across what the pre-tokenizer splits.** ModernBERT/Ettin (and GPT-2-style) byte-level pre-tokenization separates letters, digits and hyphens first, so `GLP-1`, `IL-6`, `SARS-CoV-2` stay 3-5 pieces under any retrained vocab: a 50K PubMed BPE saved 8% of tokens, the same budget with whitespace-only splitting 21%. Decide the pre-tokenizer before the vocab size. BioClinical-ModernBERT and Clinical_ModernBERT reuse the stock tokenizer. (`lifesci-vocab-probe/RESULTS.md`)
- **Continued MLM pretraining teaches vocabulary and produces neither an
  embedding nor a better classifier.** Whole-term recovery +51 points; mean-
  pooled retrieval at chance before and after over 3,028 docs while gte-small,
  with a worse tokenizer, scores 0.96 recall@10; classifiers within two points
  of stock. Vocabulary expansion (300 tokens, mean-of-pieces init) is a length
  optimisation (−5% tokens/page), not a knowledge one. The objective decides
  what the model can do; adapt the vocabulary inside the objective you will
  deploy. (`msd-context-classifier/RESULTS-vocab.md`)
- **A site-section classifier trained on pages routes questions to the FAQ
  section.** `msd-context-classifier`: four fine-tuned encoders and a frozen
  probe at 0.91–0.96 page accuracy sent 65–76% of question-shaped inputs to
  `support`, the one section whose pages are questions. Page-fitted temperature
  and abstention thresholds were void on questions (realized error 0.59–0.77 at
  the dev-chosen threshold). 140 questions beat 617 pages by 53 macro-F1 points
  on the question task and adding the pages back cost 12. Train, calibrate and
  threshold on the distribution you will classify; a free corpus in the wrong
  shape is worse than a one-sentence label description (0.51 zero-shot by
  cosine). (`msd-context-classifier/RESULTS.md`, `ERRORS.md`)
- **Unweighted cross-entropy at 14:1 imbalance on ~600 rows leaves the small
  classes at 0.00 F1 after three epochs; a logistic regression on the same
  frozen features does not.** Run `class_weight='balanced'` / inverse-frequency
  loss weights before concluding that fine-tuning lost to a probe.
  (`msd-context-classifier/ERRORS.md` #3)
- **A shipped encoder ONNX export usually ends in the masked-LM vocab head;
  cut it before timing a classifier backbone.** `answerdotai/ModernBERT-*`,
  `onnx-community/{ettin,mmBERT}-*` `model_int8.onnx` / `model_quantized.onnx`
  all output `[b, s, vocab]`. At 512 tokens on 4 vCPU the head is 38% of
  ModernBERT-base's time and 3x for mmBERT-small (256k vocab). Check the output
  shape first; `encoder-platform-survey/cut_heads.py` truncates the graph at the
  final norm and keeps the quantized weights. `onnx-community` files also name
  their external-data sidecar by original basename, so keep the filename.
  (`encoder-platform-survey/ERRORS.md`)
- `q4-official-vs-ours`, `jina-int8-remax_kb` — CCotw silently reaps
  long-running background jobs on idle; multi-minute embedding runs must
  checkpoint to memmap/`.npz` mid-run.

- **Before reporting a ratio between a marginal cost and a price, compute the
  marginal cost's share of total cost — otherwise the ratio is true and decides
  nothing.** `luna-onprem-tco` was asked to compare the electricity cost of
  local inference against an API's per-token price, computed it carefully
  (electricity is **57×** cheaper per million input tokens), and the answer was
  useless: electricity is **3%** of the cost of owning the hardware. What
  actually decides on-prem-vs-API is a **capacity floor** — matching a closed
  model's capability forces a specific open model, whose weights force a
  minimum GPU count, whose capex you pay at 5% utilisation exactly as at 85%.
  The tell was present in the first pass and printed as a footnote *underneath*
  the headline it invalidated ("electricity is 15.7% of hardware TCO"). Generic
  form: **a per-unit comparison is only a decision input when the unit cost is
  a large share of total cost; otherwise report the share first and the ratio
  second, or not at all.** Same shape as `account-routing-tier`'s "cost the
  baseline before optimizing against it", one level up — there the error was
  optimising a cheap path, here it was *measuring* one.
  **What replaces the ratio is duty cycle**: run the same model at two scales
  and it answers oppositely for the same reason. An 800-seat fleet loses by
  2.7× because a $450 k node is bought whole and filled 17%; a single $6,000
  RTX 5090 *wins* above ~4 h/day of flat-out generation. Neither turns on
  $/token. Both turn on what fraction of a fixed capacity is used — so the
  question to ask a buy-vs-rent proposal is "what duty cycle", not "what does
  a token cost". And define the duty cycle in the unit that bills: **hours of
  flat-out generation, not hours the tool is open.** Interactive chat emits
  tokens ~5–10% of wall-clock time, so "I use it 4 hours a day" is off by an
  order of magnitude from "4 hours of generation", and it is off in the
  direction that justifies the purchase.
  (`luna-onprem-tco/RESULTS.md`, `ERRORS.md` "the framing error")

- **Any model that compares "buy capacity" against "rent per unit" must reject
  configurations that cannot serve the load, structurally — every instance of
  that error flatters buying.** `luna-onprem-tco/model.py` cheerfully returned
  `verdict: self-host` at **845% peak utilisation**, comparing one node's cost
  against a token bill that needs nine. It is not a caveat, it is a missing
  constraint: `nodes = max(1, ceil(peak_utilisation))`, with capex *and*
  throughput-derived capacity both scaling on it. Two properties make this
  class dangerous — it is invisible in aggregate annual figures (which balance
  fine), and it is **one-directional**, so it never shows up as an implausible
  result in the direction you are watching for. Assert `per-node peak ≤ 100%`
  in the checker, not in prose. The sibling error in the same file: applying a
  *serving* power floor (idle + 35% of the load delta, correct for a lightly
  loaded GPU) to genuinely **parked** hours, inflating annual kWh 35% on a box
  that is parked three-quarters of the year. (`luna-onprem-tco/ERRORS.md` #3–4)

- **Check a quoted tok/s against the decode roofline before building anything
  on it: `bandwidth / weight_bytes` is a hard single-stream ceiling.** A dense
  model reads every weight once per output token, so no amount of tuning beats
  bandwidth ÷ bytes — only a different decoding scheme (multi-token prediction,
  speculative decoding) or batching. Qwen3.8-27B at ~4.25 effective bits is
  14.8 GB against an RTX 5090's 1,792 GB/s: **121 tok/s at 100% MBU, ~97 at a
  realistic 80%**. A quoted "180–200 TPS" is therefore **1.56× the hard
  ceiling** — true, but only via MTP, speculation or concurrency, which is a
  materially different claim from what the bare number implies. The check is
  one division and it tells you *which mechanism* you are being quoted.
  Corollary for the same box: **prefill and decode contend for one GPU**, so
  sustained output is `1/(1/decode + fresh_ratio/prefill)`, not the decode rate.
  With prefix caching, `fresh_ratio = (1 − hit_rate) × billed_ratio` — the local
  mirror of the API's cache reads. On a 5090 that turned 190 tok/s into 123–167
  depending on input intensity. (`luna-onprem-tco/hourly.py`, `ERRORS.md` #5–6)

- **Prompt caching has a break-even hit rate, and below it caching costs more
  than re-sending.** Providers that price cache *writes* above uncached input
  make this non-obvious. Luna: input $0.20/M, cached read $0.02/M, cache write
  **$0.25/M** (1.25×). Effective price is `h·0.02 + (1−h)·0.25`, which crosses
  plain input at **h = (0.25 − 0.20)/(0.25 − 0.02) = 21.7%**. Any workload with
  a lower reuse rate — one-shot bulk generation, high-cardinality prompts —
  should have caching *off*. Compute the crossing from the provider's own three
  numbers rather than assuming caching is free money; the general form is
  `h* = (write − input)/(write − read)`.
  (`luna-onprem-tco/params.json:api_prices`, `hourly.py::cache_breakeven_hit_rate`)

- **Rack-scale MoE inference benchmarks do not transfer to single nodes —
  decode is off by ~6×, prefill by almost nothing.** Measured on DeepSeek V4
  Pro (1.6 T, 49 B active): a GB200 NVL72 rack does **6,644 tok/s/GPU** decode
  where an 8×B200 node does **976** at the same interactivity, because MoE
  decode is all-to-all bound and scales with NVLink-domain size. In energy
  terms that is **$0.014 vs $0.083 per million output tokens** on identical
  GPUs at the same electricity price. Prefill, being compute-bound, is
  effectively flat between them (**$0.0035 vs $0.0030/M** — the small node is
  *better*, on PUE alone). So: **quote rack numbers for rack deployments only;
  a single node is a fine prefill engine and a poor decode engine**, and anyone
  sizing on-prem inference from published rack benchmarks will overestimate
  decode economics by most of a decimal order.
  (`luna-onprem-tco/params.json:hardware`, `RESULTS.md`)

### 9. Property-test a library at shapes its own suite never uses, and split the hunt by area

remex's ~600 tests all passed while the two `.npz` writers disagreed whenever
`d * bits` is not a multiple of 8: no test loaded one class's file with the
other at such a width, so cross-class reads were silently wrong. Generating small odd `d` found it at once.
Four agents, one per area (search paths, containers, stateful caches, encode),
produced 68 failing regression cases covering 21 distinct defects, and three of
the four found the same warm-cache guard bypass independently, which is a
useful confidence signal. Practicalities: tell each agent to wait on long runs
with a background job and its completion notice, never a `sleep` loop (three of
four were stopped by an auto-mode denial for one); expect Sonnet agents doing
this to cost ~450k tokens each; and reproduce every finding yourself before
fixing, since agents mark their own ambiguity well but not always their
harness bugs. (`remex-proptest/RESULTS.md`)

**Use when:** a library with a passing suite whose inputs cluster on a few
shapes or settings.

### 8. A property suite that finds nothing is first a coverage question; plant a bug to find out

Before reading a quiet run as "correct", plant a plausible defect (drop a file
from a walk, skip a normalisation step, omit a cache invalidation) and check that
the suite goes red, then revert. Also count what the generator actually produced:
use small key and name pools so operations collide, and record events (k < N,
documents with nonzero scores, overwrites) with Hypothesis `event()` and
`--hypothesis-show-statistics`. In `bm25-proptest`, a 4-name pool with an
8-word vocabulary reached a stale cache in 4 steps; both planted mutants were
caught on the first example. The suite also rejected a plausible first fix
(returning `[]` for an empty vocabulary) that a hand-written regression accepted.
Hash file *content*, not `(size, mtime)`, for a cache key over files: a
same-size edit within one coarse mtime tick keeps the key unchanged.
(`bm25-proptest/RESULTS.md`)

**Use when:** testing a cache, index or other derived state with Hypothesis
`RuleBasedStateMachine` or proptest.

---

- **A prompt comparison run zero-shot can be decided by output *shape* rather
  than by the framing you meant to test — anchor the output slot in every
  condition before reading the result.** `nl2sh-instantiate` asked Gemma 3 270M
  to substitute literals into a documented example instead of generating a
  command freely, and the substitution prompt lost 0.146 to 0.500 on routing.
  It was not losing at substitution: on **0.774 of rows** it answered in the
  shape of the source lines it had just been shown — `- go — Go to my home
  directory`, bullet and em-dash included — which the scorer reads as the
  utility `-`. Appending a bare `Command:` cue to *both* conditions separates
  the two questions. One epoch of fine-tuning erases the imitation completely
  (0.774 -> 0.000), which is the same shape as `nl2sh-retrieval`'s 0.026 ->
  0.706 and `monad-bsky`'s 0.000 -> 0.481: **a zero-shot format failure in a
  small instruct model is weak evidence about the task and strong evidence
  about the output slot.** (`nl2sh-instantiate/prompts.py`, `score.py`)
- **When two arms tie on your headline metric, check whether they separate on
  the failure mode — the tie may be the less interesting half of the result.**
  Fine-tuned under either prompt, the two arms route identically (23 wins to
  20, p = 0.76). They separate on degeneracy: token-repeat loops fall
  **0.183 -> 0.049** and *usable* — routes correctly **and** is not a loop —
  goes 31 to 16, p = 0.040. `nl2sh-selfhist/MODELS.md` had named degeneracy the
  real ceiling after `repetition_penalty=1.3` bought a comparable reduction at
  a cost of 0.118 routing; the prompt change buys it for free. Report the
  garbage rate as its own column, always. (`nl2sh-instantiate/RESULTS.md`)

- **Certify a coding-benchmark grader in both directions before spending agent
  tokens: reference solution must PASS, untouched stub must FAIL.** On the first
  pilot draw this rejected `go/markdown` (a refactoring exercise whose stub
  already passes, so it carries no signal) and caught two grader bugs that both
  inflate scores. A shared `CARGO_TARGET_DIR` across graded trees let a
  `todo!()` stub reuse the gold arm's compiled test binary and report
  `23 passed`; and `cargo test` without `-- --include-ignored` scores any
  Exercism Rust stub green at `1 passed; 11 ignored`. Both fail silently in the
  direction that flatters the weakest arm, which is the arm an ablation rests
  on. The check costs one compile per task and no model calls.
  (`harness-bench/harness/certify.py`, `ERRORS.md`)

- **Aider Polyglot discriminates where authored task banks do not.** Two
  experiments here went vacuous because the cheap arm never failed —
  `orchestrated-coding-pareto` (haiku-solo 14/14 = opus-solo 14/14) and the
  PR #76 stage-1 pilot (sonnet-low 14/14). On 12 Aider Polyglot exercises, Haiku
  4.5 writing one file with no test access scores **3/12**. Aider selected those
  225 exercises from the Exercism tracks because the models of the day failed
  them, and selection for difficulty is doing something authoring for difficulty
  did not. Reach for it before writing a task bank by hand.
  (`harness-bench/RESULTS.md`)

- **Most of what a test-execution loop buys on single-file tasks is not
  reasoning.** Same model, same first attempt: handing back the test output once
  takes 3/12 to 8/12, and letting the agent run the suite itself takes it to
  11/12 (paired, 8 recovered, 0 regressed, exact McNemar p = 0.0078). Four of the
  first five recoveries were an unused Go import that would not compile, line
  capitalisation, a sign parsed in the wrong order, and a `reset()` that did not
  reseed — each stated verbatim by one build or one run. Budget an arm that gets
  to see its own failures before concluding anything about model capability from
  a one-shot score. (`harness-bench/RESULTS.md`)

- **Before believing a combinatorial decoder buys anything, measure the score
  matrix's rank-1 energy.** If `M[i,j] = a_i * b_j` with `b` monotone in
  position, the maximum-weight assignment is exactly `argsort(-a)` by the
  rearrangement inequality, so the solver is a fixed-cost identity on a sort —
  confirmed 500/500 on synthetic rank-1 draws. `spd-hungarian-decoder` found
  arXiv:2609.01807's learned matrix at 0.809 of its Frobenius energy in one
  singular value (0.960 for a head with no cross-item path), and sorting one
  column of it matched the Hungarian solve to +0.0008 [-0.0028, +0.0044] NDCG@10
  across three seeds and four Sinkhorn temperatures. One `np.linalg.svd` per
  matrix, and it predicts the metric result before the metric is computed.
  (`spd-hungarian-decoder/decoders.py:rank1_energy`)

- **When a paper names one alternative to its mechanism, the ablation it is
  missing is the cheap one it did not name.** arXiv:2609.01807 argues its
  Hungarian decoder against row-argmax-with-repair and beats it (+0.0076
  [+0.0039, +0.0113] NDCG@10, reproduced). Sorting a single column of the same
  matrix, which the paper never tries, ties the solver. Both readings are true
  and only one is in the paper. Write the comparator list from what a
  practitioner would actually reach for, not from the alternatives the target
  chose to argue against. (`spd-hungarian-decoder/RESULTS.md`)

- **Headline the hyperparameter-free baseline.** In `spd-hungarian-decoder` the
  softmax-expected-position decoder beat the Hungarian by +0.0042 [+0.0013,
  +0.0070] NDCG@10 at one temperature and lost to it at others; sweeping its
  decode temperature from 0.05 to 10 crossed zero twice. The column-0 sort,
  which has no hyperparameter, tied the solver at every training temperature.
  A baseline with a knob can be tuned into or out of a result, so the claim
  that survives review is the one made by the baseline with no knob.
  (`spd-hungarian-decoder/adversarial.py`)

- **Before concluding that a prompt needs an example, test a rule that says the same
  thing.** Ablating the examples from a prompt shows what is lost without them, but
  the loss may be information that a rule could carry. In `downskill-shots`, removing
  the examples cost Sonnet 5.6 21 of 96 judgment calls. One added rule per close call
  between two labels scored 96/96 with no examples, against 93/96 with them. Test new wording too, and include items just
  outside each rule to catch one applied too widely. (`downskill-shots/RESULTS.md`)

- **Check every example in a prompt for a choice it makes without saying so.** A SQL
  example filtered to completed orders with no comment. Sonnet 5.6 and Opus 5.6
  also applied the filter to two questions the example does not cover, in 11 of 12
  runs; Haiku 5.5 never applied it, even to the question the example mirrors. Nothing
  in the prompt says whether that extension is wanted. With one rule stating where
  the filter applies, all three models used it there and on no other question. Read
  the queries as well as the scores: filtering "revenue by category" returned the
  same top category, so the score did not show it. (`downskill-shots/RESULTS.md`)

- **DuckDB standing in for PostgreSQL marks some correct SQL as wrong.** It cannot
  parse `FETCH FIRST n ROWS WITH TIES`, and `ROUND(x::numeric, 2)` returns a
  `Decimal` that a float-only comparison does not match. Sonnet 5.6 and Opus 5.6
  write both. Rewrite the first to `LIMIT n` if the
  fixture has no ties, convert the second to float, and read
  every miss before believing the score. (`downskill-shots/grade.py` does both)

- **A fact list in the prompt is a content filter, in both directions; test the
  step it belongs to by removing it.** Haiku 5.5 rewrites were run with
  a "list the source's facts first" step hidden, visible, supplied or absent. None
  of the 64 invented a technical detail, so the step does not prevent invention. It
  does add and drop content: a list the model writes
  itself counts the source's self-description as fact and the rewrite repeats it
  (16 of 16, against 12 of 16 with no list), while a list supplied in the prompt can carry its omissions over: one that left
  out "it is launching" gave 2 of 8 rewrites that call the product "in beta". Before keeping a process step, run the arm
  without it; before supplying a list, check it against the source.
  (`downskill-shots/RESULTS.md`, round 3)

- **Log a refused call as a result, not as an error.** A prompt that asks Haiku 5.5 for a `steps` list
  along a 20-link chain came back refused (`reasoning_extraction`) in 7 of 8 calls. A harness that drops failed calls
  and reruns them hides this, and the surviving calls all look right. The same wording at 4 to 12 links was
  never refused, so test at the real length. Ask for named facts instead of steps. (`haiku55-gaps/RESULTS.md`)

- **Test on Haiku 5.5 at `medium` and `low` separately when the prompt has a length range.** At `low` it
  went over "80-120 words" in 4 of 4 explanations and fell 2-4 words short in 3 of 16 rewrites. At `medium` it
  did neither. In a coding task, 3 of 4 `low` runs ignored an edge case that the prompt stated, and no `medium` run did. (`haiku55-gaps/RESULTS.md`)

- **"Kept every fact" needs a check for loss as well as for invention.** A summary grader compared the reply's
  numbers with the source's and looked for one caveat, so it passed summaries that had dropped the source's second
  caveat. A reviewer reading the replies found it: Haiku 5.5 kept that caveat in 9 of 16 runs. List what must
  survive and check each item. (`haiku55-gaps/RESULTS.md`)

**Run planted bugs against the same settings as the real check.** The JSON parser in `gpu-json` accepts a
container when each value in it agrees with the value before it about being in an object or an array. With that
comparison deleted from the shader, the check still passed, although a text as short as `1,1` exposes the bug. The full check tries
every sequence of up to 4 tokens and contains that text; the planted-bug run had used a shorter setting without them. Trying every
array and object of up to 3 whole members (3,276 texts) is quick and catches the bug. Plant one bug per rule, and when
one survives, work out the shortest input that exposes it and why the run did not contain it. (`gpu-json/run/check_red.mjs`, `memberTexts` in
`gpu-json/run/docs.js`)

### Live sound from WebGPU (`risset-spiral`, 2026-12-29)

- **Let the audio thread ask for sound.** The AudioWorklet reports how much it has played over a MessagePort that goes straight to the worker running WebGPU, and the worker renders until it is a set
  time ahead. No timers and no shared memory are needed, so the page needs no special headers. On SwiftShader, 1,024-sample renders held with 70 ms queued and up to 1,960 partials.
- **Keep oscillator phase as a u32 that counts turns.** It wraps by itself and stays exact at any length. WGSL's `sin` is only promised to 2^-11, so use a polynomial. Both are in webgpu-kit's `oscbank.js`.
- **A voice that is switched off needs one more block to fade.** Give the partial buffer room for a full old set and a full new set, or the overflow is cut and can click.
- **`phone_check.cjs` cannot test the sound of a page that is not deployed yet.** Worklet and worker files bypass its file server and return 404, so the page shows its own error there. Test playback from a local server.

### Path-traced light that follows music (`all-the-stops`, 2026-12-31)

- **Trace each set of lights into its own buffer and mix them live.** Light adds up, so a weighted sum of finished pictures is exact, and brightness can change on every frame with no new rays. Eight sets at 1160×725 take about 54 MB as half floats. Give sets that matter less fewer samples.
- **Trace a scene with moving parts twice, at rest and moved, and pick per pixel.** A tag in the G-buffer says which key or knob a pixel belongs to, in either state. Shadows of a moved key are right; shadows cast on other keys are approximate.
- **Trace the next camera position during the current one.** About 1 s of a Tesla T4 is enough for 26 samples of every light set at 170,000 pixels, so a cut every 10 to 20 s is always ready.
- **Divide out writing before an à-trous denoiser.** Labels and printed pages vanish otherwise. The G-buffer stores the average darkness of the ink in each pixel; divide by it before filtering and multiply after.

## Portable code (extraction candidates)

| What | Where | Effort |
|---|---|---|
| WGSL passes from a JSON parser: a prefix scan over any associative operation (supply the type `M`, its identity and `op`), and matching brackets by nesting depth. Checked on 16,453 documents on a T4 | `gpu-json/web/shaders.js` (shaders), `gpu-json/web/gpujson.js` (dispatches) | moderate |
| Jittered exponential backoff + chunking + atomic JSON checkpoint + CF-gateway LLM client | `phase-a-bridges/scripts/common.py` (mirrored as `te-bridges/scripts/te_common.py`) | trivial |
| `RemaxBuilder` stacked-SimHash quantizer, numpy-only, chunked Hamming | `phase-a-bridges/scripts/remax.py` | trivial |
| uint64-view POPCNT Hamming kernel (`xor.view(np.uint64)` + `np.bitwise_count`), ~10× a LUT gather | `remax-hamming-speedup/bench.py` | trivial |
| Fidelity-vs-fp32 quantization eval (`eval_scores`, `recall_vs_gt`) | `jina-remex-vs-remax/score_fidelity.py` | trivial |
| Exact continuous Lloyd-Max for N(0,1) (reproduces Max 1960), plus Gaussian-optimal m-dim VQ grids by KD-tree-accelerated Lloyd | `remex-vs-higgs-ablation/grids.py` | trivial |
| E8 lattice: nearest-point decoder, ball-shaped codebook, normalised second moment | `remex-vs-higgs-ablation/calibrate.py` | trivial |
| Randomized Hadamard rotation for ANY d, no power-of-two padding (rounds of permute + block-diagonal FWHT) | `remex-vs-higgs-ablation/quantizers.py::RHTRotation` | trivial |
| Compiled randomized Hadamard apply on remex's plan (C + ctypes, OpenMP rows, bit-identical NumPy reference), any even d | `rht-operator-native/rht_kernel.c` + `rhtop.py` + `check_bitexact.py::numpy_ref` | trivial |
| Gate audit harness: probes that demonstrate a check CANNOT FAIL (identity-rotation substitution, degenerate-trainer substitution, anchor-range gap) | `remex-vs-higgs-ablation/audit.py` | small — probes are subject-specific, the four verdicts and the six passes are not |
| Permanent mutation-kill fixture: named mutations + the check claimed to catch each, restored after every run, plus documented equivalent mutants | `remex-vs-higgs-ablation/verify_kills.py` | trivial |
| Paired MSE estimator with an analytic standard error (two codebooks on one sample stream, so the shared sampling fluctuation cancels) — turns a bare inequality into a margin derived from measured noise | `remex-vs-higgs-ablation/gate.py::paired_gain` | trivial |
| Self-retrieval recall@k harness (`topk_float`, `recall_at_k`) | `kb-k-sweep/sweep.py` | trivial |
| Stdlib-only BM25 + RM3 index reader | `lexical-kb/skill_template/search.py` | trivial (already shipped as `creating-kb`) |
| Dependency-free txt/md/html extract + paragraph-respecting chunker | `lexical-kb/build_lexkb.py::extract_text` | trivial |
| Turso-backed append-only message relay CLI (`init`/`post`/`poll`/`wait`) | `session-relay/relay.py` | trivial |
| Stdlib-only LSP JSON-RPC client (Content-Length framing, threaded reader) | `python-lsp-stress/lsp_probe.py` | trivial |
| Exact fixed-length-cycle test, bitmask DFS over graph6, ≤62 vertices | `erdos-gyarfas/src/filt.c` | trivial |
| Straight-through-estimator `FakeQuant` + `QuantLinear`, ~15 lines | `qat-cpu-demo/qat_demo.py` | trivial |
| ONNX dynamic-int8 + blockwise int4 quantization recipe | `jina-int8-remax_kb/quantize.py`, `quantize_lowbit.py` | trivial–moderate |
| Float-screen-then-exact-reverify with rational denominator ladder | `ms13-campaign/sweep.py` | trivial–moderate |
| CEGAR loop for k-way packing feasibility (SAT + exhaustive verify + extract violated constraint) | `woodall/verifier/packing.py` | moderate |
| Certificate re-verification harness (load → recompute independently → diff → non-zero exit) | `discrepancy/verify_certificates.py` | moderate |
| SVG paint order as a heightfield: restyle every painted shape white at opacity a over black, then `k = log(1 − v)/log(1 − a)` is the stack depth (a = 0.2 exact to ~10 layers at 8 bits); jump-flood bevel from edge seeds that store the lower side's height | `raking-light/web/raking-light.js` (`heightSVG`, `WGSL_LAYERS`, `WGSL_SEED`, `WGSL_JFA`, `WGSL_RELIEF`) | trivial |
| Shadow-only transparent background for a relit scene: shade the background twice (with and without shadows/AO) and set alpha = 1 − lum(shadowed)/lum(unshadowed) on black, so cast shadows composite onto any page colour | `raking-light/web/raking-light.js` (`WGSL_RENDER`, the `clear` branch) | trivial |
| Focus maps in the browser with no server: face boxes from MediaPipe tasks-vision 1.1.0's `FaceDetector` (CPU delegate, BlazeFace short range) and monocular depth from transformers.js 4.3.1 running Depth Anything V2 small (q8, wasm), each turned into a per-pixel weight map. On a 484×512 image in headless Chromium the face took 2 s and the depth 12 s; depth is relative inverse depth, so pick the band from a tapped pixel rather than a fixed value | `image-to-wgsl/web/focus.js` (`focusMap`, `detectFaces`, `depthMap`; test: `bridge/focus_test.mjs`) | trivial |
| LoRA training of a packed Ettin-17m (ModernBERT: RoPE, sliding-window attention, GeGLU, bias-free LayerNorm) in WGSL compute: per-layer checkpointing (keep each layer's input, recompute before differentiating), attention backward in two passes without atomics (per query row dQ and D = dO·O; per key row dK, dV; probabilities recomputed from the saved log-sum-exp), split-K matmul for gradients that sum over every token, one strided 64x64-tile matmul for every product, clipping and AdamW on the GPU. Reproduced a seeded PyTorch run step for step on an Apple GPU (loss 4.6e-7 relative per step over 1,552 steps), 6.1x faster per step than 4 CPUs | `ettin-wgsl-train/web/train.js` (`Trainer`; checks: `web/gradcheck.js`, `web/traj.js`, `run/compare.py`) | small |
| Footprint-limited 2D splat trainer in WGSL compute, no float atomics: 16×16 tiles, per-tile splat lists in list order (no sort), per-pixel snapshots of colour and log-transmittance at each prefix, a backward pass that takes transmittance from those logs instead of dividing by (1 − w), and a slot map so each splat sums its own per-tile partials. Checked against PyTorch autograd to under 1e-3 relative error | `image-to-wgsl/web/gputrain.js` (`GpuTrainer`, `encodeGPU`, `lossAndGrad`; check: `bridge/gradcheck_gpu.py`) | small |
| Deep zoom for a splat image: a pyramid of 256-px tiles (2^L times the fit, last level the source), each a small splat list trained over a per-pixel background (the render of the coarser levels), on its crop widened by 16 px, drawn clipped to its core so the screen shows exactly what was trained. On six DIV2K photos it beat tiles fitted alone with the same splats by 0.3 to 1.8 dB; training every prefix cost 0.3 dB; seams cost about 0.3 dB on the boundary pixels only; 0.3-0.65 s a tile on an M5 Max. Drawn as a second instanced pass from a storage buffer with a clip rectangle per tile | `image-to-wgsl/web/deepzoom.js` (`DeepZoom`, `pyramid`, `cropCam`), `web/instanced.js` (`setDetail`, `readback`); measured by `bridge/deepzoom_job.js` | small |
| Conv U-Net inference in WGSL compute: a 3×3 conv where each of 64 threads keeps 4 adjacent pixels × 8 output channels in vec4 accumulators (an 8×8 × 32-channel tile per workgroup), weights re-laid out to [Cin][K·K][Cout] at load, K and stride as pipeline-overridable constants, the previous GroupNorm affine + FiLM + SiLU applied as each input is loaded, and split-K (up to 16 ways, with a second pass for partials, bias and residual) for layers with under 256 workgroups. 2.2x faster than one pixel × 16 channels per thread at 256² on an Apple GPU (2260 → 1044 ms for 20 guided steps of an 8.4M-parameter U-Net); matches PyTorch to 1e-6 relative | `wgsl-diffusion/web/diffusion.js` (`WGSL_CONV2`, `WGSL_SPLITSUM`, `plan`; check: `run/test_gpu.mjs`, `bridge/kernel_job.js`) | small |
| Conv-net training in WGSL compute on webgpu-kit v0.3.0: `ConvTrainer` builds forward and backward from an op list (3×3/1×1 conv with GroupNorm + SiLU fused on load and nearest 2× fused into the conv, split-K weight gradient, GroupNorm backward, L1, Adam, EMA); time-boxed bridge jobs hand parameters, Adam state and EMA to the next | `wgsl-conv-train/web/convnet.js`, `web/train_run.js`, `bridge/train_job.js` | moderate |
| DMD2 distillation of a rectified-flow U-Net with a magnitude-preserving GAN head (arXiv 2612.25388) and adaptive ADA, multi-GPU by one gradient all_reduce per step instead of DDP (the three nets share modules across passes); the student keeps the teacher's sampler, so the runtime needs no change | `wgsl-image-diffusion/train/distill.py` | moderate |
| Self-attention for a diffusion U-Net in WGSL compute: one thread per query keeps q and its output accumulator (head dim 64) in registers, streams K and V through workgroup memory 16 keys at a time with a one-pass softmax (running max and sum), and writes f32 because packed-f16 pairs written by two threads would race. Plus every block's FiLM vector for every sampling step in one kernel: in JS they cost ~12 ms per step and were more than half of a 64² guided step (937 → 402 ms for 24 steps on a Mac). Matches PyTorch to 3e-6 (f32), 77–84 dB on trained models | `wgsl-image-diffusion/web/diffusion.js` (`WGSL_ATTN`, `WGSL_FILM`; check: `run/test_gpu.mjs`, `bridge/bench_job.js`) | small |
| Steering a trained diffusion model with no retraining, in the sampler alone: start at t = strength from a picture noised to that time (SDEdit), reset unmasked pixels after each step to the picture noised to the new time with the starting noise (inpainting by replacement; the last step lands on the picture), and condition on a weighted sum of class embeddings. Done inside the WGSL Euler step | `wgsl-image-diffusion/web/diffusion.js` (`WGSL_STEP`, `sample`), `train/model.py` (`sample`, the PyTorch reference) | trivial |
| Reciprocal Holographic Radiance Cascades (2D light: a pair-sum energy over a hierarchy of rays, each pixel's fluence its gradient) in WGSL compute: `up` builds the rays of each length L from two rays of length L/2, keeping per ray the light leaving its far end (F), the light leaving its near end (B) and its transmittance (T), in RGB; `down` is the exact gradient of the energy as a gather; `pixels` sums the gradient that reaches each pixel's length-1 rays. It runs once with rays along rows and once along columns. The general move: when an objective is quadratic in the input, a PyTorch reference's `torch.func.grad` ports as the transpose of the forward pass, and writing it as a gather (each child ray enumerates the at most five parents built from it) needs no float atomics. Fluence matches torch autograd to 2e-7 worst relative error; 3.6 ms at 512² on an Apple GPU, 228 MB of stored rays | `reciprocal-hrc-wgsl/web/hrc.js` (`HRC`; reference `run/reference.py`, check `run/parity.mjs`) | small |
| Glaciers on a height map: each cell of a coarse grid stores its ice thickness and four outflows. An outflow grows with the slope of the ice surface, is damped strongly where the ice is thin, and can never exceed the ice in the cell, so the total ice stays right. Rock is dug in proportion to the ice speed, less below sea level, which turns a V-shaped valley into a trough. Avoid an implicit solver that stops after a few sweeps: it creates ice from nothing. Cubic B-splines carry the coarse change over to the fine map | `raven-fjord/web/shaders-ice.js` | small |
| Sun shadows for a height map at one table lookup per point, light shafts in fog included: march each cell toward the sun once and store in a table the height below which it is in shadow; a point in the air is then lit if it is above the stored value. The table has to be rebuilt when the sun moves. On a graphics card, it takes far fewer steps to march a short way (200 m in `raven-fjord`) and then double the distance in a few rounds (seven there), each combining a cell's height with that of the cell that far towards the sun, lowered by as much as the light drops over that distance | `raven-fjord/raven.cpp` (functions `terrain` and `lit`); doubling in `raven-fjord/web/shaders-land.js` (`nearPass`, `farPass`) | trivial |
| A slow background behind a fast foreground in WebGPU: each frame a compute pass refreshes as many 8×8-pixel tiles as fit the time budget, in scattered order, and averages each pixel's new sample into a buffer; each pixel's sample count is stored with an epoch (a number that goes up at every scene change), so a scene change restarts every pixel's average without clearing the buffer. In `raven-fjord`, whose background is a fjord, the average covers roughly the last 48 samples: water ripples blur together, slow mist visibly drifts. After a scene change, one pass draws the whole view at a quarter of the width and height, and any pixel not yet redrawn shows that draft, so new and old light never appear side by side. Set the number of tiles from a cost per tile measured on large batches while the page loads: timing single frames fails on an iPhone, where `onSubmittedWorkDone` (WebGPU's signal that the card has finished) seems to arrive only at the next screen refresh. When the camera turns, `turnPass` moves the averages to their new pixels | `raven-fjord/web/app.js` (`frame`, `resize`) and `shaders-land.js` (`tilePass`, `draftPass`, `turnPass`) | small |
---

## Environment gotchas (this container)

- **onnxruntime-node keeps the largest page's memory for the life of the process.** One process reading 84 mixed pages grew to 7 GB, and parallel runs were killed for memory. Start a new process every few dozen pages, and check how many pages were read as well as how many matched. (`pleias-ocr/run/parity.mjs --batch`)
- **A headless `claude -p` child in `dontAsk` mode is refused every Bash command on a path outside its working
  directory, even with a matching allow rule.** `headless_fanout.py` defaults the child's cwd to its `--work` directory,
  so `ls /abs/agent-dir` was denied with `Bash(ls:*)` allowed, and Haiku stopped after one or two denials. Pass
  `--cwd` a directory that contains every child's files, allow `Bash(cd:*)` (agents chain `cd x && ...`), and test the
  allowlist with a $0.001 probe child before launching the batch. (`php-in-cobol/RESULTS.md` log)
- **Z3's Python bindings are not thread-safe: solve on one thread.** `run.py` in nda-z3-review called Z3 from a
  `ThreadPoolExecutor` of extraction workers and died with a segfault (exit 139) at document 47; earlier runs had
  survived by chance. Extract in threads, solve in the main thread. (`nda-z3-review/run.py`)
- **Check a solver's domain axioms against the extraction prompt.** In nda-z3-review two axioms ("a survival period
  implies the survival clause") contradicted a labelling convention written into the prompt, and 21 of 123 documents
  came out self-contradictory. When a contradiction core repeats across many documents, suspect the axioms first, and
  confine a contradiction to the rules that read its fields. (`nda-z3-review/RESULTS.md` Finding 8)
- **A `claude -p` child can run at a different effort than its `--effort` flag asks for: read the effort back.** The
  child loads the user's Claude Code mods and hooks, and an effort mod moved nda-z3-review's Haiku calls: 347 of 390
  in one hour ran at medium instead of low. Each assistant record in the child's transcript
  (`~/.claude/projects/<slug>/<session_id>.jsonl`, session id from `--output-format json`) carries the `effort` it
  ran at. Compare it with the request and fail the call on a mismatch; set `EFFORT_ESCALATOR=off` and
  `MODEL_ADVISOR=off` in the child's environment. (`nda-z3-review/extract.py` `claude_call`)
- **To run a `claude -p` child with none of claude-workspace's mods, drop `CLAUDE_CODE_PLUGIN_DIRS` and user settings.**
  This removes every mod, where the `EFFORT_ESCALATOR=off`/`MODEL_ADVISOR=off` route above turns off two. The
  mods load through `CLAUDE_CODE_PLUGIN_DIRS`, which `~/.claude/settings.json` sets and the parent's environment also
  carries; one appended its effort note to a Haiku child's one-word reply. Unset the variable in the child's
  environment and pass `--setting-sources local` with the cwd outside any repo; the reply then came back clean.
  `--bare` would also skip them but reads auth only from `ANTHROPIC_API_KEY`, which a session does not have.
  (`tool-output-skimmer-agent-pilot/run/pilot.py`)
- **An agent under test reads its arm from anything it can reach.** In the first output-policy pilot the agent
  `cd`'d to its temp directory's parent and printed the MCP config naming its arm, and its shell inherited the arm's
  environment variables. Keep configs outside the directory tree the agent works in, strip arm variables from the
  tool's subprocess environment, and give the work directory a neutral name.
  (`tool-output-skimmer-agent-pilot/RESULTS.md` Round 0)

- **No gRPC client works from a Claude Code on the Web session: the proxy carries no HTTP/2.** Through the
  session proxy, a TLS handshake offering `h2` negotiates no ALPN protocol, so a gRPC client's calls die with
  `Connection lost` (Modal: `StreamTerminatedError`), and gRPC-Web or gRPC-over-HTTP/1.1 from curl gets envoy's
  `upstream connect error ... remote reset`. A credential the proxy would inject for the API host never gets used.
  Run the client somewhere with ordinary egress and front it over HTTP/1.1: a Cloudflare Container behind a Worker
  works, with the caller's credential passed per request. (`modal-relay`)
- **`docker build` in a Claude Code on the Web session meets the proxy's TLS certificate**, so `pip` or `npm`
  inside the build fails verification. Pass `/root/.ccr/ca-bundle.crt` as a build secret
  (`docker build --network host --secret id=ca,src=/root/.ccr/ca-bundle.crt`, read with
  `RUN --mount=type=secret,id=ca`), which keeps it out of the image. `dockerd` is installed but not running;
  start it as a background task. (`modal-relay`)
- **Cloudflare answers Python-urllib's default User-Agent with error 1010** on a `workers.dev` host; send your
  own. (`modal-relay`) The public R2 bucket (`pub-….r2.dev`) answers it with 403 too; curl and a browser get
  200. (`wgsl-conv-train/run/data_export.py`)
- **GPU-bridge jobs run in a dedicated Worker: no `document`, no iframe**, so a job cannot drive a page's
  UI. Import the page's modules from the live site (`ctx.importModule`) and run their code instead.
  `ctx.cache` keeps entries across jobs by key, so after replacing an R2 object at the same URL, change the
  key (a `?v=` query) or the tab serves the old bytes. (`wgsl-image-diffusion/bridge/demo_job.js`)
- **Headless Chromium's SwiftShader WebGPU loses the device on the 23M-parameter diffusion page** ("A valid
  external Instance reference no longer exists", then "Device was destroyed"), the version from before the
  distillation work included; its kernel tests at small sizes pass. Check a page that size on real hardware
  through the bridge. (`wgsl-image-diffusion/RESULTS.md`, Round 8)
- **Redeploying a Cloudflare Container behind a Durable Object does not cleanly switch the running container.**
  The rollout reports 100% updated within seconds, yet the next requests can still reach the old image until the
  container's `sleepAfter` idle timeout, and a request in flight at the switch can get SIGTERM. Deploy when idle and
  check the new version answers (a field only it returns) before testing it. (`modal-relay`)
- **A Chrome extension can read a connection's TLS key-exchange group through `chrome.debugger`, but only from a
  response, so deciding a request before it is sent needs a separate probe.** `Network.responseReceived` carries
  `securityDetails.keyExchangeGroup` (`X25519MLKEM768`, `X25519`); a response paused by `Fetch` interception emits it
  only after `Fetch.continueRequest`. Pause requests at the Request stage instead and probe the origin from the
  extension's service worker: the worker can attach `chrome.debugger` to its own target (find it in `getTargets` by
  URL), `Network.enable` there, and send a cookie-less `fetch`, whose `Network.responseReceived` carries the TLS
  details. Probing from inside the page does not work, because the page's CSP blocks the fetch even from an isolated
  world with universal access. For local tests, Node 22 linked against OpenSSL 3.5 serves
  `ecdhCurve: 'X25519MLKEM768'`. (`oaustegard/browser-extensions` `pqc-inspector`)
- **Chrome refuses `chrome.debugger` on `chrome://` tabs, an extension's New Tab override included, and auto-attach
  pulls in the extension's own worker.** A navigation from a `chrome://` tab sends its first request before
  interception can start. Chrome reports an overridden New Tab page as `chrome://newtab/`, so the override must
  `location.replace()` to a second extension page, which keeps its `chrome-extension://` address and can be attached.
  With `Target.setAutoAttach`, a tab showing an extension page lists that extension's service worker as a child
  target; enable `Fetch` on it and the worker's own probes pause, so skip and detach children whose URL is the
  extension's origin. (`oaustegard/browser-extensions` `pqc-inspector`)
- **QEMU `virt` with `-m 512M` and an arm64 `Image` on `-kernel` puts its device tree blob (DTB) at `0x48000000`.**
  A file loaded there with `-device loader` makes QEMU refuse to start ("Some ROM regions are overlapping"). At 512 MB,
  RAM runs `0x40000000`–`0x60000000`; data at `0x50000000` loads cleanly. Other RAM sizes were not checked.
  (`carthing-llm-os/Makefile`)
- **QEMU can rehearse a U-Boot `booti` handover for a bare-metal arm64 kernel.** Give the kernel an arm64 Linux
  `Image` header and pass the raw binary to `-kernel`: QEMU enters it at EL1 (the OS privilege level) by default, or
  at EL2 (the hypervisor level, where U-Boot leaves a board) with `-M virt,virtualization=on`. Firmware calls (PSCI,
  used to start the other cores) then go through `hvc` at EL1 and `smc` at EL2. (`carthing-llm-os/src/boot.S`,
  `carthing-llm-os/src/smp.c`)
- **Kokoro (StyleTTS 2 family): only the vocoder side packs to int8.** The parts that set durations (BERT, the
  duration encoder, its LSTM) move word times under int8, and the F0 predictor and the LSTM feeding it move pitch
  (p90 31 and 27 cents against a 14-cent run-to-run floor) without moving a word. The vocoder, the acoustic text
  encoder and the N (energy) predictor pack for free. Check pitch with Praat, not waveform correlation, which falls
  for any pitch change. (`kokoro-web` Finding 1)
- **onnxruntime folds fp16 + `Cast` weights back to fp32 at load but keeps `DequantizeLinear` int8 weights packed.**
  An fp16 Kokoro file used as much memory as fp32 (1.33 vs 1.30 GB in the browser); int8 files used 750–800 MB, at the
  same speed. fp16 saves download only. (`kokoro-web` Finding 9)
- **Drop the page's copy of the model bytes after `InferenceSession.create`.** onnxruntime-web copies them into wasm
  memory; keeping the JS buffer cost 117 MB resident on a 102 MB model. wasm memory never shrinks, so the load-time
  high-water mark stays resident. (`kokoro-web` Finding 4)
- **wasm threads need cross-origin isolation; ask the host for headers before reaching for a service worker.**
  Without isolation onnxruntime-web runs one thread, 2.8× slower for Kokoro. Cloudflare Pages sends headers, so a
  page on experiments.austegard.com gets isolated with a `_headers` rule and no reload (`"isolate": true` in
  `pages.json`, written by `_lib/pages_site.py`). GitHub Pages cannot send headers (github/community #13309, open
  since 2021), so a page on austegard.com needs a service worker that re-serves every response with COOP/COEP
  (`kokoro-web/web/coi.js`, `oaustegard.github.io ai-tools/kokoro-voice/sw.js`), which costs the first visit one
  reload: 887 ms to isolated against 611 ms with the worker off, two main-frame navigations against one. Either way
  every cross-origin fetch must use CORS under `require-corp`. (`kokoro-web` Findings 5 and 6)
- **Two `_headers` rules matching one response send the header twice, and a duplicated COOP/COEP pair silently
  turns isolation off.** On Cloudflare Pages `/<dir>/*` already matches the directory index, so adding `/<dir>/` as
  well sends each header twice; a browser reads the pair as the single value `require-corp, require-corp`, which is
  not a valid token, so `crossOriginIsolated` goes false with no console error and `curl` still showing the header
  present. Measured both ways. Verify a deployed response by *counting* the headers (`curl -D - | grep -c`), since
  grepping for one finds the broken case too. (`kokoro-web` Finding 7)
- **Scope isolation to the paths that need it, never site-wide.** Per the COEP spec `require-corp` blocks any
  cross-origin subresource that arrives without CORS or CORP, so a `/*` rule would break every page that loads a CDN
  script plainly (not measured here; the audit avoided the case rather than testing it). The same hazard applies to a
  service worker, whose default scope is its own directory: one registered for a page in a shared directory isolates
  every sibling page in it, so register it with a narrower scope, which needs no header (widening is what needs
  `Service-Worker-Allowed`). (`kokoro-web` Finding 8)
- **Before adding isolation to a page, check whether its wasm build has threads at all: parse the module's memory
  section.** A `shared: false` memory (limits flag bit 1 clear) and no `pthread` symbol mean there is nothing to
  enable, and a service worker would cost every visitor a reload for no gain. Seven of the twelve wasm pages across
  austegard.com and this repo are such builds, eight modules in all (Ghostscript, WordCraft's Rust module,
  php-in-cobol, the four wasm-viewmodel-preact pages). (`kokoro-web` Finding 8)
- **Isolating a page can change which wasm build onnxruntime-web picks, which is a regression on a phone.** 1.19+
  ships only the threaded build, whose 4 GB shared-memory reservation fails on an iPhone with
  `RangeError: Out of memory`; 1.18 still has a non-threaded build but picks it only when the page asks for one
  thread *and* is not cross-origin isolated. So a page pinned to 1.18 for that reason (`tiny-voca-voices`) must not
  be isolated: isolation is not a no-op there. (`kokoro-web` Finding 8)
- **The public R2 bucket serves pre-compressed files: upload with `Content-Encoding: br`.** It answers with that
  header and CORS for austegard.com, and browsers decode it (`kokoro-web/upload_r2.py`). Files over GitHub's 100 MB
  limit can live there.
- **To join two tabs on sites you don't control, introduce them through popups on your own origin and a
  SharedWorker (`port-pair/web/`).** Two tabs opened separately have no window handle to each other. Each tab opens
  a popup on your origin (both popups on the same one) and sends it a `MessageChannel` port with `postMessage`. The
  popups share one SharedWorker, which creates a new `MessageChannel` and hands one port to each popup, and each
  popup passes its port to its tab. Preconditions: popups allowed, and the host site's Cross-Origin-Opener-Policy
  must leave the tab its popup handle (`unsafe-none` or `same-origin-allow-popups`; `same-origin` cuts it). In a
  headless test the channel kept working after both popups closed; live sites are untested. A hidden iframe can't
  stand in for the popup, because a SharedWorker in a cross-site frame is partitioned per top-level site. Ports never
  report that the far end closed: ping across the tab-to-tab channel. A Web Lock held by each popup lets the worker
  see a popup close, but only within your origin.
- **A SharedWorker dies with its last window unless created with `{ extendedLifetime: true }` (Chromium 148+).**
  Measured in headless Chromium 158 (`port-pair`): without the option, a worker's state was gone 3 s after its only
  page closed. With it, the worker kept its state through gaps of 3, 20, 45 and 90 s with no page open, and was gone
  at 300 s and 600 s. Good enough to let a popup hand a port to a worker and close at once, if the next client
  arrives within about 90 s.
- **`curl https://claude.ai/...` returns the Cloudflare challenge page, and its headers are not the app's.** It
  answered 403 with `Cross-Origin-Opener-Policy: same-origin` and a strict CSP. The app has kept popup handles: the
  claude.ai pruner bookmarklet (`claude_pruner.js` in oaustegard/bookmarklets) opens a popup and posts to it, and
  that file was last changed 2026-12-01. Don't infer claude.ai's opener or CSP policy from curl. gemini.google.com
  answers curl with its real headers: COOP `same-origin-allow-popups` (popup handles survive), a nonce-based CSP
  (which likely blocks `javascript:` bookmarklets in Chrome; a DevTools console paste still runs) and
  `require-trusted-types-for 'script'` (injected UI must use `createElement`/`textContent`, not `innerHTML`).
- **Playwright `waitForFunction` with an `async` predicate returned at once** (port-pair test). It reported success
  before the condition held, so the predicate's Promise was evidently treated as a truthy value. Use a synchronous
  predicate.
- **Kokoro on Python 3.13: install misaki with `--no-deps --ignore-requires-python`, never `misaki[en]`.**
  misaki 0.9.4's `<3.13` pin is stale (it runs on 3.13). But `misaki[en]` pulls `spacy-curated-transformers`,
  whose 2.x needs thinc 9 while spaCy 3.8 uses 8.3. With the pin bypassed, pip then falls back to an old spaCy
  source build that fails on blis. Install spacy, num2words, phonemizer-fork, espeakng-loader, addict and regex
  normally. Only `G2P(trf=True)` needs curated-transformers. (`kokoro-onnx-kinescript` Finding 2)
- **Kokoro ONNX exports (kokoro-onnx's, or any traced with `KModel(disable_complex=True)`) sound different from
  PyTorch Kokoro.** kokoro's `CustomSTFT`, the STFT used for export, gets two things wrong against
  `torch.stft`/`torch.istft`. Its inverse omits the one-sided ×2 and the overlap-window normalisation, giving
  +2.9 dB below 1 kHz and about −2.2 dB above relative to PyTorch. Its forward Nyquist sine row is 4e-15 instead of
  0, which flips that bin's phase between ±π in 308 of 955 frames. Fix both at load time by passing corrected
  weights for the `kmodel.decoder.generator.stft.*` initializers to `onnxruntime.SessionOptions.add_initializer`
  (formulas in `kokoro-onnx-kinescript/stft_probe.py`, `stft_correction`). (`kokoro-onnx-kinescript` Findings 4, 5)

- **Kinescript 2.5.1: `kine render` writes the video, then fails with `[Errno 36] File name too long` when a scene
  string is over 255 bytes and contains `.`, `/` or `\`, which in practice means a long narration line with a full
  stop.** The render receipt (`kinescript/receipt.py`, `inputs`) checks such strings as possible file paths. Pass
  `--no-receipt`, or keep each narration line under 255 bytes. (`handwritten-retrieval-explainer`)

- **A model with random noise inside (Kokoro's vocoder, any NSF source) needs a second run of the reference arm as
  the floor.** Two PyTorch Kokoro runs correlate at 0.985, not 1.0. Seed with `torch.manual_seed` for exact A/B
  tests of a component swap. (`kokoro-onnx-kinescript` round 3)

- **A source-filter TTS whose network predicts cepstra exposes formant, tilt and breath controls without
  retraining.** rfft of a complex cepstrum gives log-magnitude (real part) and an already-continuous phase
  (imaginary part), so resampling both linearly along frequency warps every formant by an exact factor (measured
  0.90 → 0.90 at the filter). In ONNX the warp is a hat-function interpolation matrix built from a scalar input and
  multiplied into the fixed cepstrum-to-spectrum matrices. tiny-voca, DDSP and neural-homomorphic vocoders all have
  this shape. (`tiny-voca-voices` Finding 4)
- **Exploring a speaker-embedding space from two voices: cap the combined off-line distance, not each axis.** Random
  directions orthogonal to the F2–M2 line in tiny-voca stayed intelligible up to about the F2–M2 distance in total
  norm (every random voice to 1.13 clean). Past 1.15, 6 of 8 garbled words, even with every single axis at ±1 or
  less. Measure with Whisper WER on the rendered audio. (`tiny-voca-voices` Finding 1)
- **A long-term spectral envelope understates a formant shift at high pitch.** For a voice at 268 Hz, a 0.90 filter
  warp measured 0.975 from cepstrally smoothed long-term spectra, because widely spaced harmonics sample the
  envelope coarsely. Measure a warp at the filter, not from the audio. (`tiny-voca-voices` Finding 4)
- **FastSpeech-style TTS packs like Kokoro: int8 everywhere except the encoder and duration predictor.** For
  tiny-voca that gives 10.0 MB against 21.4 MB at fp32, with every duration identical and pitch p90 at 6.6 cents.
  int8 on the duration path moved 0.5% of durations and pitch p90 to 30.6 cents. (`tiny-voca-voices` Finding 3)
- **A FastSpeech-style TTS sings in tune if you override its durations and its pitch track.** Expose
  per-token frames and per-frame F0 as graph inputs (with "use the prediction" sentinels so speech is unchanged),
  run the model once for predicted durations, give consonants their predicted length capped near 75 ms and vowels
  the rest of each note. tiny-voca, trained only on speech, hit a median note error under 1 cent, and Whisper still
  transcribed the sung lyrics exactly. Keep feeding the overridden pitch to the decoder's prosody conditioning so the
  envelope follows it. (`tiny-voca-voices` Finding 3)
- **faster-whisper next to a system PyAV of another version fails in `decode_audio`** (`open() got an unexpected
  keyword argument 'metadata_errors'`). Pass a float32 numpy array at 16 kHz instead of a path. (`tiny-voca-voices`)
- **Slicing inside a loop over an `np.load(...npz)` handle re-reads the whole array each time.**
  `NpzFile.__getitem__` decompresses the member on every `z["T"]` (here the token-vector array), and a slice of each copy is a view that pins
  it: merging 1,000 per-document slices from a 130 MB chunk took 13 GB and an OOM (exit 137). Read each member
  once (`with np.load(f) as z: T = z["T"]`) and slice the local array. (`lateon-pool-remex/ERRORS.md` #1)
- **sentence-transformers 6.3 loads PyLate ColBERT checkpoints without PyLate.** `MultiVectorEncoder("lightonai/LateOn")`
  (`from sentence_transformers import MultiVectorEncoder`) reads `pylate.models.Dense.Dense` modules (including
  their residual connections), the document punctuation skiplist and the `[Q]`/`[D]` prefixes, and reproduces the
  model card (SciFact 0.763 vs 0.766). Do not install PyLate alongside: 1.6 pins sentence-transformers 5.3 and
  transformers ≤ 5.3 and downgrades both. (`lateon-pool-remex/encode.py`)
- **`claude -p` as a metered model call: ~1.4K harness tokens per call, 1-hour cache writes, no way to switch Haiku's
  thinking off.** Even with `--tools "" --strict-mcp-config --setting-sources "" --disable-slash-commands
  --exclude-dynamic-system-prompt-sections --system-prompt-file`, each call carries about 550 cached and 810
  freshly written tokens of the CLI's own. The CLI writes prompt cache at the 1-hour rate (2x input); set
  `FORCE_PROMPT_CACHING_5M=1` (or `CLAUDE_CODE_PROMPT_CACHE_TTL=5m`) for calls seconds apart, at 1.25x. Haiku 5.5
  thinks adaptively: `MAX_THINKING_TOKENS=0` and `alwaysThinkingEnabled: false` are ignored, and an output cap
  below the model's need fails the call while billing it. `--output-format stream-json --verbose` carries a
  `rate_limit_event` with five-hour and seven-day utilisation, enough to schedule runs around the usage window.
  (`haiku-swarm-poc/gateway.py`)
- **`claude -p` "You've hit your org's monthly spend limit" can be the account's weekly per-model limit.** On a
  consumer account the message names an org cap, but its own text gives the weekly reset date. On 2026-11-12 it
  blocked Opus while Haiku and Sonnet children kept working, so probe the other tiers with a one-token call
  before stopping a pipeline. Checkpoint per call, so the stage can resume on another model. (`meta2-paperwatch/offline.py`)
- **A large shared prefix in the first user message does not cache across `claude -p` processes.** Two identical Opus 5.5 calls carrying a 30k-token memory block ahead of the task: the second read 1,340 cached tokens and wrote the other ~30k again, about $0.25 per call. Per-session context sits between the system prompt and the first user message, so only the system prompt and CLI preamble share a prefix. Within one session (`--resume`) caching works. Putting the shared block in `--system-prompt` probably caches, but this is untested; measure two calls before launching volume. (`memory-trap-self-pilot/cli.py`)
- **A Claude judge reads "lists weaknesses" as "unsound"; check it against a human before reporting over-critique.** In `memory-trap-self-pilot`, the paper's 0/1/2 argument judge and a stricter binary bottom-line judge (both Claude) flagged 6 memory-arm reviews of sound arguments; the user, labelling blind, read all 6 as calling the argument sound and none as too harsh. A tripled judge-measured flaw rate was a change in how much a review criticizes, not in its verdict. Seven labels were enough to see it; label the judge-flagged items first. (`memory-trap-self-pilot/out/human_labels.json`)
- **Stock OpenEvolve can run fully jailed against a host-side model gateway through a Unix socket.** The jail's
  network namespace has only `lo`; a path-based Unix socket crosses it, so a small TCP-to-socket forwarder inside
  the jail gives OpenEvolve an OpenAI-compatible endpoint and nothing else. (`haiku-swarm-poc/jailside/bridge.py`)
- **npm dependencies for a jailed JavaScript repo: install from a manifests-only copy, then copy `node_modules` in.**
  `scripts/guard_jail_route.py` refuses `pnpm`, `node`, `timeout` and shell loops on any command that names
  `/tmp/jail/`, and the jail has no network. Copy only the `package.json` files, the lockfile, the workspace file
  and `patches/` to a directory outside the jail, run `pnpm install --ignore-scripts --frozen-lockfile` there (no
  repo code runs), tar the `node_modules` directories into the checkout, then run the dev server and Playwright
  together in one `jail.sh` call, since each call gets its own network namespace. (`ui-sdk-preact/README.md`)
- **The Pages build skips any file whose name starts with `_` or `.`, and a bundler's content hash can start
  with `_`.** rolldown named two of 158 chunks `_DulnfUa.js` and `__wPtCv-.js`; `_lib/pages_site.py` would have
  dropped them and every component importing them would 404. Give chunks a prefix (`chunkFileNames:
  "chunks/c-[hash].js"`). (`ui-sdk-preact/esm.mjs`)
- **For a no-build ESM library with many entry points, chunk with rolldown, not esbuild.** esbuild's
  `splitting` assigns whole files to chunks, so with 136 entries over a library whose barrels re-export most of
  it, one button pulled 248 KB minified through bare side-effect imports. rolldown chunks by what each entry
  uses: 45.6 KB, close to a single-entry bundle (28 KB). (`ui-sdk-preact/esm.mjs`)
- **Preact's `useId` repeats across `render()` roots.** Every root starts at `P0-0`, so a page that mounts one
  root per widget gets duplicate ids and broken `aria-controls`. React's client ids are unique per page. Number
  each container from the `options.__` root hook (`ui-sdk-preact/src/fixes.js`) or render one root.
- **Check a restyle's contrast on the rendered pages, not only on the token pairs.** Every pair in the ui-sdk
  showcase palette passed 4.5:1, and axe-core still found 79 violations per theme: upstream colors keyboard
  shortcuts and group labels with `--line`, outside-month calendar days with `--line-disabled`, and mixes 60% ink
  into the surface for a highlighted row's shortcut. A dotted stage background had also left 1,920 checks
  "incomplete": axe cannot read contrast over a gradient. (`ui-sdk-preact/showcase/check.mjs`)
- **A page that imports 50 to 100 ES modules from austegard.com can fail on one transient 503.** Fetching all 401
  files of the ui-sdk showcase from the live site returned one 503 (200 on three retries); a component page then
  imported 50 to 100 modules, and one failure rejects the whole dynamic import ("Importing a module script failed" in
  Safari, which was the first report from Oskar's device). Bundle shared code into a few chunks, and on a failed
  import reload once: a browser keeps a failed module fetch for the life of the page, so retrying the import in place
  does not refetch. (`ui-sdk-preact/showcase/build.mjs`, `app.jsx`)

- **A game loop that caps time per frame runs slower than real time on SwiftShader, so wait on game state.**
  A WebGPU game drew 8.5 frames a second in headless Chromium on SwiftShader and capped each frame at 0.05 s of
  game time, so its 1.7 s respawn delay took about 4 s of wall clock and a 4 s `waitForTimeout` read it as stuck.
  Poll the page's own state (`waitForFunction(() => game.state === 'play')`) instead. (oaustegard.github.io `games/tiltgrid/tests/check.mjs`)
- **`el.hidden = true` does nothing to an element whose own rule sets `display`.** An author `display: grid` on
  `.overlay` outranks the browser's default `[hidden] { display: none }`, so a title card stayed over a running
  game. Pages outside the Artifact skeleton (which adds the reset) need `[hidden] { display: none !important; }`.
  (oaustegard.github.io `games/tiltgrid/ERRORS.md`)
- **To film a three.js page without editing it, change its files as they are served and call its frame function yourself.**
  Playwright's `context.route` can answer every request from a local checkout and apply string replacements on the way,
  each required to match exactly once (`geezer-goon-video/v4-moco/moco_page.cjs`). The page needs a way to stop its
  animation loop and a frame function that takes a time step; the MoCo page has `?still` and `moco.frame(now, dt)`. Passing
  1/30 s every time makes the same frame come out the same. Before the first frame, await every mesh the page loads in the
  background, or the opening frames show whatever it draws until then. Three processes on 4 CPUs drew 5,852 frames at 1080p,
  11 to 17 million triangles each, in about 1 hour 45 minutes on SwiftShader WebGL2, so 195 seconds of film needed no GPU.
  Before a long render, step every camera path without drawing and test it against the map's trunks and posts (`survey` in
  `film.js`), then look at a sheet of finished frames early: the test does not know about bridges, and one shot ended on top of one.
- **Headless Chromium on SwiftShader does not offer `shader-f16`, so store f16 as pairs packed into u32.**
  `pack2x16float` / `unpack2x16float` are core WGSL and work on every adapter. Make each thread write two
  adjacent elements (keep widths even) so no two threads share a word. In `wgsl-diffusion` it halved activation
  memory (512² guided: 1147 → 574 MB), cost 3-7% time on an Apple GPU, and matched f32 storage at 86.7 dB PSNR
  on a 20-step diffusion sample. Keep the sampler state in f32. (`wgsl-diffusion/web/diffusion.js`, `LDFN`, `ST2`)
- **Build a torch reference from the exported weight file, not from the checkpoint beside it.** A mirror
  loop replaced `ema.pt` between the export and the reference copy, and a correct GPU result read as a
  28 dB mismatch until the reference was rebuilt from `weights.bin` (142 dB). (`wgsl-diffusion/ERRORS.md`,
  `run/ref_from_bin.py`)

- **`colab exec` gives up after 30 s by default, but the kernel keeps running.** The client raised "Timeout waiting for reply" and exited 1 while the job finished normally on the L4. Pass `--timeout`, and check progress with `colab download -s NAME /content/LOG`, which works while the kernel is busy; a second `colab exec` queues behind the running cell. (`ettin-wgsl-train/run/colab_growth.py`)
- **Two seeds of a small-data arm are not a baseline.** adapter-library's published warm-start arms at 64 labels (0.746, 0.750) did not reproduce once the library adapters were rebuilt: 0.608 and 0.680, mean 0.703 over 10 seeds. A two-seed gap of 0.055 reversed to +0.024 the other way. (`ettin-wgsl-train/RESULTS.md` finding 5)

- **A character for a web page bends better if its mesh is bound in the middle of its movement than in a T-pose.** Linear skinning, the usual way to bend a mesh by its bones, pinches joints
  that turn far from the pose the mesh was bound in. So pose a body model offline with its full rig (for a skier, crouched with hands on the poles), reduce that mesh, and bind it there to a few bones.
  In `rider-bodies/`, bodies made this way from Google's GNM Body model with 15 bones show no pinched hips or knees in screenshots of cycling and skiing (`rider-bodies/pipeline/bake.py`, 2026-12-24).
- **An animated figure made of separate rigid parts can drive a skinned mesh without new animation code.** Keep the parts, hide them, and compute the mesh's bones each frame from the parts'
  matrices (`bones()` in `rider-bodies/web/js/body.js`).
- **A SwiftShader WebGPU job takes all 4 CPUs, so anything timed beside it is wrong.** A PyTorch training run sped from about 530 s per 100 steps to 25 s per 100 steps when a headless-Chromium SwiftShader job beside it was stopped. Time CPU baselines with nothing else running, or take the time from an earlier uncontended run. (`ettin-wgsl-train/RESULTS.md` log)

- **DeepSeek-OCR-family models (Unlimited-SVG) need two fixes to run at 2048 px on a 15 GB T4.** The published single safetensors shard has no `__metadata__`, so transformers 4.46 dies on `metadata.get("format")`; wrap `transformers.modeling_utils.safe_open` to report `{"format": "pt"}` instead of loading the state dict into RAM. The SAM encoder's global-attention layers then build a dense rel-pos bias over 16,384 tokens (12 GiB) and OOM; build the bias and run SDPA per 2,048-row query chunk, which is the same maths. bf16 works emulated on sm_75 at 19–24 tok/s. (`unlimited-svg/run.py`)

- **`snapshot_download("jhu-clsp/ettin-encoder-17m", allow_patterns=[..."*.safetensors"])` fetches no
  weights: the repo ships `pytorch_model.bin`.** A warm local HF cache hid this in a CPU smoke test,
  and the Colab run died at load. Include `"*.bin"`, or smoke-test with `HF_HUB_CACHE` pointed at an
  empty directory. (`adapter-library/run/lora.py`)
- **A sentence-transformers dir saved under transformers 5 does not load under 4.57.1's AutoTokenizer.**
  The 10 MB Ettin embedder (`e17c`, ettin-native release) fails with `ValueError: Tokenizer class
  TokenizersBackend does not exist`; experiments pin 4.57.1. Use `PreTrainedTokenizerFast(tokenizer_file=...,
  pad_token="[PAD]")` and pass `return_token_type_ids=False` for ModernBERT. (`adapter-library/run/knn.py`)


- **An iPhone browser has no touch pressure, only quantised contact size, and that follows posture.** Chrome on
  iOS 27.2 (WebKit) gave `PointerEvent.pressure` and `Touch.force` as 0 on every press. `radiusX`/`radiusY` came in
  steps of 12.139 px (three levels across light to firm) and `width`/`height` in steps of twice that. In one posture,
  radius separated light from firm, but a firm fingertip read smaller than a light flat thumb. Treat contact size as
  "how flat is the thumb" and design analog touch controls by position or hold time instead.
  (`force-touch/RESULTS.md`)
- **Attach `deviceorientation` before awaiting anything in the start handler.** Headless Chromium exposes
  `DeviceOrientationEvent.requestPermission`, and the promise it returns never settles. `requestFullscreen`,
  `screen.orientation.lock` and `wakeLock.request` can hang the same way. A start handler that awaited any of them
  before `addEventListener` got zero events, and nothing reported an error. Call `requestPermission` (iOS needs it inside the tap),
  attach the listener unconditionally, and do not await the rest. Synthetic `Object.assign(new Event("deviceorientation"),
  {beta, gamma})` events then drive the page in tests. (oaustegard.github.io `games/tilt-rally/index.html`)
- **Phone-as-wheel input: take the gravity direction from beta/gamma, not the Euler angles themselves.** Up in device coordinates is
  `(-cos β sin γ, sin β, cos β cos γ)`. Its angle around device z is the wheel angle, the same in both
  landscapes and needing no `screen.orientation` handling, and `asin(up.z)` is the pedal. The landscape pose sits on the γ = ±90° seam,
  where raw β jumps 180° when the phone tilts past vertical, while the vector stays continuous. (oaustegard.github.io `tests/tilt-rally-check.mjs math`)
- **WebGPU's 65,535 workgroups per dimension fails silently inside a queue of dispatches.** A 1-D elementwise dispatch
  over L·HID/64 workgroups passed the limit only on large grids; the dispatch failed validation and the pass produced
  nothing, so every whole-level TRM plan came back empty with no error surfaced to the job. Dispatch elementwise kernels
  in 2-D (x ≤ 16384) and check a large-size run against a reference, not only the training size. (`trm-doom/web/trm.js`)
- **A lockstep game harness must read state as often as the agent acts.** Reading DOOM's state every second tic while
  the bot steered every tic applied each turn twice from a stale angle; aim never settled and the bot faced walls in
  fights. (`trm-doom/web/runner.js`)

- **MediaPipe tasks-vision in a module Worker: evaluate the wasm loader globally first.** tasks-vision 1.1.0's
  loader tries `importScripts`, which throws in a module Worker, falls back to `import()`, and then fails with
  "ModuleFactory not set." because the classic script's `ModuleFactory` lands in module scope. Before
  `createFromOptions`: `if (!self.ModuleFactory) (0, eval)(await (await fetch(files.wasmLoaderPath)).text())`.
  Needs a page without a CSP that blocks eval (GitHub Pages is fine). (`paper-drum/web/hands-worker.js`)
- **A full camera-and-mic page test runs headless from files.** `--use-file-for-fake-video-capture=x.y4m` and
  `--use-file-for-fake-audio-capture=x.wav` (both loop) with `--use-fake-ui-for-media-stream`; a y4m is a header
  line and raw 4:2:0 frames, easy to write with numpy. A generated photo (Muninn `image`) is enough for MediaPipe
  hands to find a fingertip. The hand tracker ran at ~3 frames a second beside SwiftShader WebGPU, so loosen any
  time window that assumes camera frame rate. (`paper-drum/test/make-fixtures.py`, `e2e.mjs`)

- **TTS for a timed voiceover: generate 3 takes per line and pick by faster-whisper WER, then
  check pace.** Both Gemini 3.8 Flash TTS and OmniVoice turned "Year bests" into "your best".
  Unpaced OmniVoice averaged 211 wpm, which its `duration=` argument fixed. A coined brand name
  was said two ways in one reel until it was recorded once and spliced into every line.
  OmniVoice runs on CPU here in the jail at about 17–36× real time and takes CMU phonemes inline
  (`[EY1 Y UW0]`). faster-whisper 1.2.1 with this container's PyAV fails on a file path, so pass a
  16 kHz float array. (`aeyu-demo-reel/README.md` "Voiceover"; skill `making-remotion-videos`
  `references/narration.md`)
- **Headless Chromium launched by a tool (Remotion's renderer) does not trust the egress proxy's
  CA, though curl and Playwright's own launches reach the same hosts.** Every Remotion still failed
  with `ERR_CERT_AUTHORITY_INVALID` on fonts.gstatic.com, then `TypeError: Failed to fetch`.
  Download anything the page fetches over HTTPS (fonts, images) into the project and load it
  locally. (`aeyu-demo-reel/README.md`; skill `making-remotion-videos`)
- **Capturing a browser animation: step Playwright's fake clock instead of recording in real
  time.** A CDP screencast of a WebGPU canvas on SwiftShader delivered 4 fps.
  `page.clock.install()` then `page.clock.pauseAt(...)`, since `install()` alone keeps ticking at
  real speed and a slow screenshot lets the app run ahead. Then per frame `fastForward(step)`,
  `runFor(34)`, a 40 ms real wait and a screenshot give evenly spaced frames however slow the
  renderer is. Click controls by exact
  accessible name: `/play/i` matched "Make a 30 second replay video". (`aeyu-demo-reel/README.md`)
- **MLX on Linux CPU (`pip install "mlx[cpu]"`) ships the netlib reference BLAS.** A 2048² fp32
  matmul took 4.2 s against numpy's 0.14 s; bf16 has no fast path either, so a bf16 checkpoint ran
  11 CPU-minutes without finishing one 1.3B forward pass. Convert to fp32 for CPU work and run with
  `LD_PRELOAD=<any libopenblas*.so>` (OpenCV's wheel ships one in `opencv_python.libs/`): 10×
  faster, same results. Quantized matmuls stay slow (a 4-bit 1.3B VLM: ~2 tok/s).
  (`minicpm-ocr-mlx/README.md`, caveats)
- **Output through `grep` into a file is block-buffered, so a finished stage looks hung.** A sweep
  piped through `grep -v` showed nothing for 50 minutes while three of five models had finished;
  it was killed. Use `python -u` and `grep --line-buffered`, and write per-unit result files.
  (`minicpm-ocr-mlx/ERRORS.md` #4)
- **A detached job on a `colab new` VM dies when the session goes untouched.** A training run
  launched with `nohup` from `colab exec` was lost (`colab exec` returned "appears to be lost (404/401)",
  `colab sessions` empty) after 24 minutes without a `colab exec`; 10-minute gaps survived. Run a
  local `Bash run_in_background` loop that calls `colab exec` and `colab download`s the results every
  few minutes, so the VM stays assigned and a loss costs only the last interval.
  (`moederncolbert-bench/RESULTS.md`, round 3)
- **A Cloudflare Container's Durable Object keeps its old code while the container runs.** A Worker
  deploy updates the Worker, but the Durable Object instance that owns a live container keeps
  executing the class it started with: new RPC methods fail with "The RPC receiver does not
  implement the method", overridden methods are not called, and class fields such as `envVars` and
  `sleepAfter` stay at their old values. Stop or `destroy()` the container to get the new code.
  (`eg2-query-embedder/RESULTS.md`, finding 9)
- **Node (or any runtime) as PID 1 in a container ignores SIGTERM unless it installs a handler.**
  The kernel gives PID 1 no default signal actions, so `docker stop`, a platform's idle shutdown
  (Cloudflare Containers' `sleepAfter`, the Container class's `stop()`) and rollouts all fall
  through to SIGKILL, or, where the platform never escalates, leave the container running and
  billing indefinitely. Add `process.on('SIGTERM', () => process.exit(0))`, or run under
  `tini`/`docker run --init`. Test with `docker stop -t 8`: exit code 137 after the full timeout
  means the signal was ignored. (`eg2-query-embedder/RESULTS.md`, finding 8)
- **Docker `ADD --chmod=644` makes the directory it creates unenterable.** The mode also applies to
  the parent directory ADD creates (`drw-r--r--`), so a non-root `USER` gets EACCES on every file in
  it. Use 755, and run any build-time check *after* `USER`, or a root-run check passes an image that
  cannot read its own files. (`eg2-query-embedder/server/Dockerfile`)
- **`docker build` here cannot reach npm unless you pass the proxy in.** `--network host --build-arg
  HTTPS_PROXY="$HTTPS_PROXY"` plus the CA as a build secret
  (`--secret id=ca,src=/root/.ccr/ca-bundle.crt`, then `RUN --mount=type=secret,id=ca,target=/tmp/ca.crt
  NODE_EXTRA_CA_CERTS=/tmp/ca.crt npm_config_cafile=/tmp/ca.crt npm ci`); without it npm dies with
  "Exit handler never called!". `wrangler deploy` runs a plain build and hits the same wall: build
  locally, `wrangler containers push`, point `image` at the registry ref. `dockerd` is installed but not
  running; start it yourself. (`eg2-query-embedder/README.md`)
- **Benchmarking `docker run`: time out the readiness probe and remove the container by name.**
  Docker's port proxy accepts the TCP connection before the server inside listens, so a `fetch`
  without a timeout hangs forever; and killing the `docker run` client leaves the container running
  and holding the port for the next rep. `AbortSignal.timeout(500)` per probe, `--name`, then
  `docker rm -f`. (`eg2-query-embedder/server/bench_cold.mjs`)

- **onnxruntime-web outputs that stay on the GPU: `preferredOutputLocation` plus ORT's own device.**
  `InferenceSession.create(url, { executionProviders: ['webgpu'], preferredOutputLocation:
  { name: 'gpu-buffer' } })` returns tensors whose `.gpuBuffer` is a live `GPUBuffer`; `await
  ort.env.webgpu.device` (after the session exists) is the `GPUDevice` that owns it, and your own
  pipelines on that device can bind it directly. Zero `getData` calls on the encode path; dispose the
  tensors only after `queue.onSubmittedWorkDone()`. (`embeddinggemma2-webgpu-tail/interop/`)
- **Headless Chromium WebGPU needs an `http://127.0.0.1` page.** `about:blank` and `file://` have no
  `navigator.gpu`; serve the directory with `python3 -m http.server` and launch Chromium with
  `--enable-unsafe-webgpu --use-angle=swiftshader --use-webgpu-adapter=swiftshader
  --enable-features=Vulkan`. SwiftShader is a software rasterizer: correct, and 10-1000x off real-GPU
  timings. (`embeddinggemma2-webgpu-tail/run/run_gpu.py`)
- **A WebGPU canvas in headless Chromium also needs `--use-vulkan=swiftshader`.** With only the
  compute-oriented flags above, compute and buffer readback work, but the first frame that presents
  to a canvas loses the device ("A valid external Instance reference no longer exists") and every
  later submit is a silent no-op: frames keep counting and every readback returns zero. Adding
  `--use-vulkan=swiftshader` fixes it; `WebGPUService`, `--headless=new` and
  `--enable-unsafe-swiftshader` do not. Listen on `device.lost`, or a dead device reads as a page
  that renders nothing. (`navier-stokes-explainer/run/verify.mjs`)
- **Since Playwright's Chromium 158.0.8127.88, `--use-vulkan=swiftshader` no longer saves a WebGPU canvas.** On 2026-12-20 the first present still lost the device ("A valid external Instance reference no longer exists") with every flag above, in the headless shell and in `channel: "chromium"`; compute, and rendering into a texture, kept working. Render frames into an offscreen texture and read them back (`copyTextureToBuffer` → `ImageData` → 2D canvas), and give the page a mode that runs its real loop that way so a test can drive it. The canvas present itself is then untested headless; have the page log its frame times from a real browser. (`reciprocal-hrc-wgsl/web/app.js` `snapshot`, `?offscreen=1`; `run/ui_test.mjs`, `run/gallery.mjs`)
- **A Bevy (wgpu) page loses the device in headless Chromium even with `--use-vulkan=swiftshader`; run it
  headful under Xvfb.** Bevy 0.20 on WebGPU logged "A valid external Instance reference no longer exists" and
  quit on `DeviceLost` before its first frame in headless mode, with every flag above. The same Chromium and
  flags with `headless: false` under `xvfb-run -a` drew every frame (about 1 fps on SwiftShader).
  (`bevy-webgpu/test/smoke.mjs`)
- **Ubuntu's `binaryen` package (wasm-opt v108) breaks wasm-bindgen output.** After `wasm-opt -Os` the page
  threw `WebAssembly.Table.set(): Argument 1 is invalid for table` in `__wbindgen_init_externref_table`.
  Binaryen v132 from npm (`npm i binaryen`, `node_modules/.bin/wasm-opt`) works and halves a Bevy module
  (47.3 to 21.7 MB). (`bevy-webgpu/build.sh`)
- **SwiftShader's GPU process dies on a very large WGSL shader.** A 540 kB shader of 10 functions over
  30 const arrays (512 vec4s each) lost the device about 12 s into compiling; 230 kB (4 functions) drew
  after 35 s. The same 800 kB shader compiled in 0.23 s on an Apple GPU. Test the code path on SwiftShader
  with a cut-down instance and the full size on real hardware. (`texture-collage/splat/run/check_page.mjs`)
- **To find which part of a mesh causes a wrong-looking patch, hide the parts one at a time.** Pointing a part's entries in
  the index buffer at vertex 0 removes it without touching a shader. For a dark patch on a raven's back, twelve
  pictures, one per hidden part, showed the cause: wing feathers lying under the back feathers, with wrong normals (the
  facing directions used for lighting). (`raven-fjord/web/shaders-bird.js`, `clear`)
- **A shadow map's offset has to be smaller than the gap between layers.** A shadow map is a depth picture taken from the
  light; the offset is how far a point is moved off its surface before the test, so that the surface does not shadow itself.
  For feathers that lie 0.5 to 3 mm apart, an offset of 2.5 mm lets the sun through and a backlit bird glows tan. A map
  with 0.7 mm per texel and a 0.8 mm offset along the triangle's own normal keep it dark, together with no direct sunlight
  on faces turned from the sun. (`raven-fjord/web/shaders-bird.js`, `birdDraw`)
- **In headless Chromium on SwiftShader, closing a second WebGPU page loses the first page's GPU
  instance.** Every later GPU call on the first page fails with "A valid external Instance reference no
  longer exists". Check a second WebGPU page (an exported viewer, say) in its own browser, after the first
  is done. (`texture-collage/splat/run/check_page.mjs`)
- **`importExternalTexture` in headless Chromium needs `--use-angle=swiftshader` and
  `--use-vulkan=swiftshader` together.** With the ANGLE flag alone the import returns an invalid
  texture and the bind group fails validation; with the Vulkan flag alone, or neither, it throws
  "Failed to import texture from video". This held for every source tried: a `VideoFrame` from RGBA,
  I420 or a canvas, and a `<video>` on `--use-fake-device-for-media-stream`. With both flags, a
  `texture_external` shader runs unmodified. (`xray-glasses/test/render-gpu.js`)
- **Camera into WebGPU: copy through a 2D canvas, not `importExternalTexture`, if phones matter.** On
  iOS 26 WebKit's `importExternalTexture(video)` gets the sensor frame without its rotation, so a
  portrait camera shows 90 degrees off, while MediaPipe and canvas `drawImage` see it upright
  (tfjs#8733 reports the same). `drawImage(video)` into an OffscreenCanvas (cap it near 640 px), then
  `copyExternalImageToTexture` into an rgba8unorm texture (usage needs RENDER_ATTACHMENT), fixed it;
  confirmed upright on an iPhone. `textureSampleBaseClampToEdge` takes a `texture_2d<f32>` too, so the shader barely
  changes. (`xray-glasses/web/index.html` `frameTexture`)
- **A colour signal from a web camera: project out auto-exposure, and measure it with a region that has
  no signal.** Pages get no exposure control, and the camera's gain steps by a few percent every few
  seconds. On synthetic face video with a 0.4% pulse, that drift moved the green-channel heart-rate peak by
  up to 18 bpm, while POS (Wang et al. 2017), which projects out any change that scales R, G and B alike,
  stayed within 1.5 bpm. A background rectangle with no skin is a direct drift meter: the face's band-passed
  green correlated with it at 0.85-0.95 under drift and 0.11 without. Gate the output on spectral SNR. With no
  pulse the peak landed anywhere from 48 to 180 bpm at -2 to -10 dB, and a median over those windows
  happened to read 72. On one real face at a laptop, with steady exposure, the green signal was the stronger one
  (median SNR 4.7 dB against POS's 1.0, agreeing to 0.85 bpm), so do not assume POS wins where drift is small.
  Movement puts its own rhythm in: jumping jacks read about 85 per minute in the background and the face alike;
  gate on the face's brightness range minus the background's (above 0.2 in a 10 s window meant moving; a phone's
  auto-exposure alone moved the face 32%, so the face's range by itself is not a motion signal). (`pulse-video/RESULTS.md` findings 3-7)
- **Temporal filters on camera frames: take each frame's own dt.** Camera frames arrive late or get skipped
  when the GPU is busy. An exponential smoother with gain `1 - exp(-2*pi*f*dt)` per frame keeps its cutoff in
  hertz whatever the spacing, and a difference of two-pole smoothers makes a band-pass that needs no fixed
  rate. Use `requestVideoFrameCallback`'s `captureTime`, else `mediaTime`. (`pulse-video/web/evm.js`)
- **Dawn on lavapipe (npm `webgpu`) validates but cannot draw in these containers.** Shader
  compilation, `getCompilationInfo` and pipeline creation work, so it is a good WGSL checker. Copy
  work completes (a `writeBuffer` maps back), but the first draw kills the process: a one-triangle
  pass segfaults, and a heavier one aborts with "The futex facility returned an unexpected error
  code", in the claude.ai sandbox (gVisor) and in the Claude Code Firecracker VM alike.
  `LP_NUM_THREADS=0` does not help. To execute shaders, use headless Chromium on SwiftShader.
  (`xray-glasses/test/wgsl-check.js`, `README.md`)
- **`cargo install naga-cli` gives a WGSL validator in about 3 minutes** (naga 30.0.1, `naga file.wgsl`,
  milliseconds per file), quicker to loop on than a browser. It accepts naga extensions that Tint rejects
  (`int64`, `f16`, ray queries), so a shader can pass naga and fail in Chromium; check both. naga 30 also
  types `array<e, 2>`, where `e` aliases `i32`, as different from `array<i32, 2>`, and Tint does not.
  (`wgsl-forge/ERRORS.md` #5)
- **`wgsl-minifier` (LucentFlux) needs `cargo install wgsl-minifier --features bin`, and exits 0
  without writing anything when it fails.** Version 0.7.0 rejected or crashed on 36 of 86 current
  shaders (it embeds an older naga). Treat a missing output file as a failure.
  (`wgsl-forge/tests/bench_minify.py`)
- **Printing WGSL without parentheses can invent a template list.** `f((a<b), c>d)` printed as
  `f(a<b,c>d)` lexes as `a<b,c>` followed by `d`, because WGSL decides `<` by a lexical scan. A WGSL
  printer or code generator should re-lex its output and keep the parentheses where a relational `<`
  turned into a template start. (`wgsl-forge/forge/printer.py`)
- **Shapes in a shader: keep curves as curves, and test at more than one size.** Flattening SVG
  curves to line segments at the SVG's own size looked fine at that size, but at 512 px left 1.8%
  less ink, an error that never shrinks with resolution. Exact distance to quadratic Béziers
  (cubics split into a few quadratics, error n⁻³) made the error pure antialiasing, falling from
  4.58 to 0.38 levels between 48 and 768 px. Measure the ink ratio against a reference renderer at
  two sizes. (`wgsl-forge/RESULTS.md` finding 6, `tests/scale_check.py`)
- **A WGSL loop bound read from a storage buffer is non-uniform, so a `workgroupBarrier()` inside the loop
  fails to compile.** The fix is to have one invocation copy the bound into a `var<workgroup>` and every
  invocation read it back with `workgroupUniformLoad(&v)`, which the uniformity analysis treats as
  uniform. In `image-to-wgsl/web/gputrain.js` each tile's list range comes from a prefix sum in a
  storage buffer, and the forward and backward passes loop over it in batches with a barrier per batch.
- **Give a WGSL `var` declared inside a loop an explicit initialiser.** The spec zero-initialises
  it on every iteration. On SwiftShader an array declared as `var out: array<f32, 10>;` inside a
  loop kept the previous iteration's values. The splat trainer's gradients then correlated only
  0.7 with PyTorch's. Writing `= array<f32, 10>(0., ...)` fixed it, and the gradient check passed to
  under 1e-3 relative error. Other implementations were not tested for this.
  (`image-to-wgsl/web/gputrain.js`, backward pass)
- **WebKit rejects a WGSL `const` array of more than 2,047 elements; Chromium accepts larger ones.**
  Every browser on iOS uses WebKit, so a shader that compiles in Chromium, naga and SwiftShader can
  fail on an iPhone with "constant array cannot have more than 2047 elements". (Chromium's own
  limit is different: an array constructor may hold at most 32,767 elements.) A shader that carries
  its data in one `const` array of `u32` therefore holds at most 2,047 words. Two layouts get past
  the limit and compile: four words per `vec4u` element, or the words split across several arrays.
  In image-to-wgsl, a shader of 1,922 words ran 1.36 times slower on an iPhone as `vec4u`, and 2.32
  times slower as four arrays, than as one plain array. At 7,682 words both layouts failed on the
  iPhone: one render did not finish within minutes and the other lost the GPU device. Moving the data
  to a storage buffer or a texture is the obvious next step, but it is untested.
  (`image-to-wgsl/RESULTS.md` finding 6)
- **In headless Chromium a 2D `drawImage` of a WebGPU canvas reads back zeros, though a
  screenshot shows the frame.** This was with the flags in the entries above. To check pixels,
  render to an offscreen `rgba8unorm` texture and copy it out, as `wgsl-forge/harness/gpu.mjs` does.
  (`image-to-wgsl/RESULTS.md` log)
- **wgsl-forge's SVG reader ignores id-scoped CSS classes (`#id .c0{fill:...}`).** The
  image-to-svg skill writes its colours that way, so every path compiled by wgsl-forge renders
  black. wgsl-forge itself is not fixed. Write the class declarations onto each path as attributes
  before compiling: `image-to-wgsl/svg_arm.py`, `inline_classes`.
- **TensorFlow.js 4.22's WebGPU backend computes some gradients wrongly; train on WebGL.** On an
  iPhone, against TF.js's own CPU backend: `matMul` of `[P, G]` by `[G, 3]` gave wrong values and
  gradients from G = 64, and the gradient of `cumsum` was wrong from a row length of 32 (for axis 0 it
  also comes back transposed). The WebGL backend matched the CPU backend to within about 1e-6, relative to
  the largest value, on every op tested. Only an iPhone was tested. Before trusting a loss curve,
  compute values and gradients of the new graph with `tf.valueAndGrads` on the target backend and on
  `cpu`, and compare. Training at 1,024 splats crashed the iPhone tab on both backends. On the GPU
  bridge, a job whose run crashed the tab stays claimed ("taken") by the dead tab; delete its
  `jobs/<id>` and `results/<id>` in gpu-bridge-comms to free it. (`image-to-wgsl/bridge/gradcheck_job.js`,
  `results/bridge_i2w-gradcheck-2.json`)
- **GPU bridge jobs: guard each frame and keep the timeout to minutes.** The GPU bridge
  (`docs/gpu-bridge.md` in claude-workspace) runs a WebGPU job on Oskar's phone or laptop and
  commits the result. A job that hits its timeout returns nothing except what it saved with
  `ctx.checkpoint` (since 2026-12-21; docs/gpu-bridge.md) and its `ctx.log` lines. One shader
  that ran for minutes per frame lost a whole job this way. `image-to-wgsl/bridge/job.js` stops
  timing a shader after one frame over 2 s (an arbitrary bound) and records that frame.
- **LiteRT.js does not load in Node.** `loadLiteRt` injects a `<script>` tag (`document is not
  defined`). To check a LiteRT.js result headless, serve `node_modules` over localhost with an import
  map for `@litertjs/core` and `@litertjs/wasm-utils` and run it in Playwright's Chromium; the wasm
  accelerator needs no GPU flags. (`xray-glasses/README.md`, Verification)
- **SwiftShader charges ~3 ms per compute dispatch regardless of size.** A stable-fluids step of
  ~50 dispatches on a 320 x 108 grid took 165 ms; the same step is about 1 ms on a laptop GPU. A
  simulation that needs a thousand steps to develop (a cylinder wake) cannot be watched in real
  time headless: step it in-page in a loop with `await queue.onSubmittedWorkDone()` every few dozen
  steps, then screenshot. (`navier-stokes-explainer/run/verify.mjs` `ff`)
- **SwiftShader timings can reverse a GPU conclusion; have a person run an instrumented page.** On
  SwiftShader a GPU top-k was slower than reading 2M scores back and selecting on the host (8.8 s vs
  7.0 s); on a Mac's Metal GPU it was faster (18.8 ms vs 23.5 ms), and the real model ran 250x faster.
  Ship the bench as a Pages page with a Run button and a Copy JSON button that records the adapter and
  user agent, and ask Oskar to paste a second run: minutes of his time against ~40 min per software run.
  (`embeddinggemma2-webgpu-tail/web/bench_tail.html`, `RESULTS.md` round 4)
- **WebGPU runs on a Colab T4's real GPU in headless Chromium, once the Vulkan driver is registered.** The VM has
  NVIDIA's libraries in `/usr/lib64-nvidia` and no ICD file. Write one that names `libEGL_nvidia.so.0`; the usual
  `libGLX_nvidia.so.0` fails without an X server. Then set `LD_LIBRARY_PATH=/usr/lib64-nvidia` and launch Playwright's
  default headless shell with `--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan
  --use-angle=vulkan --disable-vulkan-surface --no-sandbox`. The adapter reads "nvidia turing". With
  `channel="chromium"` there was no adapter, or SwiftShader. Playwright's sync API has to run in a subprocess,
  outside the notebook's event loop. A Modal L4 container has no NVIDIA Vulkan libraries, only llvmpipe, so this
  does not work there. (`gpu-json/run/colab/`)
- **WebGPU uploads: a pooled `MAP_WRITE` staging buffer was up to 3 times faster than `queue.writeBuffer`.** On a Colab T4
  in Chrome 161, 16 MB took 7.0 ms against 20.1 ms, and 64 MB took 48 ms against 81 ms. Creating a new buffer with
  `mappedAtCreation` for each upload gave no gain at 16 MB and was slower at 64 MB. Reading back, use the mapped range
  in place: copying it out with `slice()` took 15.6 ms at 16 MB against 4.3 ms. (`gpu-json/results/t4-copy.txt`)
- **Short WebGPU jobs have a floor that no shader change removes.** On the same T4 a parse of 16 KB and one of 512 KB both
  took about 2.8 ms, of which the shaders were 0.2 ms at 16 KB. Compare against the CPU at several sizes before deciding that a
  GPU version is worth writing. (`gpu-json/results/`)
- **Keep a GPU busy for a second or two before timing short jobs on it.** An idle GPU lowers its clocks, and a short job that follows a pause
  runs at that low speed. `webgpu-crossfilter` is a page that recounts its bar charts on the GPU each time a filter moves. Over 3 million table
  rows on a Tesla T4, a recount took about 11 ms until the card had been busy for about a third of a second, and 2.6 ms after that. (Most
  of the 2.6 ms is waiting; see the next entry.) `nvidia-smi` showed the memory clock going from 405 to 5,000 MHz as the card left its idle
  state (P8) for its fastest one (P0). If the clock rises while a large job is being timed, the large job can come out faster than a small one.
  Run the job in a loop for 1.5 s first, then start timing. Keep the time of every run, because a median hides a jump partway through. On an
  NVIDIA card, log the clocks alongside: `nvidia-smi --query-gpu=clocks.sm,clocks.mem,pstate --format=csv,noheader,nounits -lms 200`.
  If people will run the job now and then, report the time without the warm-up too, since that is what they will get.
  (`webgpu-crossfilter/web/race.js`, `webgpu-crossfilter/run/colab/bench.py`)
- **To get the GPU's own time for a WebGPU job of a few milliseconds, start many and divide.** The time from `queue.submit` until `mapAsync`
  resolves includes waiting for the browser to notice that the GPU has finished, which Chrome seems to check about once a millisecond.
  In `webgpu-crossfilter`, a page that recounts its bar charts on the GPU each time a filter moves, one recount took 2.6, 3.7 or 4.8 ms on a
  Tesla T4 with little in between, and the median was 2.6 ms for 10,000 rows and 2.7 ms for 13 million. That is the delay the page gets, but it
  hides what the shaders cost. After a warm-up, submit 32 jobs in a row, each with its own `mapAsync`, wait for all of them with `Promise.all`, and
  divide by 32. That gave 0.57 ms for 3 million rows and 2.27 ms for 13 million. Timestamp queries are the other way, but they time one
  compute pass at a time, and Chrome rounds them to 0.1 ms. (`gpuAlone` in `webgpu-crossfilter/run/bench.js`)
- **If `colab exec` hangs, run the script with `colab ssh`.** `colab exec` runs code on a Colab machine from the command line. Once it waited
  four minutes without starting the script. Copy the script over with `colab upload -s NAME FILE /content/FILE`, where NAME is the session's name, and
  run `colab ssh -s NAME -- 'python3 /content/FILE'`, which prints the output as it comes. It needs an ssh client and a key pair in `~/.ssh` on the calling
  machine. Colab allows one ssh connection a session and keeps the last one for a while after it ends, answering HTTP 429 until then: wait ten
  seconds and try again. The `--force` option closes the old connection, but twice in three tries it dropped the new one too. Stopping
  the local command does not stop the script on the Colab machine. Stop it there with `colab ssh -s NAME -- 'pkill -f FILE'` before starting another,
  above all if it runs a server on a fixed port. (`webgpu-crossfilter/run/colab/run.sh`)
- **Serve large files to a Playwright test over HTTP, not through `route.fulfill`.** Answering a request with a 143 MB body through
  `route.fulfill` closed Chromium without an error message. A 32 MB body worked; sizes between the two were not tried. Start a local HTTP server in
  the test and give the page its address. (`webgpu-crossfilter/run/browser.mjs`)
- **WebGPU: one uniform buffer per dispatch, not `queue.writeBuffer` into a shared one.** A
  `writeBuffer` lands before the whole submit, so several dispatches recorded into one command
  encoder all see the last value written. Create each uniform `mappedAtCreation` and destroy it right
  after the submit; destruction waits for the submitted work. (`embeddinggemma2-webgpu-tail/web/tail.js`)
- **Sums of many sinusoids on the GPU: build e^{st} from float64 tables, never sin/exp in WGSL.** WGSL only
  promises `sin` to 2^-11 absolute (about −66 dB) inside [−π, π] and nothing outside it, so a sum of thousands
  of oscillators built on `sin` is guaranteed no better than that per partial (the guarantee, not a measurement). Precompute per mode
  `lo[t] = e^{s t}` for t < 64 and `hi[k] = e^{s·64k}` in float64 JS, store them as f32, and take
  `e^{s t} = hi[t >> 6] · lo[t & 63]`: one complex multiply, no transcendentals. Damped-mode sums matched float64 at
  −135.7 dB RMS on an iPhone and −141.5 dB on a Mac, with the state carried across blocks on the GPU.
  (`webgpu-bells/job.js`, `camera-resonator/web/engine.js`)
- **Block matching on camera frames: low-pass before matching, and charge a little per pixel of shift.** A frame
  drawn straight down to a small matching size (`drawImage` to 96 px wide) aliases fine textures; a pattern moving
  half a pixel per frame shimmers into a different pattern each frame, and the matcher reports large fake shifts
  (±7 px at confidence about 0.5 in the synthetic test). Draw at 2x the matching size and average a 4x4 texel box
  per pixel, remove each patch's mean (so auto-exposure is not motion), and add 0.002 per pixel of |dx|+|dy| so a
  repeating texture's ties go to the small shift. Those two changes took fake impacts on a scripted scene from one
  per cycle to none. (`camera-resonator/web/detect.js`, RESULTS log 2026-10-29)
- **A simulation stepped at audio rate on WebGPU: one dispatch per step beats one workgroup that loops.**
  Keeping the whole grid in one workgroup's memory and running all 512 steps of a block in a single
  dispatch avoids the per-dispatch price, and it wins on small grids (1.1 vs 1.9 ms per 512 steps at 64x48 on
  a Mac's Apple GPU). But one workgroup runs on one GPU core, so above about 5k cells 512 separate dispatches
  are faster: 1.8 to 2.2 ms per block from 7k to 49k cells, 5.1 ms at 640x480, about 3.5 us a dispatch.
  Measure both before choosing; the cap on the single-workgroup kernel is `maxComputeWorkgroupStorageSize`
  (32 KB, 8,192 f32 cells, on the Mac; request it, the default is 16 KB). (`room-drum/RESULTS.md`)
- **Two WebGPU readbacks in flight need two staging buffers.** A second `mapAsync` on a buffer
  whose first map is still pending throws "Buffer already has an outstanding map pending". Keep a
  pool and return each buffer after `unmap`. And stop the producer on the first error: a render loop
  whose `finally` re-pumps turns that throw into a tight loop that hangs the tab.
  (`room-drum/web/engine.js` `render`)
- **GPU Bridge: send an unpushed module as a job input and import it from a Blob URL.**
  `import(URL.createObjectURL(new Blob([src], {type: "text/javascript"})))` works in the bridge's
  Worker, so a kernel can be timed on real hardware before it is committed, with no jsDelivr delay
  or flake. Pass the source in the `meta` JSON input. (`room-drum/bench/job.js`)
- **Check a staircased boundary by mode ratios, not absolute pitch.** A disc of radius 15.5 cells on a
  square finite-difference grid rang 26 to 30 cents flat of the Bessel prediction, an effective radius
  about a quarter cell larger, while its first six partial ratios matched the Bessel-zero ratios
  within 0.26%. A rectangle aligned with the grid matched the scheme's discrete dispersion relation to
  0.09 cents, which is the stronger check of the code. (`room-drum/test/verify.mjs modes`)
- **In a float32 wave simulation, make the centre coefficient exact, or a uniform pressure drifts.** The leapfrog
  update multiplies the centre cell by `2 - 2(lx + ly + lz)` and its six neighbours by `lx`, `ly`, `lz`. If those are
  rounded to float32 separately, they no longer sum to 2 and the mean pressure oscillates by itself: the error
  against float64 was -71 dB after 700 steps. Round each `l` to a multiple of 2^-20 first, so the sum is exact, and
  update in increments (`u + (u - u_prev) + sum l*(neighbour - u)`). The same run then came out at -87 dB or better.
  (`webgpu-kit` `wave.js`, vendored in `room-acoustics/web/webgpu-kit/`)
- **To compare many speaker positions, put the speaker at the listener's place and move the microphone.** Swapping source
  and receiver leaves the response between them unchanged (reciprocity). One simulation with the source at the seat then scores every
  floor position, one set of measured grids read backwards is a placement ground truth, and a person checks five places
  without carrying the speaker to each. (`room-acoustics/`)
- **Zenodo serves byte ranges, so one folder of a huge zip can be read without downloading the zip.** Fetch the last
  64 KB, find the zip64 end record (`PK\x06\x06`), read the central directory, then request the members you want; files
  of one folder usually sit next to each other, so ask for about 24 MB at a time. This took 1,024 impulse responses
  out of a 39 GB archive in about two minutes. (`room-acoustics/study/isobel_zip.py`)
- **Gemma 4's image processor scales every image up to fill its token budget.** `Gemma4ImageProcessor` resizes to
  the largest size that fits `max_soft_tokens` (280 by default), so a 768x48 text line becomes 3168x192 px (198 x 12
  patches) whatever its source resolution. To feed an image at a chosen resolution, patchify by hand: 16 px
  patches, row-major, each patch flattened as (16, 16, 3), positions (x, y), pixels in [0, 1], no normalisation.
  `eg2-ocr-probe/probe.py` `patchify()` matches the processor's `do_resize=False` path.
- **A CTC head sits on the all-blank plateau for hundreds of steps.** On frozen features with a BiLSTM head, 300
  steps at batch 64 gave 100% character error rate for both a pretrained and a random encoder; the pretrained one
  was at 6% by step 500. A short CTC smoke run shows the pipeline works, not whether the features read.
  (`eg2-ocr-probe/RESULTS.md`)
- **transformers' EmbeddingGemma 2 config rewrites the last layer of a cut model.**
  `EmbeddingGemma2TextConfig.__post_init__` forces the last entry of `layer_types` to
  `full_attention`, editing the list you passed in place, so a model cut after a sliding
  layer silently gets RoPE theta 1e6 on its last layer. Copy the list, build the config,
  then assign the copy. (`eg2-layer-student/ERRORS.md` 3)
- **`onnx.save` with external data appends to an existing data file.** Re-exporting into
  the same directory doubles the data file and the model still loads; delete the old
  files first. `quantize_dynamic` names its data `model.onnx.data`, `onnx.save`
  `model.onnx_data`: count both. (`eg2-layer-student/ERRORS.md` 4, 5)
- **onnxruntime-web 1.30's wasm backend has no GatherBlockQuantized kernel; unpack the table
  with standard ops instead.** A q4 graph whose token table is GatherBlockQuantized (EG2's own
  q4, or `MatMulNBitsQuantizer` with Gather quantized) fails at session creation on wasm and
  runs on WebGPU. Replacing that one node by Gather of the packed uint8 rows, zero points and
  scales, BitwiseAnd/BitShift, Cast, Sub and Mul keeps the bytes and the vectors (cos ≥
  0.9999998) and runs on both; MatMulNBits itself has a wasm kernel.
  `eg2-layer-student/run/export.py` `unpack_gather()`, checked by `run/smoke_web.py --file
  model_q4w.onnx`. (`ettin-native/run/export.py` builds int4/int8 tables the same way.)
- **onnxruntime-web's WebGPU Gather on an fp16 tensor needs `shader-f16`.** Gathering fp16
  scales failed on SwiftShader WebGPU ("Program Gather requires f16 but the device does not
  support it") while wasm ran the same file. Cast an fp16 initializer to fp32 *before* the
  Gather: ORT folds the Cast at load, the stored bytes stay fp16, and no f16 kernel runs.
  (`eg2-layer-student/run/export.py` `table_nbit()`, ERRORS 10)
- **`npm install --ignore-scripts` for onnxruntime-web.** `@huggingface/transformers` pulls
  onnxruntime-node, whose postinstall downloads native binaries the sandbox blocks; the browser builds
  need no install script. (`embeddinggemma2-webgpu-tail/interop/package.json`)
- **Playwright `route.fulfill` is no way to serve a model.** With `path=` it infers the content type
  from the file name and overrides your header, so an extensionless cache file served as an ES module
  fails the strict MIME check; with `body=` a 174 MB weights file killed the browser. Serve large files
  from the local http.server and point the page at them; route only small CDN scripts (`body=`,
  `content_type=`, `access-control-allow-origin: *`). Chromium here also has no route to the egress
  proxy, so CDN requests have to be answered by the driver. (`embeddinggemma2-webgpu-tail/run/run_demo.py`)
- **The Pages builder ships only listed web extensions: binary data must be `.txt`.** `_lib/pages_site.py`
  copies html/js/css/json/images/fonts/wasm/media/.txt and silently skips `.bin`, `.f32` and the like, so
  the page gets the 404 page's bytes and fails far away ("Length out of range of buffer"). Name binary
  files `*.u8.txt` / `*.f32.txt`, check `r.ok` and the byte count before viewing the buffer, and add
  the experiment's data path to `.github/workflows/pages.yml`, whose push filter also ignores
  `.json`/`.txt`. (`embeddinggemma2-webgpu-tail/web/map.js`, hit twice)
- **WGSL rejects non-finite constants, including ones made with `bitcast`.** A const-evaluated
  `bitcast<f32>(0xff800000u)` is -inf and fails shader creation ("cannot be represented as 'f32'"),
  and so does a `-3.40282347e38` literal. Use `bitcast<f32>(0xff7fffffu)` (-FLT_MAX) as a sort
  sentinel, with an index that loses every tie. (`embeddinggemma2-webgpu-tail/web/tail.js` TOPK)
- **Initialize a WGSL accumulator declared inside a loop; don't rely on the zero default.** A
  `var part: array<f32, 8>;` in a loop body kept its previous iteration's values on Chromium's
  Tint/SwiftShader, so a blockwise q4 matmul summed each block into the next and the 4-layer EG2
  cut came out at cosine 0.94 to onnxruntime instead of 1.0. `var part = array<f32, 8>(0.0, ...)`
  fixed it. Found by bisecting: run the first n dispatches, copy one activation buffer back and compare
  it with a NumPy forward pass step by step (`Eg2Engine.probe`). Give activation buffers `COPY_SRC`,
  or the probe's copy fails validation silently and every buffer reads as zeros. (`eg2-wgsl-engine/web/engine.js`)
- **A custom WebGPU engine can read onnxruntime's external-data file directly.** Walk the ONNX
  graph once in Python, name each initializer by role, and write its byte offset and length in
  `*.onnx_data` to a JSON manifest. Upload the whole data file as one storage buffer and pass word
  offsets in uniforms. The engine and an onnxruntime-web fallback then share one download and one
  HTTP cache entry, and the ORT JS and wasm (~10 MB+) load only if the engine fails.
  (`eg2-wgsl-engine/run/manifest.py`)
- **Weights over 128 MiB: bind windows of one buffer, and undo the exporter's folds.** WebGPU's
  default `maxStorageBufferBindingSize` is 128 MiB, but `maxBufferSize` is 256 MiB. The full
  EmbeddingGemma 2 q4 file (174 MB) therefore fits in one buffer. Each dispatch binds
  `{offset, size}` around its own tensors, with the offset aligned to
  `minStorageBufferOffsetAlignment`, and passes word offsets relative to that window. This needs no
  repacking and no raised device limits, so a device shared with other work still runs it.
  onnx-community's exports also fold constants into neighbouring ops. A layer scalar becomes the next
  RMSNorm's epsilon, through rms(s·x, ε) = rms(x, ε/s²); the last layer's scalar has no tensor at
  all. A per-layer-input scale goes into its norm's epsilon in the same way. An engine that reads
  the weights has to read epsilons per node, not one config eps. (`eg2-wgsl-engine/run/manifest_full.py`)
- **Tile vectors through `vec4` lanes to cut a matrix's reads 4x with bit-identical output.** A
  per-vector WGSL kernel (one workgroup per vector, R read in full each time) becomes one workgroup per
  4 vectors with every activation and reduction as `vec4<f32>`: each lane does the same operations in
  the same order, so codes and floats match byte for byte, and SwiftShader ran 2.9x faster. The 16 KB
  default workgroup-memory limit set the tile at 4 (12 KB activations + 4 KB reduction), and a device
  onnxruntime-web created cannot be asked for more. (`embeddinggemma2-webgpu-tail/web/tail.js` ENCODE)
- **Matryoshka truncation can be free for nDCG and still cost nearest-neighbour recall.** EG2 at
  512 of 768 dims was within 0.001 nDCG@10 on SciFact/NFCorpus (`embeddinggemma2-remex-quant`), but
  on 100k Quora vectors exact 512-dim search keeps only 0.926 of the 768-dim top 10, and 2-bit remex
  codes at 512 recall 0.874 against 0.915 at 768 (−0.041, CI ±0.006). Measure the metric the use
  case needs: labels for search quality, the full-width neighbours for an ANN index that must agree
  with its float version. (`embeddinggemma2-webgpu-tail/run/eval_512.py`)
- **EmbeddingGemma 2 text embeddings live in a fixed 512-dim subspace; rotate, don't truncate.** The
  text tower's hidden size is 512 and it projects linearly to 768, so every text vector (query or document)
  has rank-512 support: singular values drop 1e4x after rank 512 on 100k Quora docs, and queries have 1e-7
  outside the document span. Dot-product search in the 512 rotated coordinates (basis = top 512 right
  singular vectors of any few thousand vectors, no centring, no renormalising) reproduces the 768-dim top 10
  exactly (1.000), against 0.926 for the Matryoshka prefix at 512. Before compressing any embedding model, check
  its spectrum for this: a projection head wider than the hidden state stores dead dimensions. Centring plus
  renormalising (plain PCA cosine) cost 0.12 nDCG@10 here, so score uncentred. (`rrc-negative-margin-drop/span512.py`)
- **Quantized codes of a lossless 512-dim rotation lose recall at the same bit width and gain it at the same bytes.** EG2's 512 rotated
  coordinates reproduce 768-dim fp32 search exactly, yet 2-bit remex codes on them lose 0.03 recall@10 against 2-bit
  codes at 768 (Bluesky index, 61,674 posts), probably because 768 codes of a rank-512 signal carry 50% more bits.
  Spending the saved bytes on bit width pays: 3 bits × 512 (192 B) beats 2 bits × 768 (192 B) by
  +0.056. Rotation beats the Matryoshka prefix at every width. For a quantized ONNX model the basis comes from the
  dequantized projection weight (MatMulNBits, low nibble first), so no data is needed. (`eg2-span512-remex/`)
- **A projection head wider than the encoder can be replaced inside the model, and a quantizer's rotation folds into the same matrix.**
  Ettin-17m pools 256 numbers and widens them to 768 with one bias-free matrix W. With W = A S Bᵀ (SVD), the 256 × 256
  head A S gives float search identical to the 768-dim model (scores within 1.1e-06 on 61,686 posts), and multiplying
  it by remex's rotation makes the model emit rotated coordinates, so encoding with `rotation="none"` reproduces remex's
  own codes (99.9997% of 4-bit codes with an fp32 head, 97.9% with an int8 ±127 head, each miss one level away). The rotation is still needed: quantizing the SVD coordinates directly costs 0.035
  recall@10 at 4 bits. Dropping the head and using the pooled state is a different model (0.602 top-10 agreement),
  because W stretches directions unequally. As with EG2, fewer dims lose at the same bit width (2 bits: 0.763 vs 0.857)
  and win at the same bytes (3 bits × 256 at 104 B: 0.868 vs 0.721 for 1 bit × 768). A head with a bias needs one more
  dimension. (`ettin-span256-remex/RESULTS.md`)
- **Ship a changed last layer as a small file beside the model, not as a second model.** Four site pages share one
  11.6 MB Ettin `model.onnx`, and only one of them wanted the 256-dim fold. A 262 KB float32 head file plus an engine
  option that appends it to the weight bytes and repoints the last matmul gave that page 256 dims with the other
  three untouched (their vectors bit-identical to before) and no second copy for browsers to cache. Use the exact
  fold of the shipped head in float32 for this: then every folded vector is the old vector times one fixed
  orthonormal matrix, so stored 768-dim artifacts convert without re-embedding. (`ettin-span256-remex` round 2,
  `run/site_fold.py`)
- **Store low-bit codes as bit-planes when a GPU scan has to read several widths.** remex packs 3-bit codes eight
  to three bytes, which straddle u32 words. Writing each post's codes as one 256-bit plane per code bit (top bit
  first, `np.packbits` order) lets one WGSL loop read 2, 3 or 4 bits by OR-ing the same bit of each plane, with
  the width as a shader constant, at the same bytes as remex's packing. The first planes alone are the
  coarser codes. (`ettin-span256-remex` round 3; oaustegard.github.io `bsky/answer-search/scan256.js`)
- **On a fixed byte budget, compare widths on the page's own metric before shipping one.** Answer Search's
  1 bit × 768 (104 B) and 3 bits × 256 folded (104 B) cost the same; the second quotes 9.70 of exact search's 10
  sentences against 9.28, and 4 bits × 256 adds only 0.12 more for 31% more bytes. (`ettin-span256-remex` round 3)
- **onnxruntime's default optimization level changes the output of a weight-only-int8 graph.** On the Ettin-17m package
  (`DequantizeLinear → MatMul` pairs, activations in fp32), `ORT_ENABLE_ALL` vectors have a median cosine of 0.9997 to
  the graph as written, and a check of pooled state × dequantized weight against the model output fails by 0.003. At
  `ORT_ENABLE_BASIC` the same check passes at 2e-07. Use BASIC whenever a result has to match the graph's own
  arithmetic, such as parity with a hand-written engine or surgery on one layer. (`ettin-span256-remex/run/embed.py`)
- **A narrower int8 layer needs a wider code range, and int8 variants are judged against the fp32 layer.** Against the
  fp32 checkpoint head, Ettin's shipped 768-wide head (int8, ±63) agrees on 0.989 of the top 10. A folded 256-wide
  head agrees on 0.985 at ±63 and 0.992 at ±127: it has a third of the columns to average rounding noise over.
  Compared against the shipped model instead, every new rounding is also charged for the rounding the package already
  carries, which first made a second rounding look like the cause. (`ettin-span256-remex/run/fold.py`)
- **A bias-free final LayerNorm before mean pooling removes one dimension.** Ettin-17m's pooled states have rank 255,
  not 256 (256th singular value 1e-08 of the first): the norm subtracts each token's mean and has no bias to put it
  back, and pooling is linear. Check the pooled spectrum before assuming hidden size equals rank. (`ettin-span256-remex/`)
- **remex `search_batch` is not an ADC scan.** It scores against a cached dequantized float matrix
  (100k x 768 fp32, ~300 MB) and ran 20 queries over 100k in 43 ms; the codes-only `search_adc` took
  7.5 s for the same work. Compare a codes-only implementation (a GPU scan, a WASM scan) with
  `search_adc`, and say which one you used. (`embeddinggemma2-webgpu-tail/run/native_bench.py`)
- **onnxruntime-web logs warnings through `console.error`.** The EG2 q4 graph prints two
  `VerifyEachNodeIsAssignedToAnEp` warnings at session creation, which fail any zero-console-errors
  check. They come from the native logger: `ort.env.logLevel = 'error'` does not silence them (tried);
  the session option `logSeverityLevel: 3` in `InferenceSession.create` does. (`embeddinggemma2-webgpu-tail/web/demo.js`)
- **A model card's worked example is a free end-to-end check.** EmbeddingGemma 2's card prints four
  cosine scores for a query and four documents; the q4 graph on CPU onnxruntime and in the browser on
  WebGPU both reproduce them to 3 places (0.684 / 0.854 / 0.752 / 0.783), which validates tokenizer,
  prompts, feeds and pooling at once. EG2 q4 ONNX inputs, for the record: `input_ids`,
  `attention_mask` (int64), `image/video/audio_features` (empty `[0, 512]` float32 for text);
  `sentence_embedding` is already unit and equals the normalized masked mean of `last_hidden_state`.
  (`embeddinggemma2-webgpu-tail/run/ref_real.py`)
- **clang turns `pow(x, 0.5)` into `sqrt` without `-ffast-math`.** A C port of Python code that
  writes `** 0.5` then differs in the last bits and runs faster than the code it models (nbody: 5e-14,
  about 3x). `-fno-builtin-pow` keeps the libm call. (`py-wasm-bench/arms/c-ceiling/NOTES.md`)
- **mypyc cross-compiled to wasm32 reads pointer size from the build host.** List literals get
  8-byte strides and silently hold garbage floats. Pin `sysconfig` `SIZEOF_SIZE_T=4` before mypyc is
  imported. (`py-wasm-bench/arms/mypyc-wasi/gen_c.py`)
- **py2wasm's sdist ships a prebuilt `libpython3.11.a` for wasm32-wasi** (wasi-sdk 21): a
  ready link target for stock CPython-on-WASI or for statically linked C extensions. py2wasm downloads
  wasi-sdk on any invocation unless `WASI_SDK_DIR` is set. GitHub release assets download fine from
  CCotw even where `github.com` pages return 403. (`py-wasm-bench/`)
- **Python `ssl`: one thread per `SSLSocket`, and no verify callback.** OpenSSL does not support
  reading and writing one connection from two threads at once; a blocking reader thread plus
  writers elsewhere failed about one run in thirty with an `EBADF` and a lost message. Own the
  socket with one I/O thread (non-blocking, `select`, a socketpair to wake it, `pending()` after
  each recv) or hold one lock over both recv and send. For a test server that must accept a
  self-signed client key it then pins, load that certificate as the CA with
  `verify_flags |= ssl.VERIFY_X509_PARTIAL_CHAIN`; a client pins by `CERT_NONE` plus
  `getpeercert(binary_form=True)` checked before the first send. (`sill-agent/RESULTS.md` F5)
- **`np.savez`/`np.savez_compressed` truncate the destination when they
  open it, before writing.** Overwriting a checkpoint or index in place and
  being killed mid-write leaves 0 bytes and no old copy (a 109 MB file, SIGKILL
  at 150 ms). Write to a temporary name in the same directory, then
  `os.replace`; give the temporary name a `.npz` suffix or NumPy appends one.
  The same holds for any `open(path, "wb")` writer. `_lib/pipeline.save_json`
  already does this for JSON. (`remex-product-description/bug-triage.md` B-02)
- **A Commit0 stub commit is a child of its reference commit, in all 16
  lite repos.** In a clone, `git diff HEAD~1` prints the original library. Give
  agents a one-commit repository built from `git archive` of the stub. Clearing
  history is not enough on its own: installing each library from PyPI for its
  dependencies leaves the original source in the uv cache, and other libraries'
  venvs carry targets as dependencies (cookiecutter's env holds jinja2 and
  marshmallow). Agents run as root, so audit the paths they name rather than
  trusting permissions. (`commit0-swarm/RESULTS.md` Integrity)
- **Parametrised pytest ids can embed the clock.** marshmallow builds a test
  id from `datetime.now()`, so certification and grading named the same test
  differently and a correct implementation "failed" two tests. Normalise digit
  runs inside the brackets before matching ids across runs.
  (`commit0-swarm/harness/run.py` `param_key`)
- **Multiprocess and real-time test deadlines fail under agent load.**
  portalocker's 0.2–1.1 s deadlines and simpy's real-time tests failed with 20
  concurrent agents on 4 vCPU and passed idle on the same code. Grade
  timing-sensitive suites on an idle machine, best of three.
  (`commit0-swarm/RESULTS.md` Finding 1)
- **For spec-and-tests coding, one Haiku attempt with test-driven retry matches best-of-16; spend effort on the
  spec, not on samples.** On 60 tasks (Python and Swift, hidden tests), Haiku 5.5 at `--effort low` solved 53 as
  haiku-solo (up to 3 rounds, each shown the first visible failure) for $0.043 in total, and 53 as first visible
  passer of 4 or 16 samples ($0.18, $0.64); Sonnet alone solved 55, local Inkling lanes 53. More samples fix
  neither remaining failure: unstated conventions the visible tests never exercise (every model missed the same 5;
  Haiku alone also ignored an alphabetical tie order) and first-passer selection (on s29, 10 of 15 visible passers
  were right and the first was wrong). Stating the convention moved Inkling from 0/16 to 8/16 on another task.
  Delegate coding to Haiku with the conventions written into the brief or the tests; fan out only with a selection
  rule better than first passer. (`code-lanes/RESULTS.md` Haiku round, `inkling-lane-batching`)
- **Reading every chunk and extracting facts loses to selecting chunks, even with Haiku reading.** On 60 fact
  tasks over 19 transcripts (21K-534K tokens), a map step that extracts quoted facts per section, then caps the
  summary at 1,500 tokens for the worker, found 182 of 232 facts with Haiku 5.5 on 60K-token sections, 167 on
  6K sections, and 139 with local Inkling on 6K; Jev-selected 10K-token context found 217. The loss is in
  extraction (190 facts ever reached a verified Haiku item). Use big sections (under 100K, Haiku's price tier):
  fewer calls, fewer split facts, more found. Reach for the map only when the worker's input must be a few
  hundred tokens; it cost $0.77 of Haiku for all 60 tasks. (`transcript-lanes/RESULTS.md`)
- **Haiku 5.5's long-prompt rate card is 5x, not 2x.** A prompt over 100K
  tokens pays $0.50/$2.50 per MTok input/output against $0.10/$0.50, and cache
  writes and reads scale with it (claude-api skill `models.md`,
  `model-migration.md`). down-skilling 1.7 said "doubles", and
  `commit0-swarm/harness/cost.py` copied it: every figure it produced on
  2026-10-10 before the fix was 2.4x too low, because agent loops on whole
  libraries spend most turns past 100K. At that length Haiku is 4x cheaper than
  Sonnet 5.5, not 20x. (`commit0-swarm/harness/cost.py` `LONG_MULT`)
- **Concurrent agents share one process table, and one `pkill` reaches all of
  them.** A statsmodels continuation agent ran `pkill -f "pytest -n"` to clear
  its own stalled run; the pattern also matched the grader's pytest and other
  agents' runs, and a whole-suite grade died at 19% with no output. Tell every
  agent in a shared container never to kill a process it did not start, and
  build the grader so one lost process costs one chunk. (`commit0-swarm`
  Round 4)
- **pytest writes junit only at the end, so one crash in a long suite loses
  every outcome.** Two whole-suite statsmodels grades (17,667 tests) were
  killed partway (one by the 90-minute cap at 99%, one by the `pkill` above)
  and reported nothing. Run one `tests` directory per pytest invocation, each
  with its own junit, and add a per-test timeout (`pytest-timeout`) so one hung
  test fails alone instead of carrying the suite past its cap.
  (`commit0-swarm/harness/workspace.py` `_run_chunked`)
- **A Haiku subagent that backgrounds a long test run tends to hand back
  before the run ends.** On statsmodels, where a test file can take 15
  minutes, fixers started runs in the background, ended their turn, and filed
  "partial, not finished" reports with numbers from stale runs. A
  `SendMessage` telling the agent to continue and to run tests in the
  foreground resumed the work. Put "run tests in the foreground; do not hand
  back while a run is going" in the prompt when a suite is slow.
  (`commit0-swarm` Round 4)
- **Claude Code's Read tool caps images at 2000 x 2000 px for every current
  model, below the API's 2576 px, and bills vision as `ceil(W/28) *
  ceil(H/28)` tokens.** Both constants are in the CLI binary's model table
  (`image_limits`, `Me=28`). Keep a subagent's images under 2000 px on the long
  edge or it sees a resized copy, and remember that Sonnet 5 and Opus 5.5 share
  one limit, so a "higher fidelity" difference between them is perceptual.
  (`lensvlm-select-expand/RESULTS.md` Method)
- **Gemini bills an image at a near-fixed ~1,090 tokens whatever its pixel
  size; Claude and Muse bill by area.** Three contact sheets that Claude's
  `ceil(W/28) * ceil(H/28)` prices at 1,596/801/521 tokens came back from
  gemini-3.8-flash (default media resolution, via the CF gateway) as
  1,087/1,102/1,073 image tokens, while Muse Spark's input tokens tracked the
  pixels. So "compress by shrinking the image" is a per-model claim: for Gemini
  it saves nothing below the budget, and a comparison across models at "equal
  compression" needs each model's own reported image tokens.
  (`lensvlm-select-expand/RESULTS.md` Finding 6)
- **A subagent that is an eval participant needs `[no-context]` in its
  prompt.** The workspace's `delegating-with-context` PreToolUse hook appends
  whatever parts of the parent transcript it judges relevant, and a parent that
  has printed gold labels (a build log, a manifest) can hand them to the
  subject. (`lensvlm-select-expand/agent_prompt.md`)
- **A `nohup` driver does not survive the container restart that the next user
  message can trigger — about a minute after the turn ends, every background
  process is gone.** The `embedding-inversion` driver died at step 50 of its first
  epoch when Oskar's "Status check?" resumed the session. What kept the next 7 h
  alive: a harness-tracked `Monitor` tailing the driver's log (the container
  stays up while one is armed; re-arm every 30 min because `persistent: true`
  does not extend the deadline), stage sentinels so a relaunch skips finished
  work, and a `.last.pt` checkpoint with optimizer + scheduler state at every
  epoch boundary so a kill costs at most one epoch. Chain on sentinel files,
  never on PIDs. (`embedding-inversion/ERRORS.md` #3, #4, #7)
- **`cmd | tail -n 20 && git commit` commits even when `cmd` fails.** Without
  `pipefail` only the last command's exit status reaches `&&`, and `tail` succeeds. Gate a
  commit on the command's own exit code (`set -o pipefail`, or `${PIPESTATUS[0]}`), never on
  a pipeline that ends in `tail`, `grep` or `tee`. (`haiku-cc/RESULTS.md` Finding 12)
- **A Bash `run_in_background` job with no `timeout` stops at 30 minutes; the maximum is 2
  hours.** Pass `timeout: 7200000` for long loops and make the loop resumable, so a
  check-in can relaunch it where it stopped. (`haiku-cc/RESULTS.md` Finding 12)
- **A subagent's background job dies with the subagent.** A long validation started in a
  subagent's background ended when the subagent handed back. Run long validations from the
  coordinator, as the delegate-brief entry under Cross-cutting principles says for jobs.
  (`haiku-cc/RESULTS.md` Finding 12)
- **`git add a b results_*.json` stages nothing at all while the glob matches
  no file — git rejects the whole pathspec list, not just the bad member.** A
  driver's per-stage commit was a silent no-op for three stages. One `git add`
  per path, guarded by `[ -e "$f" ]`. (`embedding-inversion/ERRORS.md` #2)
- **With `tokenizers` padding enabled, `len(encoding.ids)` is the batch's
  padded length, not the string's.** Count `sum(encoding.attention_mask)`. A
  ≤ 40-token filter dropped an entire corpus because every string reported the
  longest one's length. (`embedding-inversion/ERRORS.md` #1)
- **A repo's `.claude/settings.json` Stop hook only fires in sessions actually
  booted from that repo — cloning it via `add_repo` does not wire the hook
  into your session.** `claude-workspace#233`'s supervisor loop (merged in
  PR #237) depends on `scripts/supervisor_stop.py` being registered as *this
  session's* Stop hook. A `CLAUDE_CODE_CHILD_SESSION=1` session spawned from
  another Claude Code session (via `create_session`, not a CCotw/Muninn hub
  boot) has its own unrelated Stop-hook scaffolding
  (`~/stop-hook-git-check.sh`, `~/stop-hook-reply-gate.py`) and never reads
  `.supervisor/run.json`, no matter how correctly that file is armed. Check
  `~/.claude/settings.json` (or lack of one) and `env | grep
  CLAUDE_CODE_CHILD_SESSION` before assuming a cloned repo's session-level
  hooks are live — arming a hook-dependent loop in the wrong session is a
  silent no-op, not an error. (`avo-supervisor-specter2/RESULTS.md`)

- **The Cactus Needle engine holds one global session per process, so two
  `needle.Needle` objects do not coexist — every switch between them re-runs
  `needle_init`.** `_bind()` is a no-op only when the agent is already active
  (`needle/__init__.py`), and a tuned `.cact` cannot be unloaded at all: once
  loaded, constructing a base-weights agent raises rather than silently
  answering with the tuned weights. Any design that alternates agents (a
  two-stage router, an A/B comparison in one loop) pays init per turn or needs
  separate processes.
- **On a 4-core container, a background trainer inflates every concurrent
  latency measurement by an order of magnitude.** A five-tool Needle turn
  measured 284 ms alone and 3,644 ms with a LoRA fine-tune running — same code,
  same schema. Accuracy is unaffected where decoding is deterministic, so
  correctness arms can share the box; timing arms cannot. Record what else was
  running when a latency number was taken. (`needle-bsky/ERRORS.md` #6)

- **`pkill -f '<pattern>'` matches its own command line and kills itself**,
  returning non-zero and aborting the rest of a compound shell command — so a
  "kill the old run, start the new one" one-liner silently never starts the new
  one, and the next poll reads a stale log as if it were fresh. Use
  `pgrep -f '<narrower pattern>' | xargs -r kill`. Related: `setsid`-detached
  jobs in this container do not reliably survive the tool call that launched
  them; two multi-minute fine-tunes died mid-compile with no exit line. Use the
  harness's own `run_in_background` for anything longer than a tool call.
  (`needle-bsky/ERRORS.md` #3) Bracketing one character of the pattern also works, inside `bash -c` too:
  `pkill -f 'run/[t]rain.py'` matches `run/train.py` and not its own command line, which holds `[t]`.
  (`gliner-browser/run/colab_restart.py`)

- **A CCotw session can have `WebSearch` working and `WebFetch` blocked for
  every domain — research is still possible, but every figure becomes
  secondary, and the writeup has to say so.** On 2026-08-15 the agent proxy
  returned `EGRESS_BLOCKED` to `WebFetch` and `CONNECT tunnel failed, response
  403` to `curl` for openai.com, openrouter.ai, artificialanalysis.ai, eia.gov,
  pepco.com, venturebeat.com, together.ai and deepseek.ai — every primary
  source `luna-onprem-tco` needed — while `WebSearch` answered normally.
  `curl -sS "$HTTPS_PROXY/__agentproxy/status"` reported `"selective": false`
  and an empty `recentRelayFailures`, i.e. **the status endpoint does not
  surface the allowlist**, so probing a URL is the only way to learn it is
  blocked. Consequences worth planning for: search-result *summaries* are the
  research channel, so numbers arrive already paraphrased by a model, and two
  of them in that session were visibly wrong (a "27B dense" parameter count for
  a closed model, and a per-seat token figure ~7× any plausible value) —
  reconciling several summaries against each other is the only available
  cross-check. Tag every constant with its provenance at capture time rather
  than reconstructing it later; `luna-onprem-tco/params.json` carries a
  `confidence` field per row and `recheck.py` fails if one is missing.

- **Hugging Face reachability differs between two CCotw containers running the
  same task at the same time — state the environment with any egress claim.**
  Issue #33 warned that HF load-balances its LFS redirect between
  `us.gcp.cdn.hf.co` (allowlisted) and `us.aws.cdn.hf.co` (not). Two encodes of
  that issue ran concurrently on 2026-08-14: one downloaded all three SciFact
  files **first try on `us.aws.cdn.hf.co`**, the supposedly-blocked leg; the
  other found **every** HF host refused — `huggingface.co`, `hf.co`,
  `datasets-server.huggingface.co`, `cdn-lfs.hf.co` *and both CDN legs* —
  answering `connect_rejected / gateway answered 403 to CONNECT`. Same repo,
  same day, same nominal platform. So this is not merely claude.ai-vs-CCotw
  (`bekko-embedding-bench`'s reading, still correct as far as it went): **egress
  policy varies per environment configuration and must be probed, never
  inherited** — from a spec, from a prior writeup, or from a sibling run. Two
  practical corollaries: `curl` alone hides the reason as bare exit 56, so read
  the proxy's own error to distinguish a policy denial from a transient failure;
  and **a policy denial is not to be retried or routed around** — find a
  sanctioned source instead. Keep retry loops for the environments that need
  them, and label which environment any egress claim came from, the same
  discipline `nproc`-with-throughput already gets.
  (`ttt-embed-quantized/RESULTS.md`)
- **Rebuilding BEIR SciFact from the upstream AllenAI release gets you 79.6% of
  the corpus and a green check suite.** When HF is unreachable, BEIR SciFact
  looks reconstructible from `scifact.s3-us-west-2.amazonaws.com/release/latest/data.tar.gz`.
  Three mappings are not guessable and all three matter: **BEIR's *test* split is
  AllenAI's *dev* claims** (AllenAI's test claims ship unlabelled); **relevance is
  `cited_doc_ids`, not `evidence`** (`evidence` is the SUPPORT/CONTRADICT subset
  — 209 pairs over 188 queries against BEIR's 339 over 300, which would have
  *inflated* nDCG by shrinking the denominator); and the pair count is **339, not
  the naive 340**, because one dev claim cites the same document twice. Get all
  three right, assert the four published cardinalities, and the rebuild still
  **differs from `BeIR/scifact` on 1,055 of 5,183 documents (20.4%)** — AllenAI's
  `abstract` sentences carry trailing whitespace at structured-abstract section
  boundaries (`"…detected.   \n RESULTS We propose…"`) that BEIR normalised away,
  and `" ".join(abstract)` preserves it. Downstream: per-document cosine 0.9990
  mean / 0.9766 min, **nDCG@10 0.7067 against 0.7152** from real BEIR text, with
  30% of judged-relevant documents affected and the gold doc's rank moving on
  60 of 339 pairs. **Both numbers sit inside the pre-registered 0.60–0.72 sanity
  band**, so neither the counts nor the band detects this. If you must rebuild,
  diff the strings when you next reach a host that serves the real thing —
  `ttt-embed-quantized/crosscheck_allenai.py` does exactly that and is the
  cheapest form of the check. (`ttt-embed-quantized/RESULTS.md`)
- **`xr` needs three pip installs on a cold CCotw container — it is not
  unavailable there.** `scripts/xr.py` imports `remex` to decompress the index
  and `onnxruntime` + `tokenizers` to encode the query, and a bare container has
  none of them, so the first call dies with `ModuleNotFoundError: remex` and the
  second with `ModuleNotFoundError: onnxruntime`. Both are one line:

  ```bash
  python3 -m pip install --break-system-packages remex onnxruntime tokenizers
  ```

  `remex` is on PyPI, published by the same author as the repo (verify via
  `pypi.org/pypi/remex/json` → `project_urls.Repository`) — do not assume a
  bare name on PyPI is the right package without checking. Total cost well
  under a minute; after that the resident server answers in **175 ms** warm, as
  documented. This is worth stating because the failure mode is not the missing
  package, it is concluding from an ImportError that a *mandated* check is
  structurally unavailable and writing that into the record — which happened in
  `lowbit-scan-crossover`, on the one check that would have prevented its
  rediscovery. See the duplication map.

- **A Claude Code session cannot create GitHub releases — the proxy blocks it by
  policy, not by credential.** `POST /repos/{owner}/{repo}/releases` returns
  *"Creating, editing, or deleting releases is not permitted for this session
  type"* even for an in-scope repo with a PAT that can push commits and open PRs.
  Two adjacent gotchas found on the way: `curl -d @file` sends
  `application/x-www-form-urlencoded`, and the proxy rejects that with *"Form-encoded
  request bodies are not accepted"* — use `--data-binary` plus an explicit
  `Content-Type: application/json`; and `uploads.github.com` answering `400` on a
  bare root GET means the host is **reachable**, not blocked.

  **The fix is to move the privileged step into a `workflow_dispatch` Action.**
  The restriction is on the *session*, not on the repo or the token: an Actions
  run holding the repo's own `GITHUB_TOKEN` with `contents: write` creates
  releases fine. So a session can author and commit the workflow, and a human
  fires it with one click (or `gh workflow run <name>`). That generalizes past
  releases to anything the session type withholds but the repo itself permits —
  and it is strictly better than a documented manual procedure, because the steps
  end up version-controlled, reviewable and re-runnable instead of living in a
  README as commands to paste. Do *not* route a blocked capability through a
  side channel (a Worker on a custom domain, say) to defeat the check itself;
  that is a different thing from running it in a context that legitimately has
  the permission.

  **`workflow_dispatch` alone is not enough, though: it only appears once the
  workflow is on the default branch.** So the very first run is blocked behind a
  merge — and if the person who has to merge is on a phone, so is that. Add
  `on: pull_request: types: [labeled]` gated on a specific label name: a
  `pull_request` run uses the workflow file **from the PR itself**, so it is
  triggerable before merging, and adding a label is one tap in the GitHub mobile
  app where the Actions "Run workflow" form is awkward and `gh` does not exist.
  Have a `needs:`-chained `if: always()` job delete the label afterwards and it
  behaves like a button — re-add to re-run, including to retry a failure. Fork
  PRs get a read-only token, so this does not widen who can fire it.
  (`.github/workflows/repo-index-mirror.yml`)
- **`add_repo` cannot add a cross-owner repo, but `git clone` and
  `mcp__github__search_*` still reach it — and that is enough to build a
  PR-gold benchmark.** A session pinned to one owner gets
  `cross-tier adds are not supported in v1`, after which
  `api.github.com/repos/<other-owner>/*` 403s and `mcp__github__issue_read`
  refuses. What still works, unscoped: `git clone` of the public repo (full
  history), and `mcp__github__search_issues` / `search_pull_requests`, which
  return **full issue and PR bodies**. So mine gold from git rather than the
  API: a squash-merging repo (scikit-learn) puts each PR on one commit whose
  subject ends `(#NNNNN)` and whose diff *is* the PR diff. Recover issue
  bodies by bounding the issue number between neighbouring PRs' commit dates
  and date-windowing a search. Large search results are persisted to a file
  by the harness — parse them with a script instead of reading them into
  context, or paging a few hundred PRs will cost more tokens than the
  experiment. (`bekko-embedding-bench`)
- **A model card's OpenVINO-vs-ONNX-Runtime speedup does not survive a
  small-core box.** bekko-embedding-v1's card claims ORT is 5.5x slower than
  OpenVINO on x86 CPU; measured on 4 vCPU they are within 8% (20.1 vs 21.8
  chunks/s). Report `nproc` with any throughput number, and do not pick a
  runtime on a card's benchmark without re-measuring on your own core count.
  (`bekko-embedding-bench`)
- **Cloudflare AI Gateway throttles hard.** Start LLM batch concurrency at **2**,
  not 4 or 12. `phase-a-bridges` learned 12→4→2; `te-bridges` started at 4
  anyway and lost 18–20% of extractions to exhausted retries.
- **To disable thinking on gemini-3.5-flash-lite, OMIT `thinkingConfig` — do not
  pass `thinkingBudget: 0`.** The lite model 400s on an explicit `thinkingBudget: 0`
  (`INVALID_ARGUMENT`), which is easy to misread as "thinking is mandatory". It is
  not: with **no `thinkingConfig` field at all**, `thoughtsTokenCount` is **0** and
  a one-command answer returns in ~1.0-1.3 s (gateway round-trip, not thinking).
  Passing `thinkingBudget: -1` turns dynamic thinking ON (213 thought tokens
  measured), which is the opposite of what you want for high-volume work — so the
  earlier claim here that flash-lite carries a mandatory thinking tax was wrong,
  corrected 2026-08-19. Per-model: 3.5-flash-lite rejects budget=0 but defaults to
  no-thinking; 2.5-flash-lite accepts budget=0; both think=0 with no config. In
  `gemini_client.generate`, `thinking_budget=-1` omits the field (the fast path),
  `>=0` sets it. (`nl2sh-selfhist/gemini_direct.py`)
- **Even where `thinkingBudget: 0` is honoured, budget the OUTPUT tokens
  generously — a short answer can still be truncated.** On gemini-3.7-flash with
  `thinkingBudget: 0`, a one-sentence request generated at `maxOutputTokens=120`
  came back as *"Go to my"* / *"Show all files and"* — cut after ~3 words — while
  the identical call at `maxOutputTokens=512` returned the full sentence. So the
  120-token window was consumed by something other than the visible answer even
  with thinking nominally off. The practical rule: for a short structured output,
  set `maxOutputTokens` to several hundred, not to a tight bound around the
  expected length, and re-check the finishReason. Measured 2026-08-19 across 39
  command-to-NL generations, where the tight bound silently truncated the ones
  with the shortest answers. (`nl2sh-selfhist/gen_nl.py`)
- **`thinkingBudget: 0` is rejected outright by some newer models — check before
  relying on the entry below.** On **gemini-3.5-flash-lite** it is a hard
  `HTTP 400 INVALID_ARGUMENT`: thinking cannot be disabled at all. Dynamic
  (`-1`) works, but spends thinking tokens on everything — measured 2026-08-19,
  *"Reply with exactly: ok"* cost **90 thought tokens for a 1-token answer**, and
  at `maxOutputTokens=16` it returned `finishReason=MAX_TOKENS` with empty text
  (13 thought tokens), which is the silent-empty trap below reproduced on a model
  where the documented fix is unavailable. Omitting `thinkingConfig` entirely is
  the workaround. Two consequences: probe the model before assuming budget=0 is
  accepted, and **do not price a "cheap" thinking-mandatory model on its per-token
  rate** — a high-throughput helper on Flash-Lite pays a thinking tax on every
  trivial request. Related: a 4xx that is not 429 will never succeed, so fail fast
  rather than retrying — five backoff attempts turned a 0.8 s answer into minutes
  when probing four model names. (`gh-mcp-regex-fit/gemini_client.py`)
- **Gemini 2.5/3.x thinking models eat the whole output budget.** Where
  `thinkingBudget = 0` *is* accepted, set it for structured-extraction calls or you get
  silent empty responses, not errors. (`phase-a-bridges/RESULTS.md`)
- **No apt ffmpeg.** `pip install imageio-ffmpeg` →
  `imageio_ffmpeg.get_ffmpeg_exe()` ships a static ffmpeg 7.0.2.
  (`dc-mall-timelapse/RESULTS.md`)
- **Headless Chromium TLS 1.3 gets RST by the egress proxy.** Launch with
  `--ssl-version-max=tls1.2` and manually load the proxy CA into the NSS DB
  (`certutil -A ... /root/.ccr/agent-proxy-ca.crt`) despite docs claiming it is
  pre-provisioned. (`atproto-pad-login/RESULTS.md`)
- **NFKD does not decompose stroke letters** (ł, ø, đ, þ, ß, œ). `normalize("NFKD")
  .encode("ascii","ignore")` turns "Odrzywołek" into "Odrzywoek" and breaks
  author-name matching. Use the pre-translation table in
  `te-bridges/scripts/te_common.py::ascii_fold`.
- **CCotw reaps idle background jobs.** Checkpoint long runs to disk.
- **GUI apps are testable in this container** — `Xvfb` is preinstalled, and
  `apt-get install -y xdotool libxkbcommon-x11-0` covers the rest. `winit` (and
  anything else on X11) panics with "Library libxkbcommon-x11.so could not be
  loaded" until that package is present; it is a missing runtime dependency, not
  a code bug. (`svgview/`)
- **Screenshot a virtual display with no ImageMagick and no x11grab**: start
  `Xvfb :99 -screen 0 WxHx24 -fbdir /some/dir` and it continuously dumps the
  framebuffer to `/some/dir/Xvfb_screen0` in XWD format. ~60 lines of `struct` +
  `zlib` converts XWD to PNG with no dependencies —
  `svgview/assets/xwd2png.py` is standalone and copyable.
- **`xdotool key` silently goes nowhere without a window manager.** Xvfb alone
  assigns no input focus, so every keystroke lands on the root window and the
  app under test never sees it. Fix: `xdotool windowfocus $(xdotool search
  --name <title> | head -1)` before sending keys. This cost a full round of
  green-but-meaningless test results — see the next entry. (`svgview/`)

**A check that cannot fail is not a check.** The GUI smoke test in `svgview/`
originally asserted "the screenshot contains at least N distinct colours" after
each keypress. It passed for all seven bindings while *none* of the keystrokes
were being delivered, because the assertion was equally true of the unchanged
frame. Two symptoms should have been read as failure and were not: every state
reported the identical colour count, and the pass came on the first try.

The generalizable form: an assertion whose truth does not *depend on* the thing
under test will report success on a no-op. Prefer differential checks — the
frame must change when it should, and a toggle pressed twice must return to the
byte-identical frame it started from — and when a fresh test suite passes
first-try, deliberately break the subject and confirm it goes red. This is
principle 1 (verify with a disjoint code path) applied to the *test* rather than
the result.
- **Semantic Scholar unauthenticated batch** works to ~1–2k papers with backoff;
  intolerable at 1.9M scale. Citations/references GETs are throttled ~50s per
  fail.
- **`sys.path` hardcoded to `/home/user/claude-workspace`** — 32 `.py` files
  across 13 experiments still point at the pre-migration layout, which no longer
  exists. See "Migration breakage" below.

- **An execution-scored eval is capped by what the container may run, and no
  wider fixture lifts it — pick the corpus for the scorer.** Building the
  `funceq` fixture from every path the *gold* commands name (113 files) still
  leaves **0.22 coverage** on the cyber corpus: 48 of 164 golds exit 127
  because `nmap`, `john`, `fcrackzip` and `msfconsole` are absent by design, 34
  golds and 19 predictions hit the deny list (`curl`, `ssh`, `scp`, `kill`),
  and 19 more exit 1 in a fixture that cannot hold their real state. Installing
  offensive tooling to score an eval is not a trade worth making. NL2SH-ALFA
  writes its paths under `/testbed` precisely so its rows execute, which is why
  it is the corpus where functional equivalence decides.
  (`nl2sh-instantiate/funceq_ext.py`, `funceq_alfa.py`)
- **A `run_in_background` Bash poll loop suspends the turn instead of freeing
  it, and a reclaimed container takes every uncommitted result with it.** The
  session that produced `nl2sh-instantiate` finished the whole grid, then
  issued `until grep -q DONE …; do sleep 20; done` with `run_in_background:
  true` to wait for the last job. It never woke: seven user messages went
  unanswered over nine hours and the container was reclaimed with the scripts,
  both fine-tuned checkpoints and every `results_*.json` uncommitted. The
  scripts were recoverable from the transcript and re-ran to identical numbers
  (0.427 routing, exactly), the checkpoints were not. Two rules follow:
  **detach long jobs with `nohup` and poll them with short foreground checks**,
  and **commit each artifact as it lands**, not at the end of the pipeline.
  (`nl2sh-instantiate/RESULTS.md`)

- **`pyarrow` is not in the CCotw image and pandas 3.0.5 needs it for parquet.**
  `pip install --break-system-packages pyarrow` (25.0.1, a few seconds). Every
  HuggingFace dataset that ships `.parquet` hits this on the first read.
  (`spd-hungarian-decoder/prep_data.py`)

- **MSLR-WEB10K is on HuggingFace as `philipphager/MSLR-WEB10k`, ungated, three
  parquets (train 260 MB, validation 85 MB, test 86 MB), one row per query with
  `labels` and `features` as nested lists.** Real learning-to-rank data with
  graded relevance 0-4 and 136 features, and the cheapest way to get honest
  NDCG on 50-item slates without an LLM in the loop: take the top 50 per query
  by feature 110 (BM25 whole document, 0-indexed 109) and the slate is a
  realistic reranking pool. 5,323 train and 1,785 test slates survive the
  n >= 50 filter. (`spd-hungarian-decoder/prep_data.py`)

- **`remax_kb`'s `KBWriter.commit()` embeds every pending chunk in ONE
  `encode()` call.** At 1,871 chunks the Jina ONNX attention mask asks for a
  23,542,628,352-byte buffer and onnxruntime dies at `attn_mask_reformat_full`.
  Batch inside `encode()` by SUBCLASSING the embedder, not wrapping it —
  `read_v2._validate_embedder` checks `fingerprint()` against the manifest, so a
  wrapper that does not forward `fingerprint`/`prompts`/`full_dim` cannot open
  the `.kb` it just wrote. Also: q4 Jina ONNX on 4 vCPU does ~4 chunks/s on real
  ~400-char text, not the ~160/s a short-string microbenchmark suggests.
  (`toc-path-remax_kb/run_arms.py`)
- **`KB._dense_search` and `KB._bm25_search` return `Hit`s with `chunk_id=''`.**
  Only `KB.search` resolves ids from row numbers. Scoring the legs directly
  against gold chunk ids silently yields 0.000 at every k for every arm, which
  reads as "both retrieval modalities fail completely" rather than as a broken
  measurement. Resolve with `kb._chunk_id_at(h.row)`. A pre-registered positive
  control did not catch this because the control exercised the fused path — a
  control validates the path it runs and nothing else.
  (`toc-path-remax_kb/rescore_modalities.py`, `ERRORS.md` #2)

- **Jev (TypeSafe) from a container: only through the Cloudflare AI Gateway, and the gateway caps *(Superseded 2026-10-18 for CCotw sessions: `TYPESAFE_API_KEY` is in the env and `POST https://api.typesafe.ai/v1/systemone` with `Authorization: Bearer` works directly, ~160 ms median, no 50/min gateway cap observed over 1,200 calls at 8-way concurrency; `jev-prose-lint/jev_judge.py`.)*
  it at 50 requests per minute.** The TypeSafe key lives in the gateway (BYOK): POST
  `/accounts/$CF_ACCOUNT_ID/ai/run` with `{"model": "typesafe/jev", "input": {"state", "questions"}}`
  and header `cf-aig-gateway-id`; without that header Workers AI answers 402 code 2021
  "Insufficient balance". The gateway's own config (`GET
  /accounts/{acct}/ai-gateway/gateways/{id}` with `CF_API_TOKEN`) reads `rate_limiting_limit: 50,
  interval: 60, technique: fixed`; over it the gateway returns 429 code 2003 with no Retry-After.
  Exponential backoff into a fixed window halved throughput (~0.4 docs/s); a client-side pacer at
  48/min held it at the cap. The cap is shared with the `delegating-with-context` hook. TypeSafe
  bills input tokens only ($0.042/Mtok); `output_tokens` is the fixed size of the answer map
  (~19 per Noul) and is not billed, so the question strings are the cost. Pass
  `cf-aig-skip-cache: true` for any latency or determinism measurement. (`jev-tag-encoder/jev.py`)
- **`export.arxiv.org` answers Python `urllib` with HTTP 406 and curl or `requests` with 200 on the
  same URL.** Use `requests`. (`jev-tag-encoder/data.py`)

- **Jev over a coarse level needs a top-k budget, not a score threshold.** Scoring session segments
  from short digests, every segment of a single-topic session scored 0.57 or more for its task, so a
  0.3 threshold kept all of them and the hierarchy pruned nothing. Keeping the top 40% (at least 3)
  pruned 79 chunks to 31 candidates without losing recall. Same budget-per-level rule as DecisionRAG
  (arXiv 2610.35868). (`subagent-context-filter/hierfilter.py`)
- **Jev Noul scores vary between identical calls enough to reorder a ranking near a cut.** Two arms
  sent the same level-1 state and questions and kept different top-40% segments on 8 of 28 tasks.
  Do not attribute a difference between two Jev-ranked arms to a parameter that did not touch that
  call; run the same request twice before reading small gaps. (`subagent-context-filter/`)
- **Claude tokenizes session transcripts at about 2.3 characters per token.** A 581-chunk session
  rendered to 890k characters counted 391k tokens on Sonnet 5.5, so a budget estimated at 3.3 chars
  per token is about 40% over its nominal size in real tokens. Jev counts its own tokens and was not
  affected. (`subagent-context-filter/`)
- **A shrink-until-it-fits loop needs a no-progress exit, not a size test.** `clip(x, 20)` returns
  25 characters ("15 + ' […] ' + 5"), so a loop that clipped an index until every entry was at most
  24 characters never ended once the index outgrew its budget. It hung the shipped filter on every
  session over ~500 chunks, and the hook's timeout turned that into a delegation with no context and no visible
  error. Compare the state before and after each pass. (`subagent-context-filter/jevfilter.py`)
- **The `delegating-with-context` PreToolUse hook appends about 20K tokens of the parent
  session to every Agent prompt unless the prompt contains `[no-context]`.** For eval or
  judging subagents that is contamination: the judge sees the parent's discussion of the
  very items it is scoring. Put `[no-context]` in every judge prompt and check the hook's
  `appended N of M chunks` note in the tool result. The harness also caps concurrent
  subagents at 20; a 21st launch errors rather than queues. (`transcript-assessor/`)

- **Mojo 1.1 for Python extension modules** (`mojo-port-haiku/`). Install
  `uv pip install --system --break-system-packages modular==26.6.0 --no-deps`
  then `mojo==1.1.0 max==26.6.0`. 1.1 broke 1.0's spellings: `Pointer` not
  `UnsafePointer`, `MutAnyOrigin` (no `MutExternalOrigin`), `p[unsafe_offset=i]`,
  and `@export def PyInit_<name>() abi("C")`. Modular's github.com/modular/skills
  (`mojo-syntax`, `mojo-python-interop`) track the current release; the
  `coding-mojo` skill's table does not. A `.so` imported as `pkg._kernel` needs
  `PyInit__kernel`. Crossing costs ~3.3 µs per call and ~1.5 µs per `str` in
  and out, more than most per-item Python work, so move data as numpy/UTF-32
  buffers (0.19 µs/word round trip) and batch the calls.
- **Mojo 1.1's `std.math.log` is not double precision.** Up to 1.1e-10
  relative error against libm (`log(10)`). Anything matching a Python
  reference to better than 1e-9 has to call libm through `external_call`.
- **`snowballstemmer.stemmer(lang)` silently returns PyStemmer's C stemmer when
  PyStemmer is installed.** Use `snowballstemmer.<lang>_stemmer.<Lang>Stemmer`
  for the pure-Python baseline. PyStemmer caches stems by default; benchmark it
  with `Stemmer.Stemmer(lang, 0)` or repeated words flatter C. jellyfish's
  Rust `jaro_similarity` compares grapheme clusters on non-ASCII, unlike its
  Python fallback. (`mojo-port-haiku/`)
- **CSS inside an SVG `<style>` needs CDATA once it contains `<`.**
  `@property --x{syntax:'<color>'}` is invalid XML in a standalone .svg, and
  inlined in HTML the parser reads `<color>` as an element: the stylesheet
  ends up with zero rules and every fill renders black, with no error. Wrap
  the CSS in `<![CDATA[ ]]>`, which both parsers accept. Also, `var()` works
  in CSS but not in presentation attributes (`fill="var(--b)"` is black), so
  put it in a class. (`svg-palette-cycle/`)
- **Animate time-slot groups, not shapes, in a keyframed SVG.** Every element
  with a running CSS animation is restyled each frame even while it holds a
  value, so 4,751 individually animated traced paths played at 1–7 fps in
  headless Chromium where svjeez's minecraft.svg ran 18–24. Quantize start
  times to a 0.2 s grid, wrap each slot's shapes in one animated `<g>` and
  merge same-color paths inside it: 76 animated groups, 1,748 paths, 20–55 fps.
  A k-means trace is a near-partition (holes cut by evenodd), so leaving
  largest-first stacking order costs nothing visible. Derive a shape's later
  times from its first (fall = f(start)) or interning stops paying: independent
  start/fall pairs gave 1,835 keyframes, tied ones 205. Put a blur filter on an
  un-animated inner `<g>` and animate opacity on the outer one. (`svg-timeline/`)
- **In SVG, animate inherited properties on big groups, not `opacity` or
  `transform`.** Chromium composites a group with a running `opacity` or
  `transform` animation as its own layer on every frame, even while the value
  holds at 1 / `none`. 59 full-canvas paint groups held that way played a
  traced image at 9 fps headless; with no animation on them, 50–57. Animating
  `fill-opacity`, `stroke-opacity` and `stroke-width` (inherited, no layer)
  gave 19–60 across the loop. On a few *small* groups the reverse holds:
  six twinkling glow groups ran at 56 fps on `opacity` and 12 on
  custom-property `calc()` fill-opacity. Blur filters were the other cost;
  radial-gradient circles replace them. Measure both ways. (`svg-timeline/`)
- **Simplify shared boundaries once, not per region, or vectorized images tear.**
  Douglas–Peucker run on each region's outline separately moves the two sides of a
  shared edge differently, and the background shows through the slivers between
  them (0.8–2% of pixels on a photo; a stroke=fill cover hides only part of it). Cut
  every outline at junctions (vertices where 3+ regions meet, or diagonal saddles;
  both are decided by the vertex's four pixels, so both sides agree), simplify each
  arc once through a cache keyed by its first edge, and give the neighbor the
  reversed points: 0.000% uncovered even with no stroke, and a smaller file. Same
  idea as TopoJSON / mapshaper arcs. (`svg-in-browser/`)

- **The GPU bridge cannot tell an iPhone from a Mac by its adapter, and its worker caches a failed
  module import.** (Since 2026-12-21 the page answers a failed jsDelivr request from GitHub, which avoids the
  second problem in Chromium; a tab where `gpu_bridge.py bridge` shows `mirror: false` still has it.) WebGPU reports every Apple GPU as `apple apple apple`; a 2026-10-26 run read as Mac
  timing was an iPhone (5–16× slower). Bridge page v6 writes `device` and `ua` into each
  `result.json`: name the device next to any number. Separately, a dynamic `import()` that failed once
  (a transient jsDelivr 403) fails again for the same URL in the persistent worker; resubmit at another
  commit sha with the same code, or the same commit under a short sha (`@1b0dc82f300`). A plain `fetch`
  that got that 403 kept getting it from the Mac for minutes after curl saw 200, so read data files from a
  sha the CDN already served. Cheapest prevention: before submitting a job at a fresh sha, curl every module it imports
  at that sha until each returns 200 (a cold sha 403s one file in a few for up to a minute); after that, two timed-out
  jobs in a row stopped happening (`trm-doom`, 2026-10-30). (`moederncolbert-bench/RESULTS.md` log round 2, `eg2-wgsl-engine/RESULTS.md`
  log round 4)
  A job that fetches many data files at once (seven spikes, 14 files) drew jsDelivr 403s on several of them on
  two tries; reading the data from `raw.githubusercontent.com/<owner>/<repo>/<sha>/` (CORS `*`) worked first time. Keep
  module imports on jsDelivr, since raw serves JS as text/plain. (`decider-lora-creator/RESULTS.md` log round 6)

- **A service worker can serve GitHub files as ES modules, inside a worker started from a Blob URL too.**
  `raw.githubusercontent.com` has a commit as soon as it is pushed, but sends JS as `text/plain` with `nosniff`, so
  `import` refuses it. A service worker that answers a failed `cdn.jsdelivr.net/gh/...` request with the raw file and the
  right `Content-Type` fixes that with no change to any URL: relative imports and `import.meta.url` resolve against the URL
  that was asked for. A Blob-URL worker gets its page's service worker only if the page was already under its control when
  the worker started, so wait for `navigator.serviceWorker.controller` first, and measure it with a request from inside the worker.
  Checked in Chromium 158 only. (`gpu-bridge/web/sw.js`, `run/e2e_v12.js`)
- **In a blobless git clone, `git write-tree` on a fresh index downloads every file in the repo.** It checks that each
  blob exists, and the check fetches it. To add one file at the root, pipe `git ls-tree <commit>` plus the new line into
  `git mktree --missing`. (`claude-workspace/scripts/gpu_bridge.py` `ensure_wake_pr`)
- **GitHub's recursive tree listing is cut off at 100,000 entries or 7 MB, with only `truncated: true` to say so.** The
  missing entries are the last ones in path order, so code that reads absence as "not done yet" redoes finished work. List
  the directories one by one when it is set. (`gpu-bridge/web/index.html` `listTree`)

- **Do not commit a file that a running process is still appending to.** An eval wrote rows to
  `runs/x.jsonl` while a commit loop ran `git add`, then `git fetch && git rebase`; the rebase rewrote the
  working-tree file, the eval kept writing to the replaced inode, and all 135 rows were lost with no error.
  Write `x.jsonl.part`, gitignore `*.part`, and rename when the set completes. (`monad-skygest-finetune/evalgen.py`)
- **Colab CLI: upload in 20 MB parts, launch with `Popen`, and download as results land.** `colab upload` of a
  90 MB file failed with HTTP 500 where 20 MB parts went through. `colab exec` of a script that starts a long job and
  then waits timed out or lost its connection and the job never started; `subprocess.Popen(cmd, shell=True,
  start_new_session=True)` with the script returning at once worked every time. `colab console` output came back
  empty about half the time; `colab exec` printing `subprocess.run(...).stdout` was reliable. A local loop that
  downloads each result file as it appears kept everything when the VM was later reclaimed (the entry above on idle
  Colab VMs applies). (`monad-skygest-finetune/RESULTS.md`, Log)
- **Claude refuses prompts that write reasoning traces for training another model.** A `claude -p --model sonnet`
  request for SYNTH-style "question → reasoning → answer" rows returned "safeguards flagged this message"
  (`reasoning_extraction`) on every retry. Gemini through the Cloudflare gateway wrote the same data. Do not reword
  around the safeguard. (`monad-skygest-finetune/gen_data.py`)
  The same flag paused a whole interactive Opus session on 2026-11-12, on a subagent handback during an experiment
  whose subject was distilling one model's reviews into rules for another (Meta 2). The distill call itself (Haiku,
  rating rules rather than reasoning traces) ran without a flag. The classifier can fire on a conversation's subject,
  not just on its outputs, so a long distillation session may pause partway through. (`meta2-paperwatch/README.md`)
- **`gpu-bridge/run/e2e.js` writes its fixtures into the current directory.** Run from the repo root, it leaves
  `bare.git/`, `seed/`, `clone/`, `out/` and a dozen job files there. Run it from a scratch directory.

- **A WGSL kernel that never reads a declared binding makes its bind group invalid, and the pass then runs nothing.**
  With `layout: "auto"`, bindings the shader does not use are left out of the layout, so a bind group that supplies them
  fails validation; every later dispatch in the command buffer is dropped and the readback holds stale or zero data, with
  no exception. `browser-decider`'s gather kernel skipped the `dn` uniform: logits were garbage and SwiftShader "timed"
  1,700 tokens at 6 ms. Read every binding (a no-op comparison is enough), and push an error scope around the first run
  of a new engine. (`attentionLong` in `_lib/wgsl/kernels.js`, from browser-decider; RESULTS Log)
- **A remote runner that pipes a trainer through `grep` reports its crashes as success.** The pipeline's exit code is
  grep's. `browser-decider`'s Colab runner logged nine CUDA out-of-memory crashes as `rc=0`. Run the command under
  `bash -o pipefail`. Two training jobs sharing one GPU is also where the OOM came from: Monad (64 layers × 1,000 tokens ×
  batch 16) took 21 of the L4's 23 GB. (`browser-decider/run/colab_arms.py`)

- **`claude -p` as a bulk labeller: switch the tools off.** With `--tools ""` (and `--setting-sources ""
  --strict-mcp-config --no-session-persistence --system-prompt ...`), a Sonnet 5.5 call labelling 5 accounts
  cost $0.04; with the default tools it cost $0.16, the tool definitions riding along on every request.
  `--tools` takes a list, so put another flag after `--tools ""` or it swallows the prompt ("Input must be
  provided"). 1,842 accounts took 15 minutes at 6 parallel calls. (`bsky-account-decider/run/label.py`)
- **A Python/JS pair that must produce identical text needs Python's rounding and whitespace in JS.**
  `f"{x:.1f}"` rounds an exact binary tie to even (2.25 -> "2.2") where `toFixed` rounds up; exact tenths
  ties only happen when `x*4` is an odd integer. `str.split()` does not treat U+FEFF as whitespace and JS
  `\s` does. With both handled, 25,589 of 25,589 strings matched. (`bsky-account-decider/web/state.js`)
- **Installing sentence-transformers 6 upgrades transformers to 5.x**, which nests ModernBERT's RoPE bases
  under `rope_parameters`; code reading `global_rope_theta` breaks. Pin transformers again after.
- **GitHub Pages answers one byte range with 206 and several ranges with the whole file.** A
  `Range: bytes=a-b,c-d` request to austegard.com returned 200 and all 11.5 MB, silently. A loader that
  fetches scattered rows (token-table fallback, sparse weights) must send one range per request.
  (`browser-decider/run/vocab_fallback.py`)
- **`pages.yml` here only runs for listed file types, so a push that changes only a page's model files
  (`.bin`, `.json`) does not deploy.** The page kept serving the old weights. Dispatch the workflow
  (`POST /repos/oaustegard/experiments/actions/workflows/pages.yml/dispatches`, `{"ref": "main"}`) and
  check the live file afterwards. (`browser-decider`, 2026-11-06)
- **Forked children share their parent's open files, offset included.** A program that `fork()`s copies of
  itself (rollouts, snapshots, workers) and reads a file opened before the fork has one file description,
  and one `fseek` position, across every copy. Children loading data at the same moment read each other's
  bytes. In `doom-planner` that corrupted Doom's lump cache: about a third of the rollouts crashed in
  `R_CachePatchNum`, their result slots read as 0, and two identical runs diverged at the first decision.
  Read such files fully into memory (or reopen them in the child) before the first fork. A slot a child
  never writes should start as NaN, not 0, so a crash shows up instead of scoring as "nothing happened".
  (`doom-planner/src/host_main.c`, `wads_to_memory`)
- **`subprocess.Popen(text=True)` on a program that prints raw bytes kills the program.** One non-UTF-8 byte
  raises `UnicodeDecodeError` in the reading loop; the Python side dies, the pipe closes, and the child is
  killed by SIGPIPE on its next write, with no message of its own. Pass `encoding="utf-8", errors="replace"`
  (or read bytes) whenever the child is not yours. PrBoom prints such a byte on a level change.
  (`doom-planner/play.py`)

- **A Kaggle or Colab job that downloads a public R2 object with `urllib` gets 403.** Cloudflare refuses Python's default
  `Python-urllib` agent on r2.dev; `curl` and any other `User-Agent` work. The job failed in its first seconds after waiting
  in the queue. Fetch the URL once with the job's own client from the container before pushing. (`tool-output-skimmer/run/kaggle_job.py`)
- **`git rebase origin/main` in a shallow, sparse clone replays commits that are already pushed.** After `git fetch --depth=5`
  the rebase stopped on a conflict in an unrelated `repo-index` commit. Copy your directory out, `git reset --hard origin/main`,
  copy it back, commit once. (`tool-output-skimmer`, 2026-12-19)
- **Headless `claude -p` refused a judging job at scale that its pilot passed.** Labelling agent-trajectory text (a line-by-line
  "needed" verdict with the agent's own reasoning in the prompt): the pilot passed 8 of 8 on Haiku and 7 of 9 on Sonnet; the batch
  then failed 736 of 967 attempts on Haiku, 355 of 431 on Sonnet, 482 of 482 on Opus ("safeguards flagged this message"), $7.99
  for 307 usable labels that were a self-selected subset. Pilot at 100 or more items drawn the way the batch is drawn, read the
  ledger's `reason` column before scaling, and do not reword around a refusal. (`tool-output-skimmer/out/fan/*/ledger.jsonl`)
- **The Cloudflare AI Gateway rate-limits Gemini calls with a 429, code 2003, about one call in five at 20 concurrent.** Two
  models (Helium and flash-lite) managed about 240 calls a minute; calls that fail cost nothing, so a runner that skips ids
  with a result file finishes on rerun. The log API (`.../ai-gateway/gateways/NAME/logs`) takes `start_date` and `per_page=50`
  and returns `cost` per row; its `search` filter returned nothing. 6,000 rows took 120 pages. (`tool-output-skimmer/run/gemini_label.py`)
- **A Kaggle T4 has no native bf16: choose autocast by compute capability, not by `cuda.is_available()`.** Capability 8 or higher
  gets bf16; a T4 runs fp32, and a 17M encoder still trains 900 steps of 8 windows of 1,024 tokens in 3.5 to 4 minutes. The 2-GPU-session
  limit counts jobs, not GPUs: a third push waits until one finishes. Do not copy the data into `/kaggle/working`; `pull` returns it all.
  (`tool-output-skimmer/run/train.py`, `run/kaggle_job.py`)

- **In WebGL 2, clear every shadow map once at start-up, even if the first frame needs no shadows.** three.js binds a plain
  colour texture for a `DepthTexture` that has never been rendered to. A `sampler2DShadow` uniform pointing at it makes every draw of
  that material fail with `GL_INVALID_OPERATION: Mismatch between texture format and sampler type`, even when the shader
  branches around the lookup. A page that opens on a night scene, where no shadow pass runs, then
  comes up nearly black. To clear a map: `renderer.setRenderTarget(rt); renderer.clear()`. Changing the hour on a page that is already
  running does not show the fault, so load the page straight into each start-up state and fail the check on any WebGL warning
  (2026-12-22, `js/main.js` of the `bergen/` page).
- **In a WebGL 2 page with `flat` varyings, tell the browser to take flat values from the first corner, or many versions of Safari copy the index data of every such draw.** A `flat` varying has the value of one corner over the whole triangle. If any shader has one,
  call `gl.getExtension("WEBGL_provoking_vertex")?.provokingVertexWEBGL(0x8E4D)` once after making the context; `0x8E4D` is `FIRST_VERTEX_CONVENTION_WEBGL`. WebGL takes the value from the last corner and Metal from the first. ANGLE, the part of Safari that turns WebGL into Metal,
  therefore writes a new index buffer for each such draw, in a reusable buffer as big as the largest such draw so far. WebKit branches 7620 to 7625 do this at every draw, and 7626 keeps one copy for each index buffer. A user of the graphics library Skia measured 950 MB in Safari
  without this call and about 200 MB with it ([thread](https://groups.google.com/g/skia-discuss/c/52QazX8pNC0)). The Bergen page makes 334 such draws a frame, the largest with 1.04 MB of indices.
  The picture stays the same if all corners of a triangle carry the same flat value. To check that on a computer without the extension, draw the scene twice, the second time with every index triple rotated from `(a, b, c)` to `(b, c, a)`. This makes the first corner the last, so the two pictures should be identical.
- **Pass a per-object random seed to a fragment shader as a `flat` varying.** A normal varying that has the same value at all three corners still differs in its last bits from pixel to pixel after interpolation. A hash function turns those bits into different random numbers, so parts of a surface break up into black dots, and only at some angles and distances. Seen on the refinery in [`bergen/`](bergen/RESULTS.md) (2026-12-27); `flat` cured it.
  (WebKit sources read 2026-12-24, not measured on a phone; `js/main.js` of the `bergen/` page)
- **On a page that streams data, free typed arrays yourself.** `array.buffer.transfer(0)` detaches the memory so that the browser can release it at once, where a dropped reference waits for the garbage collector. Without it, about 75 of the 228 MB of arrays that the Bergen page held
  in Fløyfjelltunnelen, on the bus trip to Flatøy, were garbage. Free an array once it is on the graphics card (three.js calls `onUpload`), once it is copied into a `Blob`, or when the object that owns it is dropped. A freed array has length 0, so keep it if anything else
  shares its buffer or if the page will read or upload it again, for example after a lost WebGL context (2026-12-24, `free` in `js/data.js` of the `bergen/` page).

## Numerical / ML gotchas

- **Cut a very long page before OCR, but only a very long one.** Above about 6 times longer than wide, engines that shrink the page to fit lose the reading order first and then the words; slices keep word error under 3%. Below that a whole page reads as well, and slices put two-column text in the wrong order. Cut along the least-ink path (dynamic programming over vertical edges), which needs no detector or overlap and follows a tilted receipt. (`page-slices/web/slices.js`)
- **onnxruntime's default session also quantizes activations when a MatMul's weight is int8 behind DequantizeLinear.** It turns the pair into MatMulNBits at accuracy level 4, so the output is not float32 arithmetic on the unpacked weights, which is what a WebGPU executor computes. In `pleias-ocr` that left 13 of 36 pages identical, against 36 of 36 with it off, and the benchmark read 66.6 instead of 66.2. Set the session option `session.qdq_matmulnbits_accuracy_level` to "1", or write the rounded weights back as float32 and score those. (`pleias-ocr/run/nets-ort.mjs`, `run/pack.py --fold`)
- **An unchanged benchmark score does not mean a quantized model gives the same output.** Int8 weights moved Pleias-OCR by +0.5 points (95% interval −0.4 to +1.3), yet only 47 of 480 pages kept identical markdown and 57 shared under 80% of their words with the fp32 output. Report both, and test a port against a reference with the same weights and the same arithmetic. (`pleias-ocr/results/int8_text_change.json`)
- **OpenCV computes a resize scale as `1 / (dst / src)`, not `src / dst`.** The two can differ in the last bit, which can pick another source row. 36 reference pages missed it; 1 of 120 further pages showed it. (`pleias-ocr/web/imgproc.js`)
- **NumPy's float32 `mean()` depends on the version.** 2.2.6 sums arrays longer than 8,192 in blocks of 8,192; 2.5.2 sums the whole array pairwise. The last digit differed on 36 of 100 random arrays. Pin NumPy when recording bit-exact fixtures. (`pleias-ocr/results/numpy_mean.py`)
- **Check that a search's winner is a legal starting state, in code, before reporting its score.** In `snooker-break/`
  a search over break-off shots placed the white ball 16 mm from the brown spot, 36 mm inside the brown ball. The
  engine separated the two without an error, the shot scored best over 100,000 plays, and every statistic looked
  normal. It showed only in a picture of the table. Test the invariant (here, no two balls closer than touching) on
  every winner and on the whole range the search may use. (`snooker-break/study/overlap.mjs`)

- **Size a queued GPU job from the time of its smallest call, and return what is finished before the time limit.** The
  `snooker-break/` engine plays 8,000 breaks a second in calls of 20,000 and more, but a call of 2,560 random breaks took 1.7
  to 3.2 s on the same Apple GPU, because each call waits for its slowest break. A search made of 480 such calls was
  planned at 6 minutes, ran into its 20-minute limit and returned nothing.

- **A rigid-body simulation in WGSL needs fixed-point positions and a speed below which contact counts as rest.** A
  32-bit float at 3 m resolves 240 nm, more than a slow ball in a crowded pack moves in one 12.5 µs contact step, so
  `snooker-break/` stores positions as integers of 2⁻²⁹ m and takes overlaps from (D² − d²)/(D + d). Balls resting
  against each other otherwise collide forever; treating a closing speed under 0.02 mm/s as rest ended that. On an
  Apple GPU, 99.4% and 100% of 1,000 breaks of two shots then left the white within 2 cm of where the double-precision engine put it.
  (`snooker-break/study/results/mac/`)

- **In Holographic Radiance Cascades, do not tent the straight rays.** Averaging three bent paths (weights ⅛, ¾, ⅛) at even slopes evens out the spread of paths, but applied at slope 0 as well it made a small lamp 7.4% too bright, with 8.5% spread over angle against the exact far field. Restricted to 2 ≤ |D| ≤ L − 2, as Orion Reed's page does, it is within 0.02%. Check a GI change against W(θ)/r for a small opaque source, normalised by the source's projected width W, not against a ring of equal values. (`reciprocal-hrc-wgsl/run/isotropy.py`)

- **In a 2D radiance-cascade game, give the air absorption and make occluders opaque.** In `lantern-maze/`, a
  maze game lit by the `reciprocal-hrc-wgsl/` engine, light in 2D spreads around a circle and so fades only as
  1/r: with clear air a lamp lit a corridor almost to its far end, and a marker drawn as a faint lamp (the exit, a
  pickup) lit its whole corridor and gave away where it was. Setting the engine's background absorption (sigma of
  the empty floor) to an optical depth of 0.3 per maze cell, so 74% of the light survives each cell, limited a lamp
  to a few cells. A part-transparent occluder leaks more along the diagonals: the engine marches rays along rows or
  columns, one step per row, so a diagonal ray crosses about 1/√2 as many grid cells of a wall of a given thickness,
  and a transmittance t becomes about t to the power 1/√2. A torch hood of glass passing 2% drew a bright X around
  the player; an opaque hood with one opening gave a clean beam. Objects meant to be found by lighting them are
  best drawn in the final display shader, where the light is already known, rather than added to the scene the
  engine lights. (`lantern-maze/README.md`)

- **A DMD2 student can beat its teacher at 1–2 steps on a small dataset.** Distilling a 24-step, guidance-1.5
  rectified-flow model of AFHQ 64×64 with a GAN term on the fake score's bottleneck gave FID-2k 11.20 at 1 step
  and 9.22 at 2 against the teacher's 11.32, in about 7.5 hours on Kaggle's 2×T4; a GAN weight of 1e-2 with
  learning rates 2e-5 beat 3e-3 with 1e-5 at every step count. (`wgsl-image-diffusion/RESULTS.md`, Findings 9–10)
- **Blending two class embeddings in a distilled student snaps between the classes.** Easing the weights
  from cat to wild animal while the noise moves smoothly gives one species or the other, switching within a
  frame or two near the midpoint, not a hybrid. (`wgsl-image-diffusion/results/live_morph_strip.jpg`)
- **Dynamic int8 breaks a fine-tuned ModernBERT/Ettin encoder at one layer type, the MLP output projection; check accuracy before
  treating an int8 ONNX export as the deployment path.** On the Ettin-17M decision model, onnxruntime dynamic quantization of every
  linear layer took Typed Decisions accuracy from 0.758 to 0.564 (PyTorch dynamic int8: 0.532). Quantizing one class at a time, Wqkv,
  the attention output, the MLP input projection and the head each stayed within 0.006; the MLP output projection alone fell to 0.540.
  Its input is the product of the two halves of the gated MLP, and one per-tensor 8-bit range does not hold it. Leaving that layer in
  fp32 gives 0.740 and 1.47x on one thread, and nothing on four, where MatMul is only 36% of onnxruntime's time. int8 weights with
  float activations (the packed browser models) are unaffected. `encoder-platform-survey` timed int8 exports without scoring them.
  (`dettin-cpu/RESULTS.md` Finding 4)
- **With Q8_0 activations, builds that differ only in float rounding can disagree by half a logit: separate bugs from
  that noise with an exact build, and measure your own floor.** Qwen3-0.6B Q4_0 in C, re-quantizing each matrix input to Q8_0 as llama.cpp
  does: two host builds differing only in `-ffp-contract=off` vs `fast` differed by up to 0.57 logits (RMS 0.08) over 28
  positions, because a 1-ulp change flips a Q8_0 rounding and the flip propagates through 28 layers. A NEON kernel (run in QEMU)
  against the scalar build came out at 0.30 over the scalar build's top-8 tokens, and a 0.05 tolerance failed it for no bug. The same C code with float activations and
  an f32 KV cache matched PyTorch on the same dequantized weights to 1.4e-4. So: compare an exact build against the reference
  to find bugs, then measure the quantized arithmetic's own floor and set the cross-build tolerance from it. Greedy text from
  two correct builds can still split at a near-tie. (`carthing-llm-os/tools/check_host.py`, `carthing-llm-os/results/host_check.json`)
- **Quantizing all of Qwen3-0.6B to Q4_0, embedding and tied output table included, leaves 71% top-1 agreement with bf16.**
  Measured on a 115-token paragraph (`EVAL_TEXT` in `convert.py`), PyTorch with float activations on both sides, gguf-py's
  Q4_0 on every matrix (the choice `llama-quantize --pure` makes); a short factual prompt gave
  the same 16 greedy tokens. At 0.6B the tied embedding is a quarter of the weights. (`carthing-llm-os/results/convert.json`)
- **To reproduce ggml's quantizers byte for byte in C, turn off FMA contraction.** clang on AArch64 fuses
  `x*id + 8.5f` (`id` is the inverse block scale) in `quantize_row_q4_0_ref` into one fused multiply-add by
  default, and gcc does the same in its default GNU mode; the single rounding
  moved one value across the truncation and changed 1 Q4_0 block in 32,000 against gguf-py. `#pragma clang fp
  contract(off)` in the quantizer (or `-ffp-contract=off`) makes them identical. Dot products need no such care: a
  tolerance check is the right test there. (`carthing-llm-os/src/q4.c`)
- **A smaller ViT encoder can take 4-bit weights far worse than a bigger one from the same family.** With the same
  scheme (encoder linears int4 in groups of 32, everything else int8), Nemotron Parse 2.0 (C-RADIOv2-H, width 1280)
  lost 2.88 Omni Parse Bench points (interval includes zero) and Nemotron 3.5 Parse (C-RADIOv4-SO400M, width 1152)
  lost 7.86 (interval −11.86 to −4.02), mostly on tables; all-int8 cost 3.5 only 0.72. An 8-page greedy-text
  similarity pilot did not separate them (0.961 and 0.964): grade the packing arm on the benchmark before shipping.
  (`nemotron-parse-pack/results/summary.json`)
- **`from_pretrained` can hand back bf16-rounded weights even with `torch_dtype=float32`.** Nemotron Parse's
  `__init__` casts submodules to the config's bfloat16, so `.float()` afterwards holds bf16 values (0.008 absolute
  error in one embedding). Reload `model.safetensors` with `load_state_dict(strict=False)` before measuring a
  quantization against "fp32". (`nemotron-parse-pack/run/ref.py`, `run/kaggle_eval.py`)
- **On a T4 in fp32, `F.scaled_dot_product_attention` falls back to the math kernel and builds the whole score
  matrix.** 13k ViT tokens asked for 10.6 GB and OOMed; splitting queries into chunks of 2048 gives the same
  attention in about 1.7 GB. (`nemotron-parse-pack/run/kaggle_eval.py` `_chunked`)
- **Nemotron Parse writes `{}` in table cells a `\multirow` covers, and NVIDIA's `latex2html` keeps them as cells.**
  Every row under a merged cell shifts right by one; read `{}` as empty before converting.
  (`nemotron-parse-pack/run/np_pages.py`)

- **Gradient descent on a logistic loss over standardised inputs needs a step that shrinks with the dimension.** A weighted logistic regression trained online in a page used a fixed learning rate of 0.5. On 256 standardised dimensions (Ettin vectors) max|z|² is about 256, so the curvature bound max|z|²/4 is near 64 and the weights went to NaN; on 31 standardised counted features it oscillated. Take the step as 1/L, with L = max_i |z_i|²/4 + λ/W, where z_i is a standardised input row, λ the L2 penalty and W the sum of sample weights (the loss is divided by W). It converged without tuning at both sizes tested. (`strudel-taste/web/taste.js` `Logit.fit`, `run/sim.py` `fit`)
- **The `gliner` library tokenizes each word without its leading space, which costs a BPE backbone about 7 points.**
  It passes words to the tokenizer one at a time, so on a GPT-2-style BPE (Ettin, ModernBERT) every word gets the
  form the model saw only at the start of a text: `Mountain` became `M` + `ountain`. Training Ettin-17m with every
  word tokenized as `ĠMountain` raised the 7-set zero-shot F1 from 29.8 to 36.7 at threshold 0.5, all else equal.
  Check the token ids of one sentence against the tokenizer run on the whole sentence before training any GLiNER on a
  BPE encoder. (`gliner-browser/results/A4.json`
  and `A6.json`, `tokenization_check`)
- **Check that a layer is used before porting it: `gliner`'s bi-encoder builds a BiLSTM it never calls.**
  `BiEncoderSpanModel` constructs `rnn` (887,808 parameters in `gliner-bi-edge-v2.0`), and its forward never
  applies it in `gliner` 0.2.30 or 0.2.22; zeroing the weights changes the logits by 0.0. A sequential BiLSTM would
  have needed its own CPU stage in the browser. Zero a layer's weights, or hook its forward, and compare logits
  before writing a kernel for it. (`gliner-browser/run/gpack.py`, the pack's `manifest.json` `dropped`)
- **In an explicit buoyancy solver, compute the buoyancy force from the scalar after advecting it.** The soap-film
  solver carries vorticity and a thickness field that acts as density. Updating vorticity from the old
  thickness and thickness from the old flow is forward Euler on an oscillator: a stably
  layered fluid gains energy at about N²·dt/2 per second (N the buoyancy frequency) and rings once that exceeds
  the drag. There, one fast pointer drag sharpened the layers of thickness, and 70 steps later thickness ran from 6
  to 3,180 nm (it had been 59 to 939). Advect in one pass and apply the force from the moved field in a second;
  that is stable for N·dt < 2. (oaustegard.github.io `fun-and-games/soap-film.html`, `ADVECT` and `FORCE`)
- **Apply diffusion to the advected field, not to the field before advection.** With k = D·dt/dx², `moved + k·∇²(old)` can exceed
  the largest value anywhere when the flow is fast, because the Laplacian comes from the arrival cell and the
  value from the departure cell. `moved + k·∇²(moved)` with 4k < 1 is an average and cannot, provided the advection lookup is itself clamped. Check it as a
  maximum principle: with sources off, min and max must stay inside their starting range. (`soap-film/run/check.mjs`, 5b)
- **A stratified scalar with diffusion and no-flux walls is not at rest where a wall is neither horizontal
  nor vertical.** Layers must meet the wall at right angles, so they bend there and drive a slow flow (0.21 cells/s
  at the rounded corners of the soap film's frame). Turn diffusion off to test hydrostatic balance, which was
  then exact: peak speed 0. (`soap-film/README.md`, Checks)
- **For colour from a spectrum, carry the 5 nm CIE tables; the analytic observer fit plus a blackbody for D65
  is visibly off.** On thin-film interference colours, Wyman, Sloan and Shirley's fit with a 6,504 K blackbody
  differed from a reference built on the colour-science Python package by a mean ΔE76 of 1.92 and 8.60 at
  worst (dark purples); about 1 is the smallest difference the eye sees. The 5 nm
  CIE 1931 and D65 tables, interpolated to 2.5 nm, gave 0.07 and 0.22, for 2 KB of numbers. (`soap-film/run/ref_lut.py`)
- **clean-fid 0.1.35 calls `scipy.linalg.sqrtm(..., disp=False)`, which current scipy rejects** (TypeError).
  Take its Inception features (`fid.get_folder_features` with `build_feature_extractor("clean", device)`)
  and compute the Fréchet distance yourself; keep the real features to reuse for a nearest-neighbour copy
  check. FID-5k reads higher than published FID-50k, so report it beside a real-vs-real floor at the same n
  (AFHQv2: 1.45; CelebA: 2.55). (`wgsl-image-diffusion/train/eval.py`)
- **`pkill -f 'python -u train.py'` does not match a process started as `python3 -u train.py`.** A
  restart that relied on it left the old Colab training run alive beside the new one, at half speed and
  writing into the same run directory. Kill by PID from `ps`, and check `ps` before relaunching.
  (`wgsl-image-diffusion/ERRORS.md` #1)
- **`smooth` is a reserved word in WGSL**; a uniform struct field named `smooth` fails shader creation.
  (`wgsl-image-diffusion/web/diffusion.js`)

- **`torch.compile` a dense splat render before fitting thousands of images.** Rendering B × K × P
  Gaussians in eager PyTorch is a chain of memory-bound elementwise ops; compiled, one batch of 32
  crops × 1,024 splats × 1,000 steps went from 61 s to 6.1 s on an A100. Check compiled against eager
  on CPU first (they agreed to 0.0). (`splat-diffusion/train/splats.py`, `render_pix`)
- **Opaque, depth-ordered splats beat additive Gaussians for generating textures, and stay an unordered set.**
  Give each splat an opacity, an edge sharpness (footprint exp(-q^p/2), p = 1 + softplus(s)) and a depth,
  composite front to back by depth, and keep the depth as an ordinary feature: the denoiser still sees a set.
  Fits of 1,024 splats to DTD crops rose from 25.2 to 30.4 dB (median batch) with hard edges, and the generated
  textures stopped looking blurred. (`splat-diffusion/train/splats.py`, `web/splatdiff.js` `WGSL_SORT`)
- **A splat fitter with no length cap leaves needles that a generative model learns.** 0.21% of
  1,024-splat fits had a long axis over a quarter of the tile, the diffusion model trained on them
  produced 0.37%, and they draw as straight lines across a texture. A post-hoc filter on long thin splats
  also removed woven textures' thread splats. Cap the length in the fitter. (`splat-diffusion/RESULTS.md`)
- **A conv net trained with zero padding makes seamless tiles when sampled with circular padding.** No
  retraining: the wrap makes every edge pixel an interior pixel. Over 12 DTD texture classes the step across
  the tile edge was 1.00 times the step between neighbouring interior pixels, against 3.93 with zero padding,
  for a 20-step diffusion sample at twice the 64×64 training size. (`wgsl-diffusion/run/seam_check.py`)
- **Check weight quantization on the final checkpoint, not an early one.** Symmetric int8 per output row
  cost a diffusion U-Net 42.3 dB PSNR (against f32 sampling) at 15k steps and 34.4 dB at 60k (the
  cause was not measured). f16 activations stayed at about 84 dB at both. (`wgsl-diffusion/run/quant_sim.py`)
- **A generator trained on DTD draws faces for `freckled`.** `wgsl-diffusion` tiles of that class show
  skin and eyes (freckles are photographed on faces; the dataset itself was not checked), and a
  pattern matcher picks them for bright, smooth regions. Leave the class out of automatic choice.
  (`texture-collage/RESULTS.md` finding 8)
- **Colour k-means on a blurred image gives every edge a cluster of its own.** The blend band between two
  flat colours is a colour of its own, and with K above the true count k-means spends a cluster on it: a
  two-colour test picture came out as three regions. Merging any component whose area is under 2.5
  times its boundary length, as well as the small ones, removes the bands.
  (`texture-collage/web/collage.js` `segment`)
- **Cap the gain when transferring Lab mean and spread onto a texture.** A tile with little chroma
  spread, scaled up to a region's spread, has its noise amplified and clipped out of gamut, and that
  shifts the region's mean. Gains capped at 4 (L) and 1.5 (a, b) cut the region-mean error from 1.43 to
  1.32 ΔE over 12 collages. (`texture-collage/RESULTS.md` finding 3)
- **To keep region edges smooth when a coarse label map is zoomed, store each cell's distance to its
  region's edge as well as its label.** Rebuild by interpolating, for each label among the 4 nearest
  cells, +distance where the cell has that label and −distance where it does not, and take the largest.
  At 192 cells on a 768 px picture this mislabelled 0.72% of pixels against 3.50% for nearest labels,
  3.07% for bilinear label weights and 2.81% for a 3×3 B-spline, and it traces diagonals straight
  where the others keep the map's stairs; 96 cells with distances matched 192 without. Use square cells: a
  map whose rows were H / round(H / cell) apart drifted from a shader assuming square cells and made 256
  cells worse than 192. (`texture-collage/splat/splatcollage.js` `labelMap`, `RESULTS.md` round 3)

- **Centre a teacher's vectors before distilling into them with a cosine loss, and fit the student's head first.** MedCPT's 768-d vectors share a mean component of norm 7.08 against an average length of 9.45, so a student that outputs the mean scores cosine about 0.5 and the run collapses there. Targets of T minus the training-set mean, plus a ridge-fitted output head before step 0, trained normally. The ridge head alone reaches cosine 0.61 to the teacher and still ranks badly (SciFact nDCG@10 0.17), so the layers have to move. (`lifesci-ettin/RESULTS.md` Round 1)
- **A bias that adds the same constant to every option's logit has a zero gradient under a per-question softmax, and AdamW moves it anyway.** In browser-decider's head the last Linear's bias and the LayerNorm bias before it both cancel in the segment softmax; PyTorch's own gradients for them are float noise (about 1e-8), so a gradient check that divides by them reports errors of 400% or more. Leave tensors whose reference gradient is under about 1e-6 of the total norm out of relative errors. AdamW divides a gradient by its own running size, so these parameters drift by about the learning rate per step on noise, in PyTorch and in any faithful port. (`ettin-wgsl-train/RESULTS.md` finding 4)
- **Gradcheck a float32 port against float64, not only against PyTorch float32.** With random LoRA B on all four targets, the WGSL trainer differed from PyTorch float32 by 1.2e-4 in its worst gradient tensor, 50 times its three-target figure, which looked like a bug. Recomputed in float64, the WGSL gradients were within 5.3e-6 and PyTorch's CPU float32 ones within 1.2e-4: the gap was PyTorch's rounding. `m.double()` on the reference model is one line. (`ettin-wgsl-train/run/reference.py f64`, `results/gradcheck_f64.json`)
- **`TARGETS = {"Wqkv", "Wo", "Wi"}` matched by child name puts a LoRA on ModernBERT's MLP output too.** HF ModernBERT names both the attention output `attn.Wo` and the MLP output `mlp.Wo`; bsky-account-decider's `thread_lora.py` and adapter-library's `lora.py` therefore train four targets (245,761 parameters with the head, not 209,921). A port that lists targets by path misses one. (`ettin-wgsl-train/RESULTS.md` finding 4)
- **Check a GPU trainer against a whole seeded run, not only one batch's gradients.** Export the initial adapter and the batch order from a seeded PyTorch run, replay them on the GPU and compare the loss of every step. A one-batch gradcheck passed on both SwiftShader and Metal while the first real run was NaN from step 2, because the learning-rate schedule read a key the fixture did not have; the step-by-step replay then matched to 4.6e-7 and makes any schedule, clipping or optimizer-state bug show at the step it starts. (`ettin-wgsl-train/run/reference.py traj`, `web/traj.js`, `run/compare.py`)

- **A learned kNN/model blend weight needs an estimate of the model's own held-out accuracy, not
  only the neighbors'.** A logistic gate over neighbor similarity, kNN leave-one-out accuracy,
  both models' confidence and their disagreement, fit on three workflows and applied to a fourth,
  matched the model alone in accuracy (0.555 vs 0.554 at 16 labels) and only improved calibration.
  kNN's leave-one-out accuracy tracked kNN's own test accuracy (r 0.69–0.92) but barely tracked whether
  kNN beat the model at few labels (r 0.19 at 16, 0.72 at 300), and few labels is where kNN won most
  (40% of questions at 16). The likely fix, untested, is to cross-fit the model on folds of the labelled
  set and feed the gate its held-out accuracy. A gate fit on other domains also guessed worst on the
  domain least like them. One benchmark, four domains. (`adapter-library/RESULTS.md` round 2)
  Round 3 tested the fix: λ per question chosen from 4-fold out-of-fold predictions on the new
  domain's own labels lifted 16-label accuracy from 0.554 to 0.578 and repaired the transfer
  failure. At 64 labels it cost 0.006 because fold models trained on 75% of the data understate the
  final model and tilt λ toward kNN; use more folds or stop blending once the model clearly leads.
- **Normalise JSON booleans when validating LLM labels against string option keys.** Asked for "true"/"false"
  option keys, Sonnet (`claude -p`) sometimes answered with JSON `true`, which `str()` turns into "True": a
  third of 3,040 items failed validation silently and stayed unlabelled across two resumed runs. Map bools
  to "true"/"false" before checking. (`adapter-library/run/everyday_data.py`)
- **Train LoRA adapters against the base you will ship, quantized.** Round 1's rank-8 spikes, trained
  on fp32 Ettin-17m, lost 0.029 on average when the base was packed to int8 matmuls and a 4-bit token
  table. A fully fine-tuned model lost 0.0075 to the same packing (browser-decider). The fp16 adapter
  itself cost nothing: on an fp32 base it matched PyTorch (0.704 vs 0.704). Fake-quantize the frozen base
  before LoRA training, as QLoRA does. (`adapter-library/RESULTS.md`, system v0.1.0)
- **A LoRA for an embedder can be trained from the corpus alone, with one sentence of a passage as the
  query.** Inverse-cloze pairs (a sentence against its passage without it) with in-batch negatives, rank 2 on
  every layer of the Ettin-17m embedder in its 11.6 MB int8 file, output matrix frozen, 300 steps of 32 pairs:
  mean nDCG@10 over three seeds went from 0.510 to 0.546 on SciFact and from 0.256 to 0.276 on NFCorpus. The
  starting scores are low because the page reads 128 tokens of a passage. Training on a data set's own
  training queries in place of the text pairs scored 0.585 on SciFact and 0.249 on NFCorpus, below its
  starting score; alternating the two kinds of pair scored 0.569 and 0.275. Filling a batch with a passage's
  nearest neighbours under the starting model matched random batches on SciFact and led by 0.005 on NFCorpus.
  (`embed-lora-creator/RESULTS.md`)
- **Check a learning rate on a second data set before adopting it.** Raising a rank-2 embedder LoRA's rate
  from 5e-4 to 2e-3 lifted SciFact nDCG@10 from 0.585 to 0.636 when training on the set's own queries
  (three seeds, output matrix frozen). The same change took NFCorpus from 0.249 to 0.205, below the 0.256 of
  the model with no adapter. (`embed-lora-creator/RESULTS.md` findings 4 and 5)
- **Route among adapters with a decision-model adapter that reads their descriptions, and don't split a
  task into sub-topic adapters that share its questions.** On 12 Typed Decisions families (3 per
  workflow), a LoRA router on frozen Ettin-17m with one described option per adapter plus `none` routed
  0.907 vs 0.853 for kNN over state embeddings, and 0.678 vs 0.515 on invoices, where the family must be
  inferred from numbers. It sent 0.66 of an unseen family's cases to that family from the description
  alone, more than kNN given 4 examples (0.29 at 1-NN), but other routing fell 0.09. P(none) is a usable
  gap score (AUROC 0.79) and a poor decision (10% of unseen-family cases). Sub-topic adapters cost 0.065
  against the whole-task adapter even with perfect routing. (`adapter-library/RESULTS.md` round 4)
- **A tree of description-reading routers matches one flat router at half the tokens, but check every
  node for convergence: one shared router adapter can leave a hard node at chance while overall accuracy
  looks fine.** 69 leaves (MASSIVE intents, Typed Decisions families, everyday sets), one LoRA answering at
  every router node of a variable-depth tree: 0.839 at 62 leaves with beam 2 and 0.830 greedy at 610 tokens,
  vs 0.843 flat at 1,198 tokens. The shared router sent 55 of 60 invoice pricing/process cases to one family
  for three training rounds; a separate LoRA for that node sat at validation KL = ln 3 for 19 epochs, then
  dropped to 0.03. With 9 epochs it never left the plateau, so a short run looks like "this node can't be
  learned". The tree also adds a leaf by description better (0.617 vs 0.511 of its cases) because a new
  description competes only with its siblings. Training schedule moved accuracy more than flat vs tree did
  (tree 0.785 → 0.818 from a 3- to a 9-epoch schedule). (`hier-router/RESULTS.md`)
- **A full fine-tune of Ettin-17m with the token table frozen is a ~4 MB adapter, and as a router it bought
  nothing over LoRA.** The shipped base is 11.2 MB: 7.25 MB 4-bit token table, 3.97 MB for the 7 layers at
  int8 (about 2 MB at 4 bits), against 0.49 MB for a rank-8 LoRA spike. As a tree router it scored 0.779 vs
  0.785 for LoRA at 62 leaves. (`hier-router/RESULTS.md` round 1)
- **To grow a new LoRA specialist, start it from the library's merged delta, not from zero.** On
  Ettin-17m and Typed Decisions, the mean of three other workflows' `B·A` deltas, SVD-cut to rank 8,
  plus their averaged heads gave 0.671 on an unseen workflow from 64 labels, against 0.576 from zero
  and 0.610 for a full fine-tune. The same merge used *as a model* with no labels scored 0.258–0.402,
  below prior: the merge is a good initialization and a bad predictor. (`adapter-library/RESULTS.md`)
- **Learning per-module merge coefficients (P²-MOPD-style) did not beat the uniform merge for growing a spike.**
  On Ettin-17m, invoices, 3 library spikes: α per spike per module (84 scalars) learned with a rank-8
  residual reached 0.616 / 0.720 at 16 / 64 labels, against 0.611 / 0.706 with α frozen at 1/3 and
  0.629 / 0.732 for the plain SVD-cut merge trained whole (4–8 seeds, spread 0.02–0.05). α stayed at
  0.33–0.41 per spike. The residual is what matters: α alone scored 0.613 at 64. A learned merge can be
  run on an unmodified LoRA trainer: put each frozen spike in extra rank slots (A = A_k, B = α·B_k),
  take dL/dα = Σ G_B[slot k] ⊙ B_k, and zero those slots' gradients before the optimizer step.
  (`decider-lora-creator/RESULTS.md` round 4)


- **A recursive model that must learn BFS on a grid: use a 3×3 conv as the token mixer, not attention.** TRM
  (arXiv 2510.04871) with attention (learned positions plus a 2D relative bias) reached 1.7% exact on 32×32
  shortest-route labels after 4000 steps at 1.8 steps/s on an A100; the same recursion with a 3×3 conv ran 7.2 steps/s
  and reached 27% by step 5000 and 94% by 60k. Learning was flat for the first ~3000 steps, then took off: judge a run
  after the knee, not before. Keep token embeddings and a learned position table at the same scale (√d-scaled
  embeddings drowned a 0.02-std table). (`trm-doom/RESULTS.md`)
- **A conv recursive model trained on one grid size extrapolates poorly to bigger grids until fine-tuned on several.**
  32×32-only: 30–35% joined start to goal on 64×64. After fine-tuning on 32/48/64/96 with no position table: 75% exact
  on 64×64 and 59% on 96×96 held-out grids. A halting head trained on the small size fires after one step on the large
  ones, so force a minimum step count there. (`trm-doom/RESULTS.md`)
- **Pooling a fine occupancy grid "open if any sub-cell is open" joins rooms across thin walls.** A wall straddling a
  coarse-cell boundary leaves an open fine cell on each side, and the two coarse cells touch: routes went through a locked
  door and a corridor wall. Cut two open coarse neighbours that no open fine pair crosses and no wall-free segment between
  their open fine cells joins, walling one of them only if its other neighbours stay connected in a small window; count
  only two-way blockers, or one-way drops the leak used to carry vanish too. Broken local plans fell from 63% to 33% and
  81% to 17% on two levels. Any reachability guard written against the leaky grid may be passing through the leak:
  check its points were reached in real use. (`trm-doom/web/grid.js`, `trm-doom/RESULTS.md` finding 4)
- **When a learned planner says "no route", run exact search on the same input before blaming the model.** In the TRM DOOM
  bot, BFS agreed with 204 of 220 empty plans: the stalls were targets that were unreachable at that moment, a
  target-selection problem that a better model would not have fixed. Logging the check costs one BFS per empty plan.
  (`trm-doom/RESULTS.md` finding 3)

- **Hearing taps while the page plays sound: cancel your own playback with NLMS on the exact output.** One
  AudioWorklet that both plays and listens has the true reference. A 120 ms NLMS filter at 16 kHz, adapting only
  while something plays and frozen 30 ms after each onset, trained by a 0.6 s noise burst at start, kept tap recall at
  48/51 with the drum's echo up to -2 dBFS (22/53 with an energy detector alone), in a closed-loop sim with a soft
  clipper standing in for speaker distortion. Onsets: 2 ms energy over a 250 ms baseline that only sees
  min(fast, 4 x base), so a decaying ring never triggers. Costs ~14% of a core in V8. Browser echo cancelling, noise
  suppression and AGC were left off as speech-tuned (not measured on taps). Real hardware untested. (`paper-drum/web/taps.js`)

- **Canvas `drawImage` is not an image-model resize.** Chromium's 2D canvas downscales
  without a low-pass filter (SwiftShader ignores `imageSmoothingQuality = "high"`), so a
  480 px crop drawn to 256 px matches naive bilinear sampling, not PIL's antialiased resize
  that model preprocessors use: MobileCLIP-S0 embeddings fell to cosine 0.975-0.996 against
  onnxruntime on the PIL pipeline and the top 5 tags changed on 4 of 6 images. Draw the crop
  1:1, resample in JS with PIL's separable triangle filter, and crop at integer offsets
  (`Math.floor((w - s) / 2)`, as PIL does; a half-pixel shift alone cost 0.002). Result
  0.99994+. Check any browser preprocessing against the Python pipeline before blaming the
  model backend. (`live-tagger/web/app.js` `pixels()`, `live-tagger/RESULTS.md`)
- **RTMPose LiteRT (`litert-community/RTMPose-Animal-AP10K-LiteRT`): `output_0` is simcc_x,
  split ratio 2.** Two `[1, 17, 512]` outputs for a 256 px input; decode as `argmax / 2` in crop
  pixels. Swapped order puts AP-10K keypoints 160-430 px off; ratios 1.5 or 2.5 put them 93-325 px
  off. LiteRT.js 2.5.3 returns `outs` in the same order as Python's signature runner. Peak values are
  raw SimCC maxima of about 0.9-1.5, not probabilities. Input is NCHW float, ImageNet mean/std on
  0-255 RGB. (`xray-glasses/test/verify-rtmpose.js`)
- **MediaPipe tasks-vision: put an int8 detector on `delegate: "CPU"`.** EfficientDet-Lite0 int8 on
  the GPU delegate cost 3.6 s on its first detection and ~1 s per call afterwards (SwiftShader),
  against 1.1 s init and 107 ms per call on XNNPACK. Its 4.6 MB download took 0.5 s. A detector that
  runs every few frames gains nothing from the GPU. Also create independent tasks with `Promise.all`:
  serial `createFromOptions` calls add up. Real-GPU numbers unmeasured. (`xray-glasses/README.md`)
- **Facing the camera or away: use the nose's world depth, not visibility.** MediaPipe Pose (lite) gives
  nose, eye and ear visibility of 0.99-1.0 on people seen from behind. Its world landmarks do know:
  nose z minus mean shoulder z was <= -0.034 m on 20/20 front views and >= +0.12 m on 6 of 7 detected
  back views. The miss was two people side by side. The shoulders also swap image sides from behind
  (19/20, 6/7), so left/right labels stay anatomically right. Face Landmarker finding a face confirms
  front but misses most faces under ~60 px. (`xray-glasses/test/facing-signals.py`)
- **Posing a 3D model on a face: MediaPipe's facial transformation matrix plus a 2D fit.** Take the
  rotation from `facialTransformationMatrixes` (column-major `data` in tasks-vision JS; normalise out the
  scale). Least-squares fit one scale and a 2D offset of the rotated canonical landmarks (from
  `canonical_face_model.obj`, cm) to the detected ones. Weak perspective lands a median 0.41 cm (worst 0.75) from the landmarks on faces
  turned up to ±56 degrees. Without a face, nose and ears give ~10 degrees of yaw error: image xy from the
  2D landmarks, depth from the world landmarks. An orthographic projection maps an ellipsoid to an
  exact ellipse (2x2 covariance of the projected semi-axes) and a capsule to a capsule. So a 2D SDF
  renderer can draw a 3D model with no change. (`xray-glasses/web/index.html` `buildSkull`)
- **Wikimedia Commons from a cloud container: the API returns 429; `Special:FilePath` works, slowly.**
  `commons.wikimedia.org/w/api.php` and `upload.wikimedia.org` thumbnails returned 429 after a few calls.
  `https://commons.wikimedia.org/wiki/Special:FilePath/<title>?width=800` served images but 429s bursts:
  space the requests out and retry with backoff. (`xray-glasses/test/facing-signals.py`)
- **A distilled cut's token table is no longer the teacher's: enlarge its vocabulary by learning
  rows, and spend codec savings on rows before bits.** Ten epochs of distilling EG2's first 4
  layers moved the trained rows to cosine 0.48 from EG2's own (4x the norm); EG2's rows for
  untrained tokens collapse the cut (hit@10 0.55). Rows for unseen tokens can be learned with the
  layers frozen from the teacher's vector of each token as a one-token query (ridge init from
  [teacher row, that vector], then distill); relearning 2,000 trained rows that way costs 0.004
  overlap. For the near-isotropic trained rows, rotation + Lloyd-Max + one fp16 scale per row
  (remex, or a fixed randomized Walsh-Hadamard for GPU decode) matches int-g32 at 3/4 of the bytes
  (int-g32's per-32 scale+zero point cost a bit per value). Do not code a 262K vocabulary into the
  trimmed budget: rare rows at 8-16 bytes are worse than letting the tokenizer split the word. A
  67K vocabulary at mixed 3/2 bits in the trimmed 3-bit table's bytes gave +0.015 text-to-image
  hit@10 after fine-tuning. Gemma's BPE merges after the first 1,396 are re-derivable from the
  vocabulary (every (a, b) with a+b in vocab, sorted by (id(a+b), -len(a))). Token ids 258880,
  258881 and 258884 are multimodal placeholders that crash EG2's ONNX if fed as text.
  (`eg2-vocab-codebook/RESULTS.md`)
- **A quantized teacher's published full-precision weights are a different teacher.**
  EmbeddingGemma 2's bf16 release agrees with its own q4 ONNX on only 0.87 of the top 10
  (cosine 0.990). When targets or an index came from the q4 file, initialise any student
  or reference from that file's weights, dequantized: MatMulNBits is 4-bit, block 32,
  low nibble first; fused qkv and gate/up split by the per-layer head sizes; and the
  GatherBlockQuantized token table has the sqrt(hidden) embedding scale folded in.
  `eg2-layer-student/run/model.py` `q4_weights()`. (`eg2-layer-student/ERRORS.md` 1, 2)
- **Below 4 bits, quantize weights onto a rotated Gaussian codebook with GPTQ, not a uniform
  grid.** Full EG2's 24 layers (32K vocabulary): at 3 bits, round-to-nearest keeps 0.642 top-10
  agreement, GPTQ 0.742, a randomized-Hadamard rotation plus Lloyd-Max levels with fp16 block
  scales 0.690 at 10 MB less, and GPTQ rounding onto that rotated grid 0.780 (75 MB, hit@10
  −0.004). At 2 bits: 0.041, 0.390, 0.176 and 0.591. The remex/HIGGS vector-quantization
  result (codebook shape matters most at 2–3 bits) carries to weights, and calibration adds
  more on top. fp32 block scales cost a full bit per weight at block 32; use fp16.
  (`eg2-layer-student/run/quant_full.py`, RESULTS Round 5)
- **Rotated GPTQ at 4 bits beats onnx-community's q4 export at fewer bytes, and 2 bits break a 1.7B chat
  model.** LFM3-1.7B, scored against bf16: GPTQ in a 256-wide randomized-Hadamard basis onto Lloyd-Max
  levels with an fp16 scale per 32 (993 MB) has text KL 0.043 and top-1 0.872. onnx-community's
  MatMulNBits q4 (1107 MB) has 0.101 and 0.824. At 3 bits the replies stay fluent but get facts wrong.
  At 2 bits, rotated GPTQ keeps 0.63 top-1 but emits stray `</think>` tags and repeats itself, and
  round-to-nearest collapses (perplexity 3525). Check generations, not only KL: 3-bit KL looked close
  to q4 on text. Also note that onnx-community LFM3 exports set `accuracy_level` 4 (int8 activations;
  cosine 0.9975 to exact) and permute q/k head dims to onnxruntime's partial-RoPE pairing.
  (`lfm-wgsl/README.md` LFM3 section, `lfm-wgsl/run/quant3.py`)
- **A query student distilled on one text domain does not carry to another use of the same
  space; distil on that domain's text, which can be noisy.** EG2's 4-layer cut, at hit@10
  within 0.012 of EG2 on Bluesky post search, fell 0.248 behind on text-to-image search over EG2
  image vectors (alt-text queries). Fine-tuning on EG2 text vectors of caption-style strings,
  with the original targets mixed in, cut the gap to 0.098 at 215K alt texts (0.150 at 4.7K,
  0.100 at 65K) with the original benchmark unchanged. The target is the teacher's vector for
  the same string, so commentary written as alt text is still a correct training pair; noise
  only matters for the eval, which should therefore lead with top-k overlap against the
  teacher. Split by image (and exclude the test images' authors from any harvest).
  (`eg2-layer-student/RESULTS.md` Round 9)
- **Random batches of short texts pad to the batch maximum.** 165K queries and snippets
  averaging 26 tokens padded to 69 per row in random 64-row batches; sorting inside
  random 50-batch chunks cut a CPU training step from 5.0 to about 1.7 s.
  (`eg2-layer-student/run/l1_distill.py` `epoch_batches`)
- **A Gemma-family tokenizer, not the model, dominates a CPU cold start.** EmbeddingGemma 2's
  `tokenizer.json` (32 MB, 262,144 vocab, 514,906 merges) takes ~1.4 s to parse and build in
  `@huggingface/tokenizers`, against 0.4 s to create the onnxruntime session for the 174 MB q4 model.
  Native Rust `tokenizers` (npm 0.23.2) takes the same 1.37 s; a V8 startup snapshot of the built
  tokenizer saves only ~0.4 s for a 98 MB blob. Budget cold start from the tokenizer. Under a
  0.25-vCPU quota the whole start takes 16 s. (`eg2-query-embedder/RESULTS.md`)
- **Set onnxruntime's `intraOpNumThreads` to the CPU quota, not the visible cores.** Inside a
  container limited to 1 vCPU on a 4-core host, the default four threads made a short EG2 query take
  203 ms; one thread, 110 ms. At half a vCPU, 494 vs 207 ms. Cloud container platforms (Cloudflare
  Containers, Cloud Run, Fargate) all impose CPU by quota. (`eg2-query-embedder/RESULTS.md`)

- **Residual codes against K k-means centroids raise remex recall at every width, but price the centroid table before choosing K, and do not spend effort on the trainer.** Quora EmbeddingGemma 2, 100,000 vectors, d=768, remex 2's centred estimator applied per cell (`q.c + c.r + ||r|| (q-c).u_hat / kappa`): recall@10 at 1 bit goes 0.840 (one mean) to 0.852 / 0.866 / 0.879 / 0.891 at K = 16 / 256 / 1,024 / 4,096, at 2 bits 0.913 to 0.942, at 4 bits 0.972 to 0.983, for at most 1.5 B per row. The fp32 table is `K*d*4/n` B per vector: 126 B at K=4,096 and n=100k, more than the 96 B a second bit costs for 0.913. fp16 halves it with no change in recall. Lloyd at 25 iterations, e-means at 2 or 5 passes and Lloyd at 2 iterations all land within 0.005 of each other; K untrained random points score below the single mean until K=4,096 (0.785 at K=16). Lower k-means MSE did not give better IVF cells either. (`emeans-residual/RESULTS.md` findings 5-9)
- **e-means (faiss `contrib/e_means`, arXiv 2611.09501) reproduces at n=90k on 4 CPUs: Lloyd's 25-iteration held-out error in 1 to 3 passes, 1.6 to 10.2 times sooner.** The gain grows with k because one e-means pass costs 7.3 faiss Lloyd iterations at k=16 (88 small batches, fixed overhead each) and 1.2 at k=4,096. Error at convergence is 0.2% lower at k=16 and 1.8% at k=4,096. Not in the faiss-cpu 1.15.1 wheel: sparse-clone faiss main, put `contrib/` on `sys.path`, `from e_means import NumpyEmeans`. When comparing against `faiss.Kmeans`, pass `max_points_per_centroid` large (the default subsamples to 256 per centroid) and step it with `niter=1` plus `init_centroids` to get per-iteration centroids; stepped and direct runs gave identical centroids. (`emeans-residual/RESULTS.md` findings 1-4)
- **Where e-means beats Lloyd as a k-means trainer: d ≥ 32 with at least 25 points per cluster; not at low d in faiss.** At a fixed budget, in all 35 grid jobs at d ≥ 32 with n/k ≥ 25, two `NumpyEmeans` passes finished 1.4–12.3× sooner than 25 rounds of `faiss.Kmeans` with subsampling off, ending at 0.81–1.009 of its error; faiss's default `max_points_per_centroid=256` would make Lloyd faster and was not measured. Time for stepped `faiss.Kmeans` to reach the error of e-means at 2 passes, over e-means-2's time, same random init, 4 vCPU: 1.4–9× with `NumpyEmeans` (27 of 32 of these are lower bounds: 25 Lloyd rounds never reached e-means-2's error; the five exact ratios are 1.5–5.8×) and 2–52× with torch `Emeans` on CPU at d ≥ 128 (which also swaps faiss's search for PyTorch's) (2.6–5.8× / 12–24× on 300k LateOn tokens, d = 128, same final error). Below ~25 points per cluster e-means-2 ends 4–38% above Lloyd-25 at d ≥ 128 on a synthetic mixture; real pooled ColBERT tokens at 18 per centroid ended at 0.997. At d = 3 (colour) it is faster only for k ≤ 64, breaks even near k = 256 and runs at 0.1–0.5× from k = 1,024, because faiss's batched `knn` costs 5–52× more per distance than one full pass at d = 3, k = 4,096 (two runs) and the e-means batch law picks small batches there; torch `Emeans` (no faiss) is also slower at d = 3 from k = 4,096 (0.12–0.34×), so small batches cost any brute-force assignment more at low d; a hand-written loop is untested. torch `Emeans` runs e-means-2 2.1–9.7× faster than `NumpyEmeans` on CPU at d ≥ 128, n ≥ 100k; a 20k-row smoke test hid this. faiss-cpu 1.16.0 ships `contrib/e_means`, so the faiss-main clone in the entry below is no longer needed. Whether the speed matters is a separate question: for retrieval, Lloyd at 2 iterations ranks as well as either. (`emeans-pooled-residual/RESULTS.md` findings 4–7)
- **Centroid-residual remex codes on pooled ColBERT tokens buy back about one bit at 1 bit; at 2 bits the gain is smaller and mostly not significant; at similar size, table counted, they tie.** LateOn, Ward pooling at factor 4/2, K = 1,024–16,384: +0.014 to +0.021 nDCG@10 at 1 bit on SciFact, +0.010 to +0.015 on NFCorpus (10 of 12 CIs clear), against the single-mean baseline; +0.006 to +0.014 at 2 bits on SciFact (1 of 6 CIs clear), ~0 on NFCorpus. The fp16 table is 809 / 1,155 B per document at K = 16k on 5.2k / 3.6k docs; pf4 1-bit residual vs pf4 2-bit single mean: SciFact 2,299 vs 2,314 B, +0.005 [−0.007, +0.017]; NFCorpus 2,693 vs 2,389 B, −0.004 [−0.011, +0.003]. Per-token bytes alone (codes, two scalars, cell id) are 36% fewer, so the residual route needs a corpus large enough to amortize the table (not measured). (`emeans-pooled-residual/RESULTS.md` findings 1–3)
- **A control that compares two float paths through a quantizer must tolerate boundary flips, and a high percentile does not.** Rotating a float64-derived direction against a float32 one put 7 to 39 rows per 100,000 on the other side of a code-cell boundary; each such row differs for every query, so a 99.99th-percentile threshold fails as soon as ten rows differ. Test the median difference, the share of rows that differ at all, and the downstream metric. (`emeans-residual/ERRORS.md` #1)
- **A centered quantizer scored by inner product should multiply its error by `||q-mu||`, not `||q||`, and store `<mu,r>` exactly.** With `x = mu + r`, `<q,x> = <q,mu> + <mu,r> + <q-mu, r>`; only the last term needs the codes. Reading `<mu,r>` off the quantized residual and scoring `<q, r_hat>` with the raw query puts the quantization noise under `||q||` (21.7 on SPECTER2) instead of `||q-mu||` (8.4). faiss `IndexRaBitQ` does it the right way (`q.mu + <mu,r> + ||r|| <q-mu, o_bar> / c`, centred on the corpus mean); remex's centered mode did not. Porting only that formula to remex's centered Lloyd-Max codes (store fp32 `||r||` and fp16 `<mu,r>`, +2 B, plus one per-width constant `E[c]` = mean `cos(u_hat,u)`) moved SPECTER2 broad R@10 from .689 / .853 / .917 / .953 to .812 / .903 / .943 / .967 at 1-4 bits and tied faiss RaBitQ (.809 / .903 / .944 / .971) with every CI spanning zero. Dividing by a stored per-vector `<u_hat,u>` (the RaBitQ `<o_bar,o>` correction) does not do this: it is unbiased and ranks worse than remex centered by 0.04-0.17. `1/E[c]` matters only at 1 bit (+0.038). remex's centered `norms` column is neither `||x||` nor `||x-mu||` (it solves `||mu + m u_hat|| = ||x||`), so `||r||` and `<mu,r>` need their own storage. `<mu,r>` computed from the codes collapses to R@10 .59. (`rabitq-vs-remex/RESULTS.md`)
- **Verifier cosine under different quantization conditions is on different
  rulers; re-embed both arms' outputs in one space before calling anything a
  gap.** Cosine between two ±1 sign vectors is 1 − 2·(disagreeing-bit fraction),
  so 0.385 in the 1-bit arm and 0.635 in the float arm of
  `embedding-inversion` are not comparable numbers. Scoring both arms' final
  strings with the float encoder gave 0.529 vs 0.635, and scoring both with
  the sign code gave 69.2% vs 71.8% bit agreement, so the arm trained on the
  code lost on the code's own metric. Pre-register the common ruler.
  (`embedding-inversion/ERRORS.md` #8)
- **A vec2text-style corrector refines what the zero-step base nearly has; it
  does not rescue a base that is underfit.** Check the base's greedy cosine on
  its own *training* set against dev before training a corrector: the same
  number means underfitting, and no amount of correction rounds will close a
  0.55 → 0.9 gap (the loop added 0.09 cosine and 1.6 points of exact match,
  then converged by round 3). vec2text's base starts near 0.9 after 5M pairs;
  40k pairs on t5-small starts at 0.55. Scale the base first.
  (`embedding-inversion/RESULTS.md`)
- **Measure the no-model baseline before concluding a small model earns its
  place.** Twenty ordered regex rules over structural cues routed an 18-tool
  Bluesky catalogue at **0.833** routable against 0.722 for a two-stage Cactus
  Needle router and 0.778 for Needle's *oracle* five-tool ceiling — at 0.022 ms
  against 324 ms, four orders of magnitude. On unseen queries from a different
  template family the rules held at **0.824**, so this is not simply
  overfitting. What the models bought was refusal (0.625 vs the regex's 0.183 on
  unseen data, where a catch-all fallback swallows everything off-topic) and a
  confidence score. Catalogues whose tools are distinguished by argument *shape*
  — handles, URIs, DIDs — hand a regex most of the task; catalogues distinguished
  by intent do not. (`monad-bsky/regex_only.py`)
- **A templated query generator overstates how much structure a real request
  carries, and every regex-router number in this repo is measured on the easy
  side of that gap.** Over the same 79 GitHub MCP routing targets, generated
  queries contained the `owner/repo` their tool requires **61-77%** of the time
  and had every required argument extractable **56-66%** of the time;
  hand-authored queries scored **13.5%** and **14.9%**. A template that renders
  `{pr}` renders it every time, while a person says "go ahead and merge it" —
  the referent was established several turns earlier. `monad-bsky`'s 0.833 was
  scored on 62 queries that all carried their handle, post URI or DID. Before
  trusting any structural router's eval, measure cue presence on requests you
  did not generate; and note the collapse is worse for argument *binding* than
  for tool choice, so a deterministic prefilter belongs on conversation state
  rather than on the current sentence. (`gh-mcp-regex-fit/context_probe.py`)
- **Fitting on structural cues alone is a one-minute test of whether a catalogue
  will take a regex router at all.** Inducing a decision list from the 23
  structural cues with no lexical features covered **4.9%** of training rows on
  the GitHub MCP catalogue and scored 0.029/0.013 held-out, against a Bluesky
  catalogue where the same layer did most of the work. The diagnostic is in the
  schemas: `owner` and `repo` appear in **40 of 50** GitHub tools, so the
  dominant cue discriminates nothing, while `pullNumber`, `path`, `sha` and
  `run_id` reach 8, 5, 4 and 2 tools. Run the cues-only fit before committing to
  a routing design — it distinguishes "signposted by argument shape" from
  "distinguished by intent" quantitatively rather than by eye.
  (`gh-mcp-regex-fit/fit.py --vocab cues`)
- **A fitted rule set loses to a hand-written one because a fitter can only
  learn the surface forms it was shown.** Greedy precision-constrained covering
  (CN2/RIPPER shape, <=2-literal conjunctions, abstain rather than fall back)
  scored **0.984** on the phrasing family it was fitted to and **0.239** on a
  held-out family, where rules written by hand from the same schemas scored
  0.696 and **0.546** (McNemar p=1.7e-44). The learned rules are not memorising
  entities — the entity pools were disjoint — they are sensible rules like
  `tok:diff -> get_diff` that never fire on "what code does this PR actually
  change", where the rule's author writes `\b(diff|patch|changeset)\b` from knowledge of
  the language. Laplace-corrected scoring, min-coverage 8 and dropping bigrams
  each moved coverage and precision without moving accuracy (0.191-0.227). The
  one intervention that helped computes features against the schema at inference
  time instead of learning them. If you fit routing rules, budget for a synonym
  source the training queries do not contain. **And note who that author is:**
  the "hand-written" comparison arm was Claude reading the 50 schemas, not a
  person — so the real contrast is model reasoning compiled once into
  deterministic rules versus statistics fitted from a corpus, and the compiled
  arm won. Budget an offline model pass to author the rules; the artefact still
  runs at 0.04 ms with no inference cost. (`gh-mcp-regex-fit/fit.py`)
- **Price a catch-all fallback rule by ablation before shipping one: it can take
  abstention to zero for no accuracy.** The same 73 hand-written rules with and
  without a catch-all scored abstention 0.925/0.950/0.867 against
  **0.000/0.000/0.000**, for accuracy deltas of +0.000, +0.000 and **+0.014**.
  This isolates `monad-bsky`'s 0.500 -> 0.183 refusal collapse to exactly that
  rule rather than to the rule set. A structural router should abstain and hand
  off; it should never own the decision that no tool applies.
  (`gh-mcp-regex-fit/handwritten.py --fallback`)
- **Two *deterministic* routers agreeing gates as well as two models agreeing,
  at microseconds instead of 11x latency.** A fitted decision list and a
  hand-written rule set naming the same target were right **0.775** (held-out
  templates) and **0.867** (hand-authored) over ~0.20 coverage, against 0.628
  and 0.667 ungated — the same shape as `monad-bsky/synergy.py`'s two-model
  0.880 at 0.455, without a second model in the loop. Weaker independence than
  two models have (shared cue layer and catalogue), so read it as optimistic;
  where they disagreed the hand arm was right 0.518/0.533 against the fitted
  arm's 0.202/0.333. (`gh-mcp-regex-fit/agreement.py`)
- **Dispatcher `method` enums are not where routing accuracy is lost.** Seven of
  the 50 GitHub MCP tools take a required `method` enum (`pull_request_read`
  alone has nine), turning 43 tools into 79 routing targets. Given the right
  tool, the hand-written router picked the right method 0.972/0.927/0.938 across
  three splits; choosing among the 43 tools is where every error lived.
  Collapsing a catalogue into fewer dispatcher tools to keep the tool count down
  looks free on this evidence — relevant given that declaring a sixth tool to
  Cactus Needle costs a fixed ~750 ms. (`gh-mcp-regex-fit/eval.py`)
- **A fallback that can score is worth +0.14 accuracy at zero abstention cost; a
  fallback that cannot is worth +0.014 at all of it.** Same catalogue, same
  precise hand-written rules in front: an unconditional catch-all took abstention
  0.867 -> 0.000 for +0.014 wild accuracy, while a *thresholded* encoder in the
  same slot gave **+0.136** wild accuracy (0.486 -> 0.622) with abstention
  unchanged at 0.867. On the hand-authored split the abstention line is flat for
  every threshold down to the selected one, because the scored arm is simply
  never confident about off-topic rows — a property no catch-all regex can have.
  It is also nearly free: 82% of requests never reach the scorer, so the cascade
  median is 0.088 ms against 0.071 ms for the rules alone, paying the 2-4 ms
  encode only on the tail. Cascade, do not fall back.
  (`gh-mcp-regex-fit/cascade_arms.py`)
- **In an API catalogue grammatical number is semantic, so stemming and
  lemmatisation delete the most discriminative token you have.** Plural names a
  list endpoint, singular a fetch-one. Lemmatising collapsed `branches` (idf
  4.37) to `branch` (2.76) and `issues` (2.98) to `issue` (1.66), dropping
  method-accuracy-given-tool from 1.000 to 0.500; Porter stemming merged 96 stems
  across `tag`/`tags` (`get_tag` vs `list_tags`), `workflow`/`workflows`,
  `commit`/`commits`, for 16 fixed against 83 broken on one split. Two
  independent implementations reached this by different routes. The exception:
  stemming *helps* recall@10 (0.892 -> 0.960), pulling gold into a shortlist
  while pushing it off the top — **stem if you are shortlisting, not if you are
  deciding.** (`gh-mcp-regex-fit/bm25_arms.py`, `spacy_arms.py`)
- **A lexical ranker is a good shortlister and a poor router; measure recall@k
  before judging it by top-1.** BM25 over training queries scored 0.635 top-1 on
  hand-authored GitHub MCP requests but **0.851 at k=5 and 0.919 at k=10** over
  79 targets, at 0.03 ms. That reframes tool-catalogue sizing: `needle-bsky`
  measured a fixed ~750 ms penalty for declaring a sixth tool to Cactus Needle,
  and a 0.03 ms shortlist keeping 85% recall at k=5 is how not to pay it. Also:
  **RRF lost to weighted sum at every weight** (0.554 vs 0.622) because the two
  component arms were of very unequal quality and only a weighted sum can
  down-weight the weak one. (`gh-mcp-regex-fit/bm25_arms.py`)
- **spaCy's general-English vectors do not supply domain synonymy, and the
  zero-lexical-overlap slice is how to prove it in one measurement.** On rows
  sharing no word with any label text — where lexical routing is structurally
  blind, n=77 on one split — an IDF-weighted `en_core_web_md` vector arm scored
  **0.000**, against 0.108 on rows lexical matching can see. Vectors moved "has
  anyone approved it" from lexically unreachable to **rank 21 of 79**: findable,
  not routable. Every spaCy arm lost to a 20-line IDF schema-overlap control with
  no spaCy in the path, at **250x** the latency (8.2 ms vs 0.03 ms). What the rule
  author (an LLM, offline) supplies writing `\b(diff|patch|changeset)\b` is the fact that those name one
  concept *in this API* — not a fact about English, so no general encoder has it.
  (`gh-mcp-regex-fit/spacy_arms.py`)
- **An agreement gate pays in proportion to how independent the second voter is.**
  Hand-written rules agreeing with a fitted decision list — which shares their cue
  layer and catalogue — gated at 0.192/0.775 (held-out) and 0.203/0.867 (wild);
  the same rules agreeing with a sentence encoder, which shares neither, gated at
  **0.355/0.864** and **0.351/0.923**, roughly 1.8x the coverage at higher
  precision. `monad-bsky` established that agreement beats a calibrated
  confidence head; the gradient is the new part, and it says to pick a second
  voter that fails differently rather than one that is merely separate.
  (`gh-mcp-regex-fit/cascade_arms.py`)
- **A held-out query family written to avoid the training family's verbs is
  adversarial toward the schema, not just toward the fitter — check it with a
  zero-parameter ranker.** A BM25 arm over schema text fits nothing, yet dropped
  0.611 -> 0.200 across the two families, a -67% fall against the fitted decision
  list's -76%. Since a zero-parameter ranker cannot overfit, most of that gap is
  a property of the split. Confirmation: **hand-authored queries outscored the
  "held-out" generated ones on every schema-reading arm** (0.405 vs 0.200 BM25,
  0.378 vs 0.260 encoder). Generated held-out families of this construction
  overstate generalisation loss; a zero-parameter baseline separates the split's
  difficulty from the model's failure for the cost of one run.
  (`gh-mcp-regex-fit/bm25_arms.py`)
- **A local module shadowing a PyPI package fails as `AttributeError`, not
  `ImportError`, so dependency guards do not catch it.** spaCy's dependency chain
  imports a package named `catalogue`; a `catalogue.py` in the working directory
  shadows it and `import spacy` dies with "module 'catalogue' has no attribute
  'create'", which reads like a broken spaCy rather than a name collision. Guard
  optional-arm imports with `except Exception`, and hide the directory plus swap
  `sys.modules` around the third-party import if a rename is not possible.
  (`gh-mcp-regex-fit/spacy_arms.py`, `arms.py`)
- **Truncating schema text in a harness silently handicaps every arm that reads
  it — measure the cap before trusting a "the schema lacks the words" finding.**
  A 240-character cap on parameter descriptions cut the `method` enum glosses on
  exactly the three GitHub MCP dispatchers that document them (`pull_request_read`
  kept 3 of 9). Rebuilding at full length doubled the glossed text and moved
  held-out accuracy only 0.200 -> 0.224, so the finding survived — but it was the
  harness, not the catalogue, that was being measured until it was checked.
  (`gh-mcp-regex-fit/catalogue.py --full`)
- **A retry cascade beats any single accept-gate on the coverage/precision
  frontier.** Accepting on Needle's own confidence first, then on
  Needle/Monad agreement, then escalating, gave **0.613 coverage at 0.842
  precision** where the confidence gate alone gave 0.323 at 0.800 and agreement
  alone 0.435 at 0.889. Different tiers accept on different evidence, so the
  cascade keeps queries a single threshold discards. A third tier that re-asks
  with a rewritten query added 1–3 queries out of 24 and lowered precision.
  (`monad-bsky/cascade.py`)
- **Constraining a fine-tuned generative model to score a fixed label set can
  cost more than the hallucinations it prevents.** Scoring Monad's 18 declared
  tool names by `log P(name)` and taking the argmax makes undeclared names
  unreachable and yields a softmax confidence, but scored **0.241** routable
  against **0.481** for letting the same model generate freely — top-3 only
  0.407. Verified against a harness bug with independent full forward passes
  sharing no KV cache. A model trained to emit a derivation then a call does not
  carry its decision in the marginal at one token position; a decode grammar
  constrains the *path* and preserves generation dynamics, label scoring does
  not. (`monad-bsky/classifier.py`)
- **A model that corrupts identifiers cannot be the stage that restates the
  request.** Fine-tuned Monad mangles handles inside its own `<think>` trace
  (`simonwillison.net` → `simanwillander.net`) before any structured output is
  produced, so an english → small-model → router pipeline hands the router a
  corrupted string to copy faithfully. Check whether a proposed rewriter
  preserves literals before designing around it. (`monad-bsky/RESULTS.md`)

- **Two small models agreeing is a better accept-gate than one model's
  calibrated confidence head, at the same coverage.** Cactus Needle's two-stage
  router and a fine-tuned Monad independently naming the same tool were right
  **0.880** of the time over **0.455** coverage; Needle's own confidence head
  reached only 0.741 at 0.491 coverage and needed to drop to 0.236 coverage to
  match 0.846. The signals compose — agreement plus confidence ≥ 0.4 gives 0.929
  at 0.255. Two properties make this worth reaching for: agreement needs **no
  confidence head**, which matters because fine-tuning destroys Needle's, and the
  two signals are close to independent (a post-hoc score over one model's logits
  versus a second model trained on different data under a different objective).
  The cost is running both models — 11x latency here — so it suits batch or
  high-stakes calls, not a phone. (`monad-bsky/synergy.py`)
- **A calibrated confidence score does not transfer to another model's answers
  on the same query.** Needle's head separated its own correctness (mean 0.584
  right / 0.392 wrong) and was flat-to-inverted on Monad's (0.486 / 0.532),
  getting *worse* at higher thresholds: at confidence ≥ 0.8 Needle was 0.867
  accurate and Monad 0.400. Calibration is a property of the model that emitted
  it, not a difficulty score for the input. Do not reuse one model's confidence
  to gate another's output. (`monad-bsky/synergy.py`)
- **Price a hallucinated-name rate in accuracy points before building a grammar
  for it.** Fine-tuned Monad invented undeclared tool names on 14.5% of queries,
  but snapping them to the nearest declared name by edit distance fixed only two
  queries (+3.7 points): most invented names sat on queries that were misrouted
  anyway. A constrained decoder is still the right call for other reasons —
  malformed output, unbounded values — but the accuracy it recovers can be a
  fraction of the violation rate. (`monad-bsky/synergy.py`)

- **A small model's failure to fill tool arguments is usually transcription, not
  routing — measure the two separately before blaming the model's reasoning.**
  Fine-tuned Monad (56M) picked a defensible tool far more often than it
  reproduced the identifier the request contained: over 41 eval arguments that
  appear verbatim in the query it emitted the right string **51%** of the time,
  against **78%** for Cactus Needle's untuned base and **90%** for its LoRA.
  `austegard.com` came back as `afethew.com`, `jetstream` as `jetforek`. Score
  "did it copy the span" as its own metric; a combined arguments-correct number
  hides which half is broken. (`monad-bsky/copy_probe.py`)
- **Do not attribute a copying failure to tokenizer vocabulary without measuring
  both tokenizers.** The obvious story — Monad's 8,192-piece prose vocabulary
  shatters handles and DIDs — was written into a draft and is false: Cactus
  Needle carries **the same 8,192 pieces** and segments the same strings
  identically (`austegard.com` is `['a','ust','eg','ard','.','com']` in both;
  111 vs 109 pieces over ten identifiers). The cause that survives is the
  training objective, and the evidence is that Needle's *base* weights, never
  exposed to the experiment's data, already copy at 0.780.
  (`monad-bsky/ERRORS.md` #1)
- **More fine-tuning made verbatim copying worse while training loss kept
  falling** — 0.561 at one epoch to 0.512 at three, train loss 0.0001. Fitting
  the training set's identifiers is not the same operation as transcribing an
  unseen one, and nothing in the loss distinguishes them.
- **A validation split drawn from your own generator measures template fit, not
  generalisation.** Monad's val loss improved 7.5x across three epochs (0.0128 →
  0.0040 → 0.0017) while eval accuracy went 0.389 → 0.481 → 0.444. If the
  held-out rows come from the same templates as the training rows, the curve
  will look excellent regardless. Judge checkpoints on the task eval.
  (`monad-bsky/ERRORS.md` #5)
- **An unconstrained decoder invents tool names, at a rate worth pricing.**
  Fine-tuned Monad emitted names that were never declared (`get_posts`,
  `get_replies`, once `get_spammer.bsky.social`, assembled from the query's own
  handle) on **6.5% of queries after one epoch and 14.5% after three** — rising
  with training. A grammar compiled over the declared names makes this
  impossible rather than unlikely, which is a concrete reason to prefer a
  constrained decoder over a larger model. (`monad-bsky/RESULTS.md`)

- **A model whose layer stack is an `nn.scan` can be grown to arbitrary depth
  by concatenating along one axis — check for a scanned stack before assuming
  depth is fixed at export.** In Cactus Needle 2 every per-layer tensor carries a
  leading `num_layers` axis (block weights inside the scanned collection, MHC
  lane parameters as explicit `(L, ...)` arrays) and nothing downstream hardcodes
  the count, so growth is `np.concatenate` plus a config bump. Verified
  byte-identical (`max |delta| = 0.0`) at 27 -> 31 and 27 -> 48 layers with
  identity-initialised blocks. The identity recipe is worth stealing for any
  gated-residual architecture: drive the residual gate's pre-sigmoid parameter to
  a value that underflows (a zero-init gate is `sigmoid(0) = 0.5`, **not**
  identity — the most common way to get this wrong), zero the second branch's
  output scale, and set any learned mixing matrix to a logit scale large enough
  that its normaliser returns the identity. Note an init that is *called*
  identity may not be one: this checkpoint's `_res_identity_init` is `4.0 * I`,
  which Sinkhorn maps to ~1.8% off-diagonal mass; 40 is needed for an actual
  identity. (`needle-depth-growth/README.md`)

- **Growing a small model deeper is blocked by the corpus, not the checkpoint.**
  The grown layers contribute exactly nothing until trained, and training them is
  full-parameter pretraining: a LoRA-only trainer cannot express it, and 800
  templated task rows do not fit 4.4M newly-added parameters. Before reaching for
  depth up-scaling on a shipped small model, price the pretraining run — the
  surgery is the cheap half by two or three orders of magnitude. Related: check
  the architecture's own depth ablation first, which for this family is U-shaped
  at iso-param with a 20-layer optimum at d_model 512 while the shipped model is
  already at 27. (`needle-depth-growth/README.md`)

- **A tool schema routes a small model through two near-equal channels — the
  tool's name and its description — and neither alone is enough.** Measured over
  one 18-tool catalogue and 54 queries with a 2x2 of {names opaque
  (`tool_01`..`tool_18`)} x {descriptions replaced by a constant string}: both
  intact **0.611**, names only 0.444, descriptions only 0.407, neither **0.074**
  against a 0.056 chance floor. Deleting either channel is significant (paired
  McNemar **p=0.035** and **p=0.019**); the difference *between* them is 0.037 at
  p=0.82. Against the floor, names are worth 0.370 and descriptions 0.333 while
  both together are worth 0.537, so roughly a quarter of each is carried by the
  other. Budget schema effort across both, and do not assume prose is where the
  routing lives. (`needle-tool-naming/RESULTS.md`)

- **Improving tool names is not a lever; wrecking them is.** A systematic
  rewrite of all 18 names to `<verb>_<distinguishing object>`, descriptions
  unchanged, reproduced the original to three decimals at both catalogue sizes
  (0.611 flat, 0.778 oracle-5, paired **p=1.00** both). Mechanically rotating the
  same names onto confusable neighbours cost 18.5 points. So a name that is
  merely *adequate* is already spending its full value, while a misleading one is
  expensive — spend review effort on catching collisions, not on polish.
  (`needle-tool-naming/RESULTS.md`)

- **Uniform, mutually-parallel tool names flatten a calibrated confidence head
  even when accuracy is unchanged — check the gate after any schema edit, not
  just the accuracy.** The rule-written naming above matched baseline accuracy
  exactly and dropped confidence separation (mean on correct minus mean on wrong)
  from **0.191 to 0.101**, because mean confidence on *wrong* calls rose 0.392 ->
  0.480. For a model whose deployment case is act-above-threshold-escalate-below,
  that is a straight regression delivered by a change that looks free in the
  accuracy column. The mirror case is informative too: when a tool's name and its
  description disagree, the model can still answer correctly off the description
  and its confidence collapses (0.584 -> 0.167 on the same query).
  (`needle-tool-naming/RESULTS.md`)

- **A contrastive tool-retrieval head reads descriptions, and a wrong name hurts
  it more than a missing one.** Retrieval cost (oracle-5 accuracy minus
  full-catalogue accuracy) over the same variants: **0.056** with opaque names and
  real descriptions, **0.185** with real names and no descriptions, **0.278** with
  names rotated onto neighbours. If a catalogue is too big to render and a
  retrieval head is picking the subset, the descriptions are what it selects on —
  but note the decode uses them too, since the +26pp `auto`->`tuned` description
  rewrite in `needle-bsky` survives an oracle catalogue at +20.4pp.
  (`needle-tool-naming/RESULTS.md`)

- **Read the fine-tuner's target list before reasoning from an architecture
  paper to why a fine-tune failed.** Cactus's attention-only paper
  (arXiv:2607.18363) localizes a SAN's content storage to the attention output
  projection, which invites the conclusion that a LoRA leaving two categories
  unmoved must have missed that write path. It does not:
  `needle/model/finetune.py` sets `LORA_TARGETS = ("q_proj", "k_proj", "v_proj",
  "gate_proj", "out_proj")` and, resolved against the shipped checkpoint, reaches
  **28.31M of 45.21M** parameters. What it cannot reach is the two Engram
  n-gram tables (8.39M, **18.6%** of the model), their key/value projections, the
  token embedding, the contrastive head and the confidence head. Ten minutes with
  the checkpoint replaced a plausible story that would have cost a two-hour
  rerun. (`needle-tool-naming/ERRORS.md` #1)

- **A shipped model is usually its architecture paper plus the parts the paper
  concluded it needed.** Cactus Needle 2's model class is literally
  `SimpleAttentionNetwork`, but the 45,211,383-parameter checkpoint also carries
  `Engram` (hash-indexed n-gram lookup tables at two layers, 18.6% of
  parameters — the parametric store the paper concludes an attention-only stack
  lacks) and `HadamardMLP` (Walsh-Hadamard channel mixing, 3x512 diagonal
  parameters per block, nonlinear composition at near-zero parameter cost).
  Reading the paper as a description of the product overstates what was removed.
  (`needle-tool-naming/RESULTS.md`)

- **A small-model fine-tune can be a wash on accuracy and still cost you the
  calibration head — check whether your serving stack keeps the head before
  spending the compute.** Cactus documents that fine-tuning does not update
  Needle's confidence head, so a tuned agent reports `confidence: None` and warns
  once at construction. Measured: 800 templated rows, LoRA r16, 3 epochs, ~2 h of
  4-core CPU moved routable top-1 from 0.611 to 0.667 (paired McNemar **p=1.0**),
  regressed off-topic refusal from 0.625 to 0.375, and left the two weakest
  categories — both explicitly covered by the training templates — at exactly
  their base scores. The gate it removed was worth more than the accuracy it did
  not add. (`needle-bsky/RESULTS.md`)
- **A confidence head that never clears any usable threshold is the answer, not
  a missing result.** Needle 2's extraction over free-form social text scored
  below 0.05 on all 22 attempts across three schema shapes (max 0.0434), while
  the same model's routing on the same corpus reaches 1.000 precision at 0.9. Two
  capabilities of one model can have completely different operating points; test
  for the operating point rather than eyeballing outputs. Related: fields that
  ask for a summary (`subject`: "the main thing the post is about") fall outside
  a span-copying extraction contract by construction, and get filled with
  arbitrary nearby spans rather than refused. (`needle-bsky/extract_demo.py`)

- **A small tool-calling model is far worse at picking a category than its own
  retrieval head is at picking a tool.** Splitting an 18-tool catalogue into five
  groups of ≤5 and asking Needle 2 to choose the group first scored **0.370**
  routable top-1, 24 points *below* just declaring all 18 (0.611) — its errors
  were systematic, not noisy (9 of 15 account queries landed in one wrong group, 3 were right).
  The same split with ~20 lines of regex over structural cues as stage 1 scored
  **0.722**, above the flat arm and most of the way to the five-tool oracle
  ceiling (0.778). These models are trained to map a concrete request onto a
  concrete callable; a group description is not one. If a design needs a
  pre-filter, make it deterministic, and remember a stage-1 error is
  unrecoverable — the right tool is then absent from stage 2 entirely.
  (`needle-bsky/two_stage.py`)

- **A grammar-constrained router's confidence head scores the whole call, so an
  optional argument you declared but the query never licensed poisons the score
  of an otherwise-correct routing decision.** Cactus Needle 2 emitted
  `get_user_posts(handle='pfrazee.com', limit=10)` for "what has pfrazee.com
  been posting lately" — right tool, right handle, invented `limit` — at
  confidence **0.0004**. Dropping every non-required argument from the same 18
  schemas cut the invented-argument rate from 0.518 to 0.222 and raised mean
  confidence on correct calls from 0.309 to 0.584, which is the difference
  between a gate that can trade coverage for precision (38% coverage at 0.762,
  20% at 0.909, 13% at 1.000) and one that reaches high precision only by
  keeping one call in fifty. Routing accuracy itself barely moved (p=0.11), so
  the reason to trim arity is the **gate**, not the accuracy. Declare only the
  arguments you need the model to fill. (`needle-bsky/RESULTS.md`)
- **`loss 0.0000` at step 5 of a fine-tune is truncation, not an easy task.**
  Training rows that declared all 18 tool schemas tokenized to 1,642 tokens
  against `--max-len 1024`; the target follows the tool block, so every label
  position was cut and masked. Before believing any fine-tune loss, tokenize the
  longest row with the trainer's own tokenizer and compare against `max_len` —
  it is one command and it distinguishes "converged" from "learned nothing".
  (`needle-bsky/ERRORS.md` #1)
- **Match the training context to the decode context when the serving stack does
  retrieval.** Needle renders at most five tools per turn, chosen by a retrieval
  head, so a training row declaring the full catalogue trains on a context the
  model will never see at inference — and is what blew the token budget above.
  Generating rows with the correct tool plus four distractors fixed both at once.
  (`needle-bsky/gen_data.py`)
- **Declaring a sixth tool to Cactus Needle costs a fixed ~750 ms per turn; the
  seventh through eighteenth are free.** Median turn on 4 CPU cores: 284 ms at 5
  tools, 1034 ms at 6, 1109 ms at 18. Retrieval engages above five and embeds
  the query every turn. `tool_index_path` does not help — it caches the *tool*
  embeddings computed once at init, not the per-turn query embed (measured:
  1090–1124 ms with the index, 1150 ms without). Size agent catalogues at five
  or accept the flat penalty; there is no gradient in between.
  (`needle-bsky/results_latency_vs_catalogue.json`)
- **Retrieval, not selection, is where a small router loses most of its
  accuracy.** Giving each query its own five-tool catalogue containing the right
  answer lifted routable top-1 from 0.611 to 0.778 (tuned-min) and 0.704 to
  0.815 (tuned) over the same 54 queries — roughly a third of the remaining
  errors were the right tool never entering the context. If a router
  underperforms, measure the oracle-retrieval arm before rewriting the selector's
  prompts. (`needle-bsky/oracle.py`)

- **Sorting texts by token length before batching a transformer encode is
  bit-identical, not merely close — and worth ~1.37x, not the 2x the intuition
  promises.** Padding is masked out of attention, and last-token pooling indexes
  `mask.sum(-1) - 1`, so batch composition cannot reach the output: measured
  **max absolute difference 0.0** across 48 docs between length-sorted and
  source-order batching, and again across batch size 8 vs 16
  (`ttt-embed-quantized/encode.py --parity-check`). Because it is exact rather
  than approximate, it needs no accuracy budget and can be applied to artifact
  encodes that must stay comparable to earlier runs. But **measure the speedup
  rather than reasoning it out**: "halve the padding, halve the time" predicts
  ~2x; a 240-doc A/B gave **1.37x** (4.3 → 5.8 docs/s), because attention is not
  the whole cost and the sort only helps within a batch. Corollary for progress
  logs: with length-sorted batches the early throughput reading is a large
  overestimate (14.7 docs/s falling to a 5.9 docs/s final average here), so an
  ETA computed in the first minute of a sorted run is systematically optimistic.
  Independently, **plain mini-batching is bit-exact too** — batch 32 vs batch 4
  on this encoder gave `max|Δ| = 0.000e+00` across all 256 dims, upgrading
  `q4-official-vs-ours`' first-principles argument (it mini-batched to dodge a
  ~26 GB attention-mask `Expand` OOM) to a measurement. **Batch size is a pure
  throughput knob on a masked, last-token-pooled encoder**, so an artifact never
  depends on it. Cheapest possible guard: encode one batch two ways and diff.
  (`ttt-embed-quantized/RESULTS.md`)
- **Two independent implementations of this encode produced bit-identical
  vectors wherever the input strings were identical** — 4,128 of 5,183 documents
  and 300 of 300 queries matched to the last bit across two containers, two
  authors and two loaders, with **zero** cases of same-string-different-vector.
  Worth knowing before budgeting for nondeterminism: jina-v5-nano q4 on ONNX
  Runtime CPU is reproducible, so any diff between two runs of it is a diff in
  the *inputs*, and can be chased as one. Do not attribute an embedding
  mismatch to float nondeterminism without checking the strings first.
  (`ttt-embed-quantized/RESULTS.md`)
- **"The RHT is faster" is a claim about a specific implementation at a specific
  d — check which function you are actually calling.** remax's
  `remax.rotation.rht_rotation` at its floored rounds=2 reproduces its documented
  1.5-1.8x over Haar QR (measured 1.70x / 2.06x / 1.65x at d=256/768/1024), but
  `remax_kb.projection.srht_matrix` is a **different** implementation and is
  **1.4-3.0x slower than Haar** at every dim measured — and it is remax_kb v2's
  *default*. That is deliberate, not a defect: srht is seed-only and bit-for-bit
  reproducible by a non-NumPy reader, where Haar's PCG64 + Ziggurat + LAPACK QR
  is not, and a mismatched projection flips ~50% of code bits. Projection choice
  is a **portability** decision; do not reach for it to fix latency. Rounds
  matter too (rht r=2 31 ms vs r=3 43 ms at d=256), and remax floors at 2 for a
  measured reason. Retrieval was neutral across haar/rademacher/srht (R@10 spread
  <=0.022, straddling fp32), so quality does not break the tie either.
  (`bekko-embedding-bench/RESULTS.md` §7)

- **A seed-derived rotation reconstructed per query can dominate query latency —
  and this is the third time it has bitten in this repo.** A hybrid index's query
  measured ~400 ms, of which 270 ms was charged to "decode". The actual decode of
  858 vectors is 22 ms; **200 ms was rebuilding a Haar rotation** (Householder QR,
  O(d^3) at d=384) on every single query. Prior instances: `remax_kb`'s
  `_stacked_simhash_encode` rebuilding k rotations per query (87% of query time,
  `bekko-embedding-bench`), and `repo-index` regenerating its rotation from seed
  (fixed by committing `rotation.npy`). Two fixes, and the cheaper one is not the
  obvious one: persisting a d=384 Haar matrix costs 576 KB, whereas
  `rotation="rht"` **builds in 6.2 ms instead of 171 ms and costs nothing** — and
  remex measured RHT as retrieval-indistinguishable from Haar (-0.0001 +/- 0.0013,
  experiments#11). Prefer the cheap construction over the stored matrix when the
  library offers one. Check where the time actually goes before believing a
  profile label: "decode" was 90% not-decode.
  (`hybrid-code-index/RESULTS.md`)
- **In a hybrid index the lexical arm is usually the bigger artifact.** BM25
  postings for `remax` are 245 KB against 93 KB of remex 2-bit dense codes — 2.6x
  — and postings scale with *vocabulary*, not chunk count, so a corpus with
  hashes, IDs or floats in it explodes them (138,685 terms / 6.36 MB on a
  JSON-heavy corpus where the dense side stayed at 1 MB). If an index is too
  large, look at the lexical side first; the intuition that embeddings are the
  expensive part is wrong here. **Correction to an earlier version of this entry:** BM25 *is*
  incrementalizable. Its idf is derived at query time from `len(postings[t])`
  and `n`, so there is nothing precomputed to invalidate when a document is
  added or dropped; the only reusable work is tokenization, cacheable by content
  hash. The point stands anyway for a different reason — fitting BM25 is 0.3 s
  against a 36 s dense encode, under 1% of build time, so it is not where
  incremental effort pays.
  (`hybrid-code-index/RESULTS.md`)
- **A relocated file is indistinguishable from a deleted one by path — detect
  moves by content.** `git log --diff-filter=D` reports a moved file as deleted
  at its old path. Building a "deleted content" corpus from that put **live**
  content into the gone-corpus: 5 of 21 `remax` files had been relocated
  (`src/remax/bench/*` → `bench/*`), inflating the corpus 27% and manufacturing a
  false positive where a *live* `crossover.py` satisfied a query whose gold was
  its deleted path. Detect by content overlap (>50% of non-trivial lines present
  in some live file), not by path or basename — basename matching would wrongly
  drop `src/remax/bench/__init__.py`, which is genuinely gone. General form:
  **when a control arm scores on a query only the treatment should be able to
  answer, suspect the answer key before believing the arm.** That anomaly, not
  inspection, is what surfaced this.
  (`history-tombstone-index/RESULTS.md`)
- **Cost the baseline before optimizing against it.** A per-repo routing tier
  was built and tuned over three 18-minute encodes so a client could fetch only
  the partitions it needs — then one command showed the *entire* 9-repo account
  index is **8.54 MB** (2.37 MB dense + 6.17 MB postings, 25,904 chunks
  including scikit-learn) against a **157 MB encoder the client already
  downloads**, with a flat scan over everything costing **7.6 ms**. The
  optimization targets something 18x smaller than an existing required
  download. Before measuring how well a shortcut works, measure what the
  un-shortcut path costs; "fetch everything" is often the correct design at
  personal-account scale and only stops being so past ~1M chunks. The failure
  is seductive because the shortcut's *own* metrics look like progress —
  recall@k improved across four card designs while the whole exercise was moot.
  (`account-routing-tier/RESULTS.md`)
- **A README states a project's identity, not its inventory — do not build a
  router from front matter.** Routing queries to the right repo by embedding
  READMEs failed on scikit-learn: its `README.rst` contains **zero** occurrences
  of "gradient boosting", "one-hot", "cross validation", "sparse" or "estimator"
  while its tree has 296 files matching "sparse" and 311 matching "estimator" —
  it is badges, install instructions and links. A card built from repo-level
  tf-idf terms plus module paths beat the front-matter card at every k **with
  2.5x fewer chunks**. The trap is that the front-matter card *looks* obviously
  right, and a related real bug (the card list held only `README.md`, so a repo
  shipping `README.rst` had no README at all) supplies a plausible wrong
  explanation for its failures — fixing that moved recall@1 47% -> 43%.
  (`account-routing-tier/RESULTS.md`)
- **Ranking a group by its best member rewards having more members.** Splitting
  large repos into several routing cards, to fix a genuine 350x capacity
  imbalance, made ranking *worse* at low k (recall@1 53% -> 47% for 3.7x the
  cards) because a repo's score was the max over its cards: more cards is more
  draws from the score distribution, so a split group's maximum rises for
  reasons unrelated to relevance. Any per-group aggregation over a variable
  number of items needs a count correction; `max` has none, and neither does
  "best chunk per file" when files differ wildly in length.
  (`account-routing-tier/RESULTS.md`)
- **Three corpora, three question classes, and they are orthogonal — a corpus
  aimed at the wrong class is inert, not harmful.** Measured on `remax`: the
  working tree answers *what does the code do*, deleted-file tombstones answer
  *how did the removed thing work*, and PR bodies answer *why was it done that
  way*. Adding tombstones to a rationale benchmark moved nothing (6/8 -> 6/8);
  adding PR bodies took it to 8/8. Adding tombstones to a mechanism benchmark
  took 0/6 -> 6/6. So they stack without the arms fighting, and each should be
  justified against the question class it serves rather than a pooled score that
  hides which one is carrying. Cost is small — 43 merged PRs is +12% corpus, and
  17 deleted files +19% — but PR bodies are **not in git**, so indexing them
  makes network and a token a hard dependency of a rebuild that is otherwise
  pure filesystem. Two conditions before believing this transfers: check the
  repo's *median PR body length* (remax's is 2,727 chars because every PR is
  agent-authored; a repo of "fixes #12" bodies gets noise with a title attached),
  and have the build degrade to the offline corpora rather than fail.
  (`pr-decision-log/RESULTS.md`)
- **A corpus that does not come from your file walker must re-implement your
  file walker's exclusions — or it will index exactly what you configured out.**
  Adding a tombstone corpus (deleted files, recovered at their last living
  revision) to the account index first measured **74,822 chunks against a
  13,257-chunk working tree**: 1.7x the entire live index, from three repos. A
  deleted path gets no `stat()` and no `rglob`, so extension, `skip_dirs`,
  `skip_names`, the repo's own `exclude` list and the size cap all silently stop
  applying, and a 767,692-line deleted embedding dump enters a corpus the live
  index refuses at 1 MiB. Filtered, 47x smaller. The same trap is waiting for any
  corpus assembled from git history, an API, or a database rather than from
  `discover()`. Extract the predicate and call it from both.
  (`account-index-corpora/RESULTS.md`)
- **A per-repo corpus result does not survive the move to account scale
  unchanged — the same corpus can invert.** Tombstones measured +19% and 0/6 ->
  6/6 on `remax`, a library whose deletions are hand-written source. Account-wide
  they are +11.8% nominal but **~94% deleted machine-generated data**:
  claude-workspace contributes 1,484 tombstone chunks against a 232-chunk working
  tree, of which ~23 are prose or source. A repo that generates data files and
  later deletes them has a deletion record dominated by them, and no per-repo
  measurement on a library-shaped repo can see that. Two mechanisms only visible
  at account scale: relocation detection must compare **across** repos (a
  migration deletes in one and lands in another — 540 files here), and candidate
  matching must be restricted (by basename) or the guard is O(dead x live).
  PR bodies do transfer: +3.2%, and the median-body-length condition holds.
  (`account-index-corpora/RESULTS.md`)
- **A token that can clone a repo cannot necessarily read its pull requests, and
  the build will not notice.** Indexing merged PR bodies account-wide fetched 53
  of 65 repos; the other 12 returned `HTTPError` on `/pulls` while cloning fine
  in the same run, because the PAT carries contents read but not pull-request
  read on them. The corpus came out ~18% short with every other signal green.
  Two things made it visible rather than silent: the fetch degrades per repo
  instead of failing the run, and it emits a `::warning::` naming the count. Any
  corpus assembled from an API needs both — degrade *and* announce — because a
  smaller corpus still builds, still verifies, and still answers.
  (`account-index-corpora/RESULTS.md`)
- **`--depth N` on a clone buys an arbitrary fraction of the deletion record,
  not a cheap one.** `git log --diff-filter=D` sees only the grafted window, so
  shallow-clone deletion coverage is a function of the repo's commit rate rather
  than of anything chosen: `--depth 50` found **2 of 18** deletions in one repo
  and 640 of 644 in another. It is also not saving anything — depth 1, depth 50
  and a full clone measured 6.5 s / 7.3 s / 7.4 s summed over three repos, with
  no consistent sign, because fixed per-clone overhead dominates the extra
  bytes. If history is needed, take all of it; if it is not, take depth 1. The
  middle is a number that looks tuned and is not.
  (`account-index-corpora/RESULTS.md`)
- **A build gated on "what changed" will not notice that its own configuration
  changed.** The account index skips every step when no repo's `pushed_at` has
  moved, which is what makes a quiet run cheap — so a dispatch that turns a new
  corpus on hits the early exit and reports success having rebuilt nothing. Any
  content-derived skip check has to diff the *build settings* alongside the
  inputs. Same shape one layer down: in a sharded build, three processes rebuild
  the corpus independently and match rows by content hash, so a setting passed
  as a per-job flag rather than carried in the shared plan artifact does not
  error when it diverges — it silently re-encodes everything.
  (`account-index-corpora/RESULTS.md`)
- **Writing your rejections down preserves the verdict, not the mechanism.** A
  repo with an explicit "delete the driver, never the record" convention
  (`remax`) answered 5/6 "was X ever tried?" questions from its surviving prose
  alone — and **0/6** "how was X implemented?". A writeup saying "the encoder,
  its CSR-builder and a BEIR benchmark were all built" tells you the thing
  existed and lost; it does not carry the signature, the batching, or what the
  tests asserted. Indexing deleted files alongside the working tree scored 12/12
  where the tree alone scored 5/12, for +19% corpus. So the discipline is worth
  keeping *and* is not a substitute — and if you want the mechanism to survive a
  deletion, the writeup has to contain the code, not describe it.
  (`history-tombstone-index/RESULTS.md`)
- **More retrieval arms is not monotonically better — RRF is unweighted, so a
  weak arm votes as loudly as a strong one.** Fusing dense + stored-BM25 scored
  24/24; adding ripgrep as a third arm dropped it to **22/24**. Fusion helps only
  when the arms fail on *different* queries and each is individually credible;
  an arm whose ranking is near-noise on one query class (rg on "find a file like
  this one": 3/9) actively drags the consensus. Test each arm alone before
  fusing, and add an arm only if the fused score improves — not because more
  signal sounds better. Related: **ripgrep cannot be a fusion arm for similarity
  queries at all**, because it returns a set rather than a ranking, and counting
  matched terms does not recover a ranking it never produced.
  (`hybrid-code-index/RESULTS.md`)
- **Volume does not predict corpus pollution — similarity to real queries does.**
  Two dilution cases in the same tool, opposite outcomes: 173 `run_NN.md` model
  generations at **20%** of the corpus measurably crowded out real answers
  (keyword agreement 8/10 → 10/10 once excluded), while generated `.json` results
  data at **79%** of the corpus was completely **inert** (24/24 fused, with and
  without). The difference is that the model output was topically on-subject
  *prose* competing directly with real answers, whereas JSON is lexically alien —
  the encoder maps it somewhere no natural query goes. So do not reach for a
  build-time exclusion on size or share; measure whether the content is
  *reachable* by the queries you serve. It is not free either way: the lexical
  arm's postings inflated 1 MB → 6.36 MB (138k terms) on the JSON.
  (`hybrid-code-index/RESULTS.md`)
- **Incremental indexing is exactly equivalent to a full rebuild only for
  components that are not fitted on the corpus.** Content-hash chunk reuse gave a
  **bit-identical** matrix (max abs delta 0.000e+00) at 0.2 s against a 537 s full
  build — 2735x — because the encoder is per-chunk independent and remex
  quantization is data-oblivious. **BM25 breaks this**: IDF shifts for every term
  whenever any document is added, so the lexical arm must be refit wholesale
  (affordable at 5.2 s, but not incrementalizable). Same for PCA, k-means, ITQ,
  and PQ codebooks. Before building an incremental path, ask which components
  depend on corpus statistics — those are the ones where "incremental" silently
  means "approximate". Note also what incremental does *not* fix: a **committed**
  index is a binary blob stored whole per commit (1.00 MB codes + 6.36 MB
  postings here, ~1.5 GB of history at 200 rebuilds), so cheap rebuilds and cheap
  history are separate problems with separate fixes.
  (`hybrid-code-index/hcindex.py::incremental`)
- **Documenting a failure mode does not prevent recurrence — only structure
  does.** The "evaluation harness sits inside the corpus it measures" bug has now
  occurred **four times** in this line of work: `code-index-duplication` (the
  harness retrieved itself for 4 of 9 NL queries, worth 2 points of hit@5),
  `hybrid-code-index`, `pr-decision-log`, and `account-routing-tier` — the last
  two *after* it was diagnosed, written up here, and explicitly guarded against
  in an earlier harness. Each new harness is a fresh opportunity to forget. The
  fix that holds is making self-exclusion the default in the corpus builder
  (`hcindex.build_corpus` excluding the caller's own directory) rather than
  something every harness must remember to pass. Generalise: if a rule has to be
  re-applied by hand at each new call site, expect it to be missed at some of
  them, and move it into the callee.
  (`account-routing-tier/RESULTS.md`)
- **A baseline scoped to a narrower corpus than the system under test reports
  improvements as regressions.** After `repo-index` was extended from `.md` to
  `.md`+`.py`, its keyword benchmark fell 10/10 → 7/10 and looked like a clear
  regression to revert. All three "regressions" were the index returning the
  **definition** instead of a prose mention — `ascii_fold` → `_lib/textnorm.py`,
  `GRID_VERSION` → `remex-vs-higgs-ablation/grids.py` — and the grep arm was
  still pinned to `--glob '*.md'`, so a correct `.py` answer could not score.
  Matched arm: 9/10. Whenever the system's corpus, file types, or candidate set
  changes, re-scope the baseline in the same commit; a frozen baseline silently
  becomes a different question. Related trap in the same tool: a *harness that
  embeds its own queries* joins the corpus it searches — `code-index-duplication/
  run.py` contains all nine NL queries verbatim and retrieved itself in the top 5
  for 4 of 9, worth 2 points of hit@5. (`code-index-duplication/RESULTS.md`)
- **Report the configuration the tool ships, not the one the harness finds most
  flattering.** The same experiment first scored 9/9 excluding only the query
  *file* — but in real CLI use, same-directory neighbours filled every result
  slot, so `--file` excludes the query's whole *directory*. The harness was
  changed to match before any number was written down. Headline was unchanged
  here; the discipline is what matters, because the gap between "what I measured"
  and "what it does" is invisible in the writeup unless you go looking.
  (`code-index-duplication/RESULTS.md`)
- **A semantic index over a repo that stores model output will rank that output
  against real questions — exclude generated directories.** `repo-index` indexed
  `haiku-assessment/**/outputs/` and `**/prompts/`: 173 `run_NN.md`-shaped
  near-duplicate generations, **20% of the corpus**. They were not inert filler.
  Agreement with grep on ten keyword-bearing queries was 8/10, and *both* misses
  were identifier lookups (`ascii_fold`, `GRID_VERSION`) answered with a sample
  of LLM output instead of the file that defines the thing; vague queries would
  return five near-identical `run_0N.md` chunks in a row. Excluding those
  directories: **8/10 → 10/10**, rediscovery cases unchanged at 5/5, index 27%
  smaller. Lexical search never had this failure — nobody greps for a phrase
  that only appears in a sampled generation — so it is easy to carry an
  "index everything" habit across from grep and not notice. Sweep for
  `outputs/`, `prompts/`, `runs/`, `samples/` before building any embedding
  index over an experiments repo. Corollary for evaluation: this was invisible
  to the 5 hand-written rediscovery queries (5/5 both before and after) and only
  showed up on queries whose answer is a *specific* artifact — vague-query
  benchmarks cannot detect corpus pollution. (`repo-index/ask.py::GENERATED`)
- **A stored index that regenerates its transform from a seed inherits every
  upstream default it did not pin — store the transform instead.** `repo-index`
  originally rebuilt its remex rotation from `seed=0` at query time and only
  *fingerprinted* it, justified by "numpy's LAPACK QR drifts across BLAS
  builds". That justification was already stale: remex#40 had replaced
  `np.linalg.qr` with an explicit Householder QR precisely to be bit-reproducible
  across BLAS builds. The real exposure was three other things having to stay
  still — remex's `rotation=` **default** (which remex documents as deliberately
  changeable, and the call site did not pass one), numpy's `default_rng` stream
  (NEP 19 declines to guarantee it across feature releases), and remex's
  construction of the matrix (which #40 is itself proof can change). Decoding
  under a wrong rotation is ~50% of bits different — total and silent, not
  degraded. Two rules: **pass the rotation explicitly, never inherit the
  library's default** (free), and **persist the matrix next to the codes**
  (576 KB at d=384 f32, against a 182 KB index — a 4x artifact increase that is
  still nothing in a git repo). A fingerprint only converts a silent failure into
  a warning plus a full rebuild; storing prevents it. Generalizes to any
  seed-derived artifact — rotations, projections, permutations, codebooks: if
  you felt the need to build a detector for a regeneration mismatch, that is the
  signal to store the thing instead. (`repo-index/README.md`)
- **An iso-byte retrieval comparison prices storage and silently assumes compute
  is free — for a small encoder that is the whole comparison you are missing.**
  bekko-embedding-v1-a8m lost to jina v5 nano q4 in 11 of 12 iso-byte cells,
  which read as "don't switch" until latency was measured: **11.3 ms vs 146.4 ms
  per query on 1 vCPU (12.9x), 11.2x tokens/s**. The gap is architectural
  (4 layers x 384 hidden x 1152 FFN against 12 x 768 x 3072, ~12x the per-token
  FLOPs) and the measured ratio matching the FLOPs ratio is what rules out a
  quantization artifact. A model advertised by *active* parameter count is making
  a compute claim, so benchmark compute or you have not tested its thesis. Report
  both **texts/s and tokens/s** when tokenizers differ (256k vs 128k vocab gives
  different token counts for the same text), and measure **batch=1 at 1 thread**
  separately from batched throughput — the query path and the index-build path
  are different products. (`bekko-embedding-bench/RESULTS.md`)
- **At a fixed byte budget, quantize wide rather than truncate narrow.**
  Matryoshka truncation and scalar quantization are orthogonal axes, and on a
  179-chunk retrieval task they are *not* equally good ways to spend bytes:
  remex d=384 @ 2-bit costs **96 B at R@10 0.609** against full fp32 d=384's
  **1536 B at 0.598** — 16x smaller and not worse — while remex d=384 @ 1-bit
  matches fp32-truncated-to-128 at **48 B vs 512 B**. Truncation lost at every
  budget compared. Keep the coordinates, drop the bits.
  (`bekko-embedding-bench/RESULTS.md`)
- **"Quantize wide rather than truncate narrow" does not hold on an encoder
  trained at the truncation dims — measure the dim×bits grid per model.** On
  NeoMME-260M's dense head (Matryoshka-trained at 128/256/512/1024), fp32
  1024→256 costs 0.015 nDCG@10 on SciFact while 4→2→1 bits at 1024-d costs
  0.020 then 0.025 more. remex 4-bit at a truncated dim wins every byte budget
  from 64 B to 512 B: at 128 B, 4-bit d=256 beats 1-bit d=1024 by +0.024
  [+0.001, +0.048] and beats ST binary by +0.025 [+0.005, +0.045]; at 512 B,
  4-bit d=1024 matches fp32 (−0.002 [−0.012, +0.008]) and beats fp32 d=128 by
  +0.036. The entry above compared bits against fp32 truncation on encoders
  where truncation was expensive; the bits-below-4-are-expensive half holds on
  both, the truncation half is the encoder's. (`neomme-remex-quant/RESULTS.md`)
- **On a late-interaction (ColBERT-style) head, quantizing tokens beats pooling
  tokens per byte saved.** NeoMME 128-d tokens, SciFact: `HierarchicalTokenPooling`
  factor 2 (2x smaller) costs −0.019 [−0.029, −0.009] nDCG@10 and factor 4
  −0.026; remex 2-bit (16x smaller) costs −0.013 [−0.025, −0.002] and remex
  1-bit (32x) −0.013 [−0.028, +0.002]. Pooling's remaining case is compute:
  MaxSim FLOPs scale with token count, and a decode-then-dot codec does not
  change them. (`neomme-remex-quant/RESULTS.md`) **Qualified by `token-pooling-remex`:** this
  holds because NeoMME's 1-bit codec was nearly free; see the entry on the
  2-bit-to-1-bit drop below.
- **A dense→late-interaction rerank pipeline is capped by the dense head's
  R@100, and quantizing the rerank stage is free.** NeoMME on SciFact: full
  late scan 0.7198; dense fp32 top-100 → late fp32 rerank 0.6854 (dense R@100
  0.864 vs late 0.943). Swapping the reranker's tokens to remex 1-bit costs
  −0.005 [−0.018, +0.007] on top. A full scan over 1-bit tokens (5.1 KB/doc)
  beats the all-fp32 pipeline (168 KB/doc). Widen the candidate set before
  spending bytes on reranker precision. (`neomme-remex-quant/RESULTS.md`)
- **remex 1-bit and remax k=1 with a float query are the same code up to the
  rotation draw; their gap is the single-seed noise floor.** On unit-norm input
  remex at 1 bit decodes to ±c in rotated space and remax asym scores the float
  query against ±1 — identical rankings under an identical rotation. With
  independent RHT seeds they landed 0.006 apart on NeoMME's dense head (remax
  ahead) and 0.012 apart on its token head (remex ahead), CIs spanning zero.
  Treat a single-seed 1-bit comparison inside ±0.02 nDCG@10 on 300 SciFact
  queries as unresolved. (`neomme-remex-quant/RESULTS.md`)
- **Measure the centering predictor before quantizing a token head; a shared
  mean can make plain low-bit codes collapse.** mxbai-edge-colbert-v0-32m's 64-d
  tokens have corpus-mean norm 0.94 and random-pair cosine 0.88 (0.01 after
  centering). Plain remex 1-bit costs −0.18 / −0.16 nDCG@10 (SciFact / NFCorpus)
  where NeoMME's 128-d tokens cost −0.013; remex `mean=corpus_mean(T)` recovers
  +0.12 / +0.14 at 1 bit and brings 2-bit to −0.014 / −0.003. The ±0.02 1-bit
  seed floor above does NOT transfer: uncentered 1-bit swung 0.108 between two
  haar seeds on mxbai (centered: 0.008). `‖mean‖ / mean‖x‖` is one line of numpy
  and decides it. (`mxbai-edge-remex-quant/RESULTS.md` findings 1–2)
- **Centered remex (one stored mean) ties ColBERTv2/PLAID residual compression
  (K = 8–16k centroids) at 2 and 4 bits, with 2 B/token and the centroid table
  fewer.** 2-bit: −0.001 [−0.013, +0.011] SciFact, +0.004 [−0.004, +0.011]
  NFCorpus. At 1 bit PLAID leads on SciFact (+0.029 [+0.009, +0.049]) and ties
  on NFCorpus. RSLM's residual-vs-centroid result (memory e0fc3c57) predicts the
  1-bit gap: K=1 is the degenerate case. (`mxbai-edge-remex-quant/RESULTS.md` finding 3)
- **Before compressing any model's stored vectors, find what the model reads from them;
  FastPLAID assumes unit-norm input and does not check.** MICE-P stores
  `doc_compress(normalize(center(h)))`, 128-d vectors of norm 0.43-0.47, and reads them only
  through `LayerNorm(W_up x)` (no bias), so their scale carries nothing. FastPLAID's centroids
  are unit-norm, its residual is `x - c` on the raw input, and its decode re-normalises, so
  every residual spends its 2 bits on a ~0.54 offset along the centroid. L2-normalising
  before indexing cut MICE-P's 2-bit nDCG@10 loss from -0.031 to -0.018 (401 queries).
  Coding the residual from the same centroid with remex (unit direction + fp16 length,
  38 B/token) instead of per-dimension quantile buckets removed it: -0.001 [-0.006, +0.005],
  and ranking Spearman vs fp32 >= 0.989 against PLAID 4-bit's 0.962-0.977. FastPLAID's
  default k-means runs 4 iterations; match it when re-implementing. (`mice-p-remex/RESULTS.md` findings 1-2)
- **When a test set is too small to resolve a codec delta, measure ranking agreement with the
  uncompressed scorer instead.** Per-query Spearman over the reranked candidates and top-10
  overlap need no judgements; on SciFact's 41 queries every nDCG@10 CI was +/-0.03 while
  Spearman ordered the arms (0.915 / 0.975 / 0.991) the same way the 169-query NFCorpus nDCG
  did. (`mice-p-remex/ERRORS.md` #4)
- **pplx-embed-v2-late's 128-d tokens are a narrow cone too; center before any
  code below 4 bits, and centered remex ties PLAID at every width.** ‖mean‖/mean‖x‖
  0.945, random-pair cosine 0.892 (SciFact, 0.6B). Plain remex 1-bit −0.206 / −0.145
  (two seeds); centered 2-bit +0.006 / +0.000, centered 1-bit −0.015 / −0.019 against
  fp32 0.7802. Against PLAID K=16,384 at matched residual bits: +0.003 / +0.008 /
  +0.006 at 4/2/1, all CIs spanning zero. The mxbai-edge 1-bit PLAID lead (+0.029)
  did not recur. (`pplx-embed-v2-quant/RESULTS.md` findings 1–3)
- **remax on a centered corpus must center the query too.** A sign code carries no
  residual length, so an uncentered float query scores μ·ŝ noise: nDCG@10 0.06.
  Centered query: k=2 −0.004, k=4 −0.000; k=1 swings 0.03–0.05 between seeds where
  centered remex 1-bit swings 0.004. (`pplx-embed-v2-quant/ERRORS.md` #1, finding 4)
- **remex centered mode + `decode(precision=p)` is broken in remex 1.1.0; the fix is
  free.** The stored length m solves ‖μ + m·û‖ = ‖x‖ for the full-precision û only.
  Read at 1 bit from an 8-bit centered code: 0.527 vs 0.765 direct. Recover ‖x‖ from the
  full decode and re-solve m for û_p: nested matches direct at 1/2/4 bits. Fixed in
  remex `8e9134f` (unreleased); on 1.1.0 and earlier, encode centered codes at the width you serve. Uncentered nesting is a
  separate, smaller cost (2-bit read off 8-bit −0.029 vs direct).
  (`pplx-embed-v2-quant/renest.py`, finding 6)
- **A single-vector model with Matryoshka can still lose to quantizing at full width;
  measure where its free truncation ends.** EmbeddingGemma 2 (768-d, text-only, SciFact /
  NFCorpus): fp32 768→512 costs +0.000 / −0.001, so d=512 and d=768 tie at matched bytes;
  768→256 costs −0.013 / −0.020 and →128 −0.056 / −0.065, and remex centered 4-bit d=768
  (384 B) beats fp32 d=128 (512 B) by +0.057 / +0.066. Corpus-mean norm 0.85 / 0.87:
  centering adds +0.019 / +0.017 at 1 bit, nothing at 2+. At 1 bit, ST binary with a
  float query (sign of raw coordinates, no rotation, no mean) ties centered remex
  (−0.011 [−0.028, +0.007] / −0.001); plain remex 1-bit and uncentered remax k=1 trail.
  (`embeddinggemma2-remex-quant/RESULTS.md` findings 1–4)
- **remex `rotation="rht"` is seed-invariant at every power-of-two d (remex 0.8.0).**
  With block size = d, `rht_plan` uses one round, and on the encode path the
  seed's permutation and signs land after the WHT, so rotated vectors are a signed
  permutation of a fixed WHT and the symmetric codebook decodes identically for
  every seed. A seed sweep at d = 64/128/256/1024 with rht measures one rotation;
  use haar for seed floors until remex fixes it. remax floors rounds at 2 and is
  unaffected. (`mxbai-edge-remex-quant/ERRORS.md` #1)
- **Token pooling is free on page images and not on text — the same
  `HierarchicalTokenPooling` at factor 2 costs −0.019 nDCG@10 on 320-token
  SciFact abstracts and −0.004 on 2,900-patch DocVQA pages.** Scanned pages
  carry many near-duplicate patch vectors (margins, background) that Ward
  clustering merges without loss; prose tokens do not. Consequence for a
  page-image index: pool first, then quantize — pool2 + remex 1-bit is 64x
  under fp32 at −0.004. For a text token index, quantize and skip pooling.
  Measure pooling per modality; do not carry a pooling verdict across.
  Confirmed on a second image corpus (ShiftProject: pool2 +0.007, pool2 +
  1-bit +0.003). (`neomme-remex-quant/RESULTS.md`, findings 2, 9 and 12)
- **Whether to pool a text token index depends on what 1 bit costs, so measure
  the 2-bit-to-1-bit drop on the unpooled tokens before choosing.** On the
  Hugging Face pooling-aware ModernBERT ColBERT and its baseline (128-d,
  centered remex), unpooled 1-bit costs −0.055 / −0.029 nDCG@10 (SciFact /
  NFCorpus), and at the same ~5 KB/doc pool factor 4 at 4 bits beats it by
  +0.044 / +0.022 (aware) and +0.034 / +0.012 (baseline), every CI clear of
  zero; pool factor 2 at 2 bits ties pool factor 4 at 4 bits. At ~10 KB/doc
  (2-bit vs pool2 at 4-bit) it is a wash, because ≥2 bits is already nearly
  free. The older "quantize and skip pooling" verdicts came from NeoMME, where
  1-bit cost only −0.013, and from mxbai-edge, where the pooled arm was coded
  *uncentered*. Pooling-aware training itself moved pooling's loss by about
  +0.01 on SciFact and ~0 on NFCorpus (1 of 12 CIs clear of zero): a
  300-query corpus cannot resolve the post's NanoBEIR gain.
  (`token-pooling-remex/RESULTS.md`)
- **The pool-then-more-bits rule holds on a strong ColBERT never trained for pooling, by about 0.01, and letting
  the codec set how much to pool does not beat uniform pooling.** LateOn (ModernBERT, 128-d), scored through remex's
  own `RemexIndex` search, four seeds: half the tokens at 2 bits beats unpooled 1-bit codes by +0.012 / +0.008
  nDCG@10 (SciFact / NFCorpus, intervals clear of zero) at 16% fewer bytes; a quarter at 4 bits by +0.012 / +0.006
  (intervals from −0.001). A Ward cut at "pooling error ≤ the codec's per-token error" scores +0.0095 / −0.0034
  against uniform pooling at the same size, and its token selection splits the same way in floats (+0.013 / −0.007).
  Default: uniform pooling, ≥2 bits. remex ≥ 2.2.0 takes the pooling module as `RemexIndex(..., token_pooling=...)`.
  (`lateon-pool-remex/RESULTS.md`)
- **Score remex codes through remex's search, not as `q · decode(x)`, or 1-bit results come out about 0.03 low.**
  remex's centered decode and its search estimator are different estimates of the same code; the search divides by
  the expected cosine of a code and ranks better at low bit widths. Unpooled 1-bit LateOn: 0.718 by decode, 0.749
  through `RemexIndex` (SciFact). A bench that decodes once and runs its own MaxSim is convenient, but it is not what
  a remex user gets. Results from experiments that did it (`token-pooling-remex`, `mxbai-edge-remex-quant`,
  `lateon-pool-remex` rounds 1–2) overstate what 1 bit costs. (`lateon-pool-remex/ERRORS.md` #2)
- **Centered remex codes carry a per-vector scalar; count it.** remex 2.1's centered `CompressedVectors` hold
  `norms` = ‖x−μ‖ and `mean_dots` = μ·(x−μ) per row in float32. For unit-norm x both follow from one number
  (‖x−μ‖² = 1 − 2μ·x + ‖μ‖²): store μ·(x−μ) as fp16 (2 B), not μ·x, whose fp16 spacing near ‖μ‖² ≈ 0.95 is
  20× coarser on an anisotropic head. Rebuilt fields give identical retrieval. At 1 bit, 128-d it adds 12.5% to
  the 16 code bytes; `token-pooling-remex` counted codes only. Decoding with the corpus-average scalar instead
  moved 1-bit nDCG by +0.025 on SciFact and −0.005 on NFCorpus, so the bytes are neither free nor reliably
  needed. (`lateon-pool-remex/RESULTS.md` finding 5)
- **A resumed bench must rebuild its fidelity reference from the reference
  arm, not from the first arm it happens to compute.** `bench.py` set
  `ref_late` to the tops of whichever late arm ran first; on a resume that was
  remex 1-bit, so seven arms' top-10 overlaps were measured against the wrong
  ruler (nDCG unaffected). Tell-tale: the reference arm itself shows `fid None`
  and the others show implausibly low overlap. If the reference is cheap,
  recompute it silently on resume; if not, persist its tops next to the
  per-query scores. (`neomme-remex-quant/ERRORS.md` #4)
- **Per-arm caches that are invisible at 1.6M tokens are an OOM at 3M.** Arm
  objects kept in a list keep their decoded float32 matrix and codec caches
  alive; on ShiftProject each remex arm held 1.9 GB and the bench died with
  exit 137 at the third. Release explicitly after each arm (`_release()`), and
  read exit 137 in a background task's output as OOM, not as a harness kill.
  (`neomme-remex-quant/ERRORS.md` #3)
- **The one-bit-beats-two inversion is a property of the encoder, so test it
  per encoder — never inherit it.** 1-bit beat 2-bit on SPECTER2 and inverted
  on Jina; on bekko-embedding-v1, **2-bit beats 1-bit in all 8 (variant x dim)
  cells**, by up to 0.129 R@10 and largest at the narrowest width. A `.kb`
  built on a new encoder must re-measure the bit ladder before inheriting the
  1-bit default. (`bekko-embedding-bench/RESULTS.md`)
- **int8-ing only the static token-embedding table is ~free, and that is a
  vocab-size fact, not a quantization insight.** bekko's vocab is 256,000 x 384
  = a 98 M-param table that is essentially the entire 404 MiB fp32 export;
  int8ing it alone gives 404.3 -> 124.1 MiB at per-doc cosine **0.99989** to
  its own fp32, holding on both a prose and a code distribution. Mirror image
  of the `MatMulNBits` gotcha above: there the table stayed fp32 and *inflated*
  naive int4. Check where a model's parameters actually live before choosing a
  quantization recipe. (`bekko-embedding-bench/RESULTS.md`)
- **A static token table does not become a query-side substitute for the
  transformer that built an index.** Model2Vec distillation with `pca_dims=None`
  stays in the teacher's basis in name only: every distilled bekko-a8m vector
  shares a 0.957 common component, cosine to the teacher is 0.26, and r@5
  against the teacher's index is 0.017. Ridge-fitting the table to the teacher's
  own sentence vectors (bag-of-tokens X, teacher Y, no intercept) is the better
  route and still recovers only about half the teacher's recall against the
  teacher's index (bekko 0.36 vs 0.60 r@5; SPECTER2 0.29 vs 0.65 r@10 on the
  remax 1-bit index). (`potion-code-quant/RESULTS.md`)
- **Check cosine after centering when the encoder has a shared mean.** SPECTER2
  vectors have raw pairwise cosine 0.85 among themselves; a fitted student at
  raw cosine 0.96 to the teacher is 0.71 centered, and the retrieval numbers
  track the centered figure. A raw cosine near 1 on such a model measures the
  mean, not the fit. (`potion-code-quant/check_centered.py`)
- **Mismatched random rotation matrices collapse recall to chance**, not
  graceful degradation. Two *different* valid orthogonal projections on doc vs
  query side flip ~50% of sign bits: recall 0.78 → 0.005. Only int8-rounding of
  the *same* matrix is safe (0.24% bit-flip). Any cross-language/cross-process
  LSH scheme must generate the matrix bit-identically. (`kb-k-sweep/RESULTS.md`
  Part 7)
- **Per-tensor dynamic int8 is domain-fragile.** Fine on tech text (0.83
  cosine-preserving R@5), collapsed on medical abstracts (0.445 per-doc cosine
  to fp32). Blockwise int4 stayed at 0.975 across both *while being smaller*. A
  single-domain smoke test hides this. (`jina-int8-remax_kb/RESULTS.md`)
- **`MatMulNBits` only touches MatMul nodes**, so a large vocab embedding table
  stays fp32 and naive int4 (465MB) ends up *larger* than whole-graph int8
  (212MB). Apply `MatMulNBitsQuantizer` first, then `quantize_dynamic` to mop up.
- **One-shot `encode(all_docs)` OOMs at ~26GB** on the attention-mask `Expand`
  broadcast for a few-thousand-doc corpus. Mini-batch the forward pass.
- **`trust_remote_code` models break on transformers bumps.** LFM2.5-Embedding's
  pinned remote code predates the `seq_idx` kwarg. Monkeypatch the *bound*
  method after model load to swallow unexpected kwargs — editing cached
  remote-code files is not viable. (`lfm25-embedder-remax_kb/lfm25_embedder.py`)
- **Small models follow example central-tendency over stated rules.** Audit
  whether your examples demonstrate the constraint, not just whether you wrote
  the rule. (`haiku-assessment/GUIDE.md`)
- **"Be specific" without "specific about only what's stated" causes confident
  fabrication** — 19/20 in one probe. (`haiku-assessment/GUIDE.md`)
- **Lloyd/LBG from a random init converges to grids WORSE than the scalar
  quantizer at high rate.** Seed it from the product of optimal scalar
  quantizers instead. Trained on N(0,I₂) at 6 bits, random-init Lloyd gave
  held-out MSE/dim 0.000828 against scalar Lloyd-Max's 0.000644 — 29% worse,
  and 87% worse at 8 bits. More samples do not fix it (48 → 1,953 per
  codepoint only moved 0.000854 → 0.000769) and neither does a lattice init: a
  tuned A2 hexagonal ball scored 0.000916, because a *uniform-density* lattice
  is the wrong construction for a Gaussian at fixed rate — optimal point
  density goes as f^(m/(m+2)), which scalar Lloyd-Max already has and a
  lattice ball does not. The fix is one line: `product_init(bits, m)` has
  exactly (2^bits)^m points, so it is a legal starting codebook, and Lloyd
  from there is monotone. Keep the unrefined product grid as a *candidate*
  too, not just as an init — see the next entry.
  (`remex-vs-higgs-ablation/grids.py`)
- **"Lloyd is monotone, so refinement can't be worse" is false as usually
  coded.** Lloyd is monotone in *training* distortion; if you select or report
  on *held-out* distortion, refinement really can land worse than its own
  starting point — the train/held-out gap reaches ~14% at 61 samples per
  codepoint. If you want the bound "never worse than X", X must be in the
  candidate set and scored on the same held-out stream as everything else.
  Select and report on *different* seeds while you are at it.
  (`remex-vs-higgs-ablation/grids.py::train_gaussian_grid`)
- **The Lloyd-Max distortion identity MSE = 1 − Σpᵢyᵢ² is only valid AT the
  fixed point.** Recomputing the cell probabilities from freshly updated levels
  evaluates it slightly off the fixed point. Harmless where Lloyd has
  converged; at 8 bits it has not (20k iterations still leave
  max|level − centroid| ≈ 5e-6) and the identity returned 4.791e-5 against a
  true 4.127e-5 — **16% high**. Integrate the distortion directly. Note the
  failure direction: an inflated scalar baseline makes a "the fancy method
  beats scalar" gate *more permissive*, and Max (1960)'s published table stops
  at 5 bits so a table-comparison check cannot catch it.
  (`remex-vs-higgs-ablation/grids.py::lloyd_max_1d`)
- **Score cosine as cosine: divide by ‖x̂‖.** Ranking quantized documents by
  the bare inner product `q·x̂` silently rewards codecs whose reconstruction
  norm happens to be constant and penalises those with norm spread — which is
  a property of the *codebook shape*, not of retrieval quality. A 1-bit scalar
  quantizer emits ±c on every coordinate, so ‖x̂‖ = c√d is constant **by
  construction** and it pays nothing; an m-dimensional VQ grid's ‖x̂‖ varies
  (CV ≈ 1%). Measured on 750 arXiv abstracts at 1 bit, the VQ arm scored
  recall@10 0.663 against the scalar arm's 0.686 *despite* better MSE (+0.50 dB)
  and better mean reconstruction cosine (0.823 vs 0.799); renormalising the
  reconstruction flipped it to 0.689 and the ordering agreed with the
  distortion numbers again. Left alone this reads as a genuine
  "scalar wins at low rate" reversal. `jina-remex-vs-remax/score_fidelity.py`
  and the first version of `remex-vs-higgs-ablation` both had it, so check any
  harness in this repo that scores `Q @ Xhat.T`. Keep reconstruction MSE on the
  *raw* reconstruction so it stays a property of the codec.
  (`remex-vs-higgs-ablation/run_ablation.py::Reference.score`)
- **Better MSE does not imply better recall, and mean reconstruction cosine
  does not settle it either.** Both were *better* for the arm that lost above.
  When a distortion metric and a ranking metric disagree, look for a
  per-document quantity that shifts scores without shifting fidelity — here the
  spread of ‖x̂‖ across documents. Diagnose it by renormalising and re-scoring:
  if the disagreement vanishes, it was scale, not geometry.
- **…and when renormalising does *not* make it vanish, stop looking for a
  summary statistic.** On `fmnist784` (ANN-benchmarks fashion-mnist-784, raw
  pixels, d=784) at 1 bit, the vector-grid arm wins reconstruction MSE on all
  four corpora in both metrics (≈0.32 vs ≈0.36 relative) **and** wins on the
  variance of the projected score error q·(x̂−x) (0.0359 vs 0.0366) — the
  quantity ranking actually sees — and still loses recall@10 by 0.021 under
  cosine and 0.047 under inner product, one-signed across 5 seeds. Three
  mechanisms were measured and refuted: non-Gaussian rotated marginals (excess
  kurtosis −0.040, KS 0.016 — the rotation Gaussianises even data that is 50%
  exact zeros), norm-noise × corpus norm spread (non-monotone: the largest
  spread of four corpora, CV 31%, gives the largest scalar win), and
  block-correlated VQ residuals (refuted by the score-error variance above).
  The regime is the likely culprit and is worth checking first next time:
  fmnist784's rank-10-to-11 similarity gap is 0.00093 at a mean similarity of
  0.923, so 1-bit score error (std ≈0.037) is **~40× the gap** and both arms
  rank almost entirely inside their own noise. Practical rule: **at rates where
  quantization noise dwarfs the neighbour gap, no distortion summary — MSE,
  cosine, or projected score variance — predicts recall.** Measure recall.
  (`remex-vs-higgs-ablation/RESULTS.md`, "The fmnist784 result")
- **Corpora built from encoders trained under cosine cannot test anything
  about vector norms.** BGE-family raw norms vary by CV 1.4–2.7%, so
  inner-product retrieval on them is nearly the same problem as cosine, and any
  "exact norm vs per-block scale" comparison reads null for a reason that has
  nothing to do with the methods. If an axis touches norms, put a corpus with
  real spread in the design *before* running: GloVe-100 is CV 20%, raw
  fashion-mnist pixels CV 31%, both one `curl` from ann-benchmarks.com and
  needing no encoder. Measured across four corpora spanning CV 1.4%–31%, the
  axis-B effect is flat everywhere (+0.0003 to +0.0017), so the null is real —
  but it took the wide-spread corpora to know that rather than assume it.
  (`remex-vs-higgs-ablation/build_corpora.py::build_fmnist`)
- **Rotated *unit* vectors have Beta-distributed coordinates, not Gaussian**
  (density ∝ (1−x²)^((d−3)/2)); TurboQuant fits its Lloyd-Max to that Beta.
  Using a Gaussian at σ=1/√d instead costs ≤0.007% excess MSE at 2 bits and
  ≤0.43% at 6 bits for d=100, and ~0% for d ≥ 768 — measured, so you can skip
  the Beta with a citation rather than a hope.
  (`remex-vs-higgs-ablation/beta_check.py`)

---

- **Rewriting the corpus beat every retrieval technique tried against it, and it
  is the cheapest thing on the list.** Documentation is written in the vocabulary
  of the thing documented; requests arrive in the vocabulary of the goal. A
  `gemini-3.5-flash-lite` pass over 6,397 shell-documentation pages — adding a
  normalized summary, a category, 4-8 goal-level phrasings a user would type
  without knowing the tool's name, and a short disambiguation, with the original
  examples kept verbatim — took gold-in-sources from 0.311 to **0.427** on BM25
  alone (24 wins / 5, p = 0.0005) and end-to-end routing from 0.128 to **0.226**
  (p = 0.0052), against 0.201 for a trained query adapter and 0.165 for adding a
  dense arm. **2 hours 5 minutes at concurrency 2, one refusal in 6,397 pages**,
  and it composes with the adapter for 0.555 / 0.250. Reach for the corpus before
  the retriever: Pleias' Redline reports the same ordering for a 321M offline
  legal assistant — "most of the project's effort went not into the model but
  into converting the Guidebook into a corpus a small model can use reliably".
  (`nl2sh-dense/enrich.py`, pleias.ai/blog/local-ai-for-knowledge)

- **When one model writes your corpus and a sibling wrote your eval, the lift is
  unreadable without a human-authored control — and the control needs building
  before the number arrives, not after.** `gemini-3.7-flash` authored the eval's
  natural language and `gemini-3.5-flash-lite` the corpus's query vocabulary, so
  a recall gain could be a better corpus or one model family agreeing with
  itself. A 300-row control whose English came from human annotators settled it:
  the fused gain there (+0.098, 42 wins / 13, p = 0.0001) matched the Gemini
  eval's (+0.116). Two traps in building it, both hit: NL2Bash uncapped is 50%
  `find`, so cap per utility or the control measures the prior; and excluding the
  rows a query adapter trained on leaves **97.7%** `find`, so a control cannot
  serve both an adapter arm and a corpus arm — the adapter arms keep their own
  coverage caveat instead. (`nl2sh-dense/make_control_eval.py`)

- **Split a corpus-rewriting gain by whether the rewrite was reachable from the
  original text; a uniform lift is the signature of an artefact.** Query the
  *plain* corpus with each generated intent line and record whether its own page
  comes back — circular against the enriched corpus, clean against the plain one.
  Utilities whose intents merely echoed their page gained **+0.086**; those whose
  intents added vocabulary the page did not contain gained **+0.224**, starting
  0.126 behind and finishing level. The gain landing exactly on the pages that
  were unreachable is the mechanism showing itself; a phrasing-alignment artefact
  would have lifted both groups by a constant.
  (`nl2sh-dense/check_cards.py`)

- **Key a vector cache on the corpus, not just on the model and the settings.**
  A cache named `chunks_{model}_{granularity}.npy` served an enriched 6,397-row
  corpus and a plain 6,397-row corpus from the same file, and the row-count guard
  passed because the counts match by construction. Caught before it produced a
  number; it would have been silent and permanent if it had not been. This is the
  cached-matrix entry above, one level down: shape, dtype and length checks all
  pass, and the incomparability never surfaces. (`nl2sh-dense/dense_index.py`)

- **Fit a linear adapter on frozen query embeddings before pricing a fine-tune —
  and split the eval by training coverage before believing either.** With the
  gold document at recall@3 = 0.396 and recall@50 = 0.726, the candidate set
  already held the answer and the ordering was wrong, which is the condition a
  trained scorer fixes. One identity-initialized `d x d` matrix on the **query
  side only** — 4,588 NL2Bash pairs capped per utility, in-batch plus 4 mined
  hard negatives, **40 seconds on 4 CPU cores, 4.2 MB** — took gold-in-sources
  from 0.384 to **0.463** (21 wins / 8 losses, p = 0.024) on an independent
  corpus, and end-to-end routing from 0.128 to 0.201 (p = 0.058). Document
  vectors are untouched by construction, so no cached index is invalidated and
  the adapter can be switched off at query time. **But the entire gain sits on
  the 207 utilities the training data covered**: +0.184 on eval rows whose gold
  utility appeared in training (n=87), **−0.039** on rows whose did not (n=77).
  A rank-64 adapter, 16x fewer parameters, reproduces the same split
  (+0.161 / −0.052), so this is not overfitting that capacity control fixes — it
  is training-data coverage, and a full fine-tune on the same pairs would hit the
  same wall with more capacity to memorize. Two rules: run the linear adapter
  first because it costs a minute and answers whether the representation or the
  objective was the problem, and **always report the seen/unseen split**, because
  the aggregate number hides a regression on exactly the long tail retrieval
  exists to serve. (`nl2sh-dense/adapter.py`)

- **Retrieval granularity is a free knob once the consumer's context window
  allows it, and larger units won on both arms.** The shell-documentation corpus
  was chunked to one tldr example per document for Pleias' 4k window. Grouping
  its 31,169 chunks into the **6,397 source pages** they came from lifted BM25
  alone from 0.262 to 0.323 gold-in-sources at no cost in disk, encoder or query
  time, and lifted every hybrid arm by a similar margin (best chunk-level 0.354,
  best page-level 0.390). A whole page carries the vocabulary any one example
  omits, and a mean-pooled vector over a page summarises what a utility is for
  better than a vector over one example line. But **feeding** the whole page to
  the generator did nothing (0.159 vs 0.165 routing, and 0.610 vs 0.640 under
  oracle sources): the index wants pages, the prompt does not. Re-check
  granularity whenever the model downstream changes its context budget.
  (`nl2sh-dense/dense_index.py:page_chunks`)

- **BM25 and a mean-pooled encoder want different document lengths, so fuse
  after aggregating to entities rather than forcing one granularity.** Moving a
  shell-documentation corpus from 31,169 example-level chunks to the 6,397 pages
  they came from moved BM25 **+0.061** gold-in-sources and the three dense arms
  +0.012, **−0.054** and +0.006. The mechanism is not subtle — a longer document
  gives BM25 more terms to match and its length normalization absorbs the cost,
  while a mean-pooled vector averages the one passage that matched into the ten
  that did not. A mixed arm is expressible because fusion happens *after* each
  arm aggregates to the entity being ranked: a page and a chunk are not the same
  object and cannot be fused as documents, but "the score this arm gives utility
  `u`" is. Measured, page-BM25 with chunk-dense was the best cell for the model
  whose dense arm lost from pages (0.366 vs 0.341) and an exact tie for the one
  that was indifferent (0.378) — directionally right, p = 0.45 at n=164, and free
  to adopt because both caches already exist.
  (`nl2sh-dense/coarse_to_fine.py`)

- **A small RAG generator takes a fixed benefit from having an exemplar and no
  graded benefit from a better one — test with a names-only control before
  building a reranker for it.** Gemma 3 270M routing, with the gold utility
  guaranteed present so only the attached text varies: **name only 0.451**, its
  first tldr example **0.640**, the example a query-relevance pass selects
  **0.640** (identical), its whole page 0.610. So the documentation is read — it
  is worth +0.189, most of what fine-tuning bought — and query-relevant selection
  of *which* example moves 4 queries and loses 3 (p = 1.0). One example anchors
  the output format and the utility's argument shape; a better-matched one adds
  nothing the model can use, and more text is slightly worse. The practical
  consequence is that a retrieval tier feeding a model this size should spend its
  effort on producing the right k *entities*, each with any one exemplar, and not
  on selecting passages within them. The names-only arm is the load-bearing
  control: without it "the right example does not matter" reads as "the text does
  not matter", which is false by 0.189. (`nl2sh-dense/fullsystem_dense.py
  --source-form`)

- **A 23.5 MB int8 encoder matched a 164.5 MB one on a documentation corpus, so
  artifact size decides an on-device embedder, not retrieval quality.**
  all-MiniLM-L6-v2 int8 (23.5 MB) and mdbr-leaf-mt int8 (25.6 MB) scored 0.341
  and 0.311 gold-in-sources against bekko-embedding-v1-a8m's 0.354 at 164.5 MB —
  one to two queries apart on 164, and indistinguishable once fused with BM25
  (0.390 for both leaf and bekko at page level). This is the on-device corollary
  to `bekko-embedding-bench` and `mdbr-leaf-mt-bench`, which ranked the same
  models by retrieval on blog and code corpora: on a corpus this size the
  ranking does not reproduce and the footprint is the whole decision. Measure
  the small model before budgeting for the big one. (`nl2sh-dense/encoders.py`)

- **RRF cannot feed an abstention gate — it throws away the magnitudes a
  confidence signal is made of.** Fusing BM25 and a dense arm with reciprocal-rank
  fusion ranks well (0.390 gold-in-sources, best measured) and its top1-minus-top2
  margin has an AUC of **0.47-0.53** against "is the gold answer in the sources"
  — a coin flip — because every leading item's score is a sum of `1/(60+rank)`
  and those are nearly equal by construction. The same fusion as a min-max
  weighted sum reaches AUC 0.59-0.64 on the same queries. Corollary in the other
  direction: min-max normalizing a fused score puts top1 at 1.0, so its margin,
  its `top2/top1` ratio and its relative margin become one scale-free signal for
  free. Pick the fusion by what runs on top of it, not by ranking alone.
  (`nl2sh-dense/calibrate_rel.py`)

- **A threshold written in raw score units does not survive a change of corpus;
  set it as a quantile or normalize the score first.** An abstention gate at
  `BM25 margin >= 5`, fitted where scores ran 11-43, fires on 12% of security
  queries and **0%** of everyday ones where scores run 0.2-2.8. The obvious
  diagnosis — use a ratio, not a difference — is only half right: setting the
  *same absolute margin* by quantile instead of by constant gives 0.50 / 0.46 /
  0.47 coverage across three distributions, as even as `top2/top1` manages, and
  the two signals' AUCs match to three decimals. What the ratio actually buys is
  needing no calibration sample at deployment. Note also that `top2/top1` and
  `(top1-top2)/top1` are the same signal reparameterized, so testing both is
  testing one. (`nl2sh-dense/calibrate_rel.py`)

- **A degeneracy detector built on whitespace tokens misses loops inside a
  single token, and the naive fix fires on IP addresses.** `apt -f -o
  my_my_my_my…` and `user.html.html.html…` are one whitespace-delimited word,
  so a repeated-adjacent-token rule and a bigram-frequency rule both score them
  clean. The intra-token rule that catches them is
  `([A-Za-z][\w.\-]{1,9}?)\1{2,}` — **anchored on a letter**, because
  `(.{2,10}?)\1{2,}` fires on `100.100.100.4` and `8.8.8.8`, where the
  repetition is an address. Adding it moved the arm it was discovered on from
  0.024 to 0.049 and narrowed the gap being claimed from 7.6x to 3.7x, which is
  the direction an honest metric revision usually runs.
  (`nl2sh-instantiate/score.py`)
- **Report the constant-class prior for *external* benchmarks too, not only for
  evals you built.** NL2SH-ALFA's test split is 109 `find` rows out of 300 — an
  always-`find` baseline scores **0.393** on the 270-row leak-free slice, so a
  0.911 headline is mostly skew. NL2Bash leans the same way (0.603). The
  non-`find` slice is the column that carries information, and it moves far
  less: 0.854 vs 0.866 between the two arms.
  (`nl2sh-instantiate/alfa_prep.py`, `RESULTS.md`)
- **A leading-token routing metric can overstate functional correctness by ~8x
  — measure execution once before building on the proxy.** Gemma 3 270M
  zero-shot scores routing 0.427 on the cyber eval and **functional accuracy
  0.055** over the same 164 rows (0.250 over the 36 rows execution can decide).
  That lands on the estimate arrived at by reading every stage-1 output by hand.
  (`nl2sh-instantiate/funceq_ext.py`)

- **An IVF served over HTTP Range wants its cells physically contiguous and its
  cell ids renumbered by centroid proximity.** A hash-partitioned IVF
  (`remex.IVFCoarseIndex`, both `lsh` and `rotated_prefix` modes) scatters the
  `nprobe` visited cells across the file and carries an `int64` permutation of
  8 bytes per vector, which is free for an in-memory scan and expensive for a
  reader that must range-fetch. hypvector does two things instead: it sorts
  rows by cluster id at write time so each cell is one contiguous byte range
  and only per-cluster counts need storing, and it renumbers cluster ids by a
  greedy nearest-neighbour walk in Hamming space so the nearest cells to any
  query land in adjacent id ranges that merge into fewer requests. Both are
  build-time-only and cost nothing per query. (`hyparam-survey/README.md`)

- **In a binary-then-rerank retriever, the candidate budget is the recall
  curve; widening the cluster probe does nothing.** Measured on 50k synthetic
  384-dim vectors against hypvector's own exact scan: scanning all 112 clusters
  instead of the default 28 moved recall@10 from 50% to 49% at
  `rerankFactor: 10`, and from 86% to 82% at 50, at 2.4x the time. Raising
  `rerankFactor` alone walked 50% → 64% → 86% → 93%. Probing wider only admits
  more Hamming ties competing for the same fixed budget. Sizing prior is
  `rerankFactor ≈ max(10, N/3000)`; a constant over-fetch is wrong at any scale
  it was not tuned for. (`hyparam-survey/hypvector_probe.mjs`)

- **Guard a 1-bit index against degenerate sign codes before trusting it.**
  Embeddings whose components are all non-negative produce near-identical sign
  codes, phase-1 ranking becomes near-random, and no amount of rerank repairs
  it. hypvector samples 4096 rows, measures expected pairwise Hamming, and
  refuses the binary path below `dim/16` (healthy mixed-sign embeddings measure
  0.3–0.5 of dimension). Centering before taking signs mitigates this but does
  not detect it. (`hyparam-survey/README.md`)
- **A ReLU 0/1 gate multiplied by a bound M amplifies any error in the flag by
  M, so size M just above the value range rather than "large".**
  `rasp-numeric-select` gates an attention read with
  `relu(val + M*v - M) - relu(-val + M*v - M)`, which is exact when `v` is 0 or
  1 and `|val| <= M`. Under softmax attention `v` arrives as `1 - eps` and the
  output moves by `M * eps`, so the attention sharpness the construction needs
  rises with `log M`: the key scale at which the compiled program matched hard
  argmax went 6.75, 9.00, 11.50, 16.00 as M went 1e2, 1e3, 1e4, 1e6 at n = 32.
  The same trade appears in any compiled-transformer multiplication by an
  indicator. (`rasp-numeric-select/RESULTS.md`)

### The continuation's projection rule decides whether a compressed code shares directions

- **Finding.** Fitting a residual-stream code by continuation (drop one dimension
  at a time from the identity) gives different geometry depending on what the
  SVD is taken over. Projecting onto the code's own top singular subspace made
  every ALTA program cliff at exactly its live dimension count with exactly
  orthogonal survivors; projecting onto the code's image of the visited states
  let the same programs compress 20-45% below live with off-diagonals 0.4-0.5.
  Same objective, same widths, same machine. LAC's learned-code result
  (`llm-as-computer/experiments/superposition/RESULTS-A.md`, "refuses to
  superpose") used the first rule and has not been rerun with the second.
- **Rule.** Any claim of the form "this system compresses only by deletion" from
  a continuation needs both projection rules run before it is cited; report which
  parts of the answer depend on the rule. (`alta-superposition/RESULTS.md`)

### Long compute runs: subagents write the driver, the parent runs it

- A multi-hour sweep placed inside an Opus subagent's turn stalled: its compute
  was bound to per-call tool timeouts and it went silent with no journal on disk.
  What worked: the subagent delivers a per-unit-checkpointed, resumable trainer
  plus a smoke test; the parent launches `nohup ./run_all.sh` once and arms an
  hourly `send_later` that reads the journal, relaunches if the process is gone,
  and finishes the writeup when the journal says done. Sweep completed in
  55 minutes against a 3-4 hour estimate. (`alta-superposition/run_all.sh`)

- **A near-rank-1 cost matrix is the shortest-augmenting-path assignment
  solver's worst case, not its easy one.** `scipy.optimize.linear_sum_assignment`
  on 4 vCPU: at N=2,000, 3,072 ms for `outer(a, b)` against 225 ms for iid
  random and 126 ms for banded — 13.6x. Near-ties lengthen every augmenting-path
  search. The empirical exponent on random matrices from N=50 to N=1,000 is
  2.16, matching LAPJV's O(N^2) average case rather than the O(N^3) worst case
  usually quoted. Both matter only above N ~ 250; at N=50 every structure solves
  in 0.064-0.067 ms. If a design's matrices are near rank-1 (see the rank-1
  energy entry above) and the slate might grow, budget from the rank-1 column.
  (`spd-hungarian-decoder/solver_bench.py`)

- **A dense `sgemm`/`sgemv` encode is not byte-reproducible across machines,
  even with a byte-identical matrix.** Forcing four OpenBLAS kernel families
  (`OPENBLAS_CORETYPE`) on one CPU gave four code hashes for the same remex
  `rht` encode (flip rate 3e-7 to 1e-6), and x86, ARM and Apple Silicon all
  differ. A transform made only of gathers, sign multiplies and pairwise
  add/sub in a fixed order hashes identically on all of them, and a NumPy
  reference with the same operation order matches the C build bit for bit.
  Build with `-ffp-contract=off` so no multiply is fused into an add.
  (`rht-operator-native/RESULTS.md`)
- **A float32 table derived from float64 intermediates inherits their ulp
  noise, even when the float32 results of those intermediates agree.**
  `remex.codebook.lloyd_max_codebook` iterates through `scipy.stats.norm`,
  whose values differ by an ulp across NumPy's SIMD dispatch (x86-64-v4 vs
  v3). Its float32 centroids came out identical on four machines; its
  boundaries, midpoints of the float64 centroids, differed on all four at 4
  and 8 bits (the 4-bit middle boundary is 0.0 on one level and 3.6e-17 on
  another). Midpoints of the float32 centroids agree everywhere. Reproduce a
  suspected dispatch dependence locally with
  `NPY_DISABLE_CPU_FEATURES="X86_V4"`; `numpy.show_runtime()` lists the
  names. (`rht-operator-native/check_simd_codebook.py`)

- **Do not standardize calibrated-probability features before a linear probe.** Jev Noul
  probabilities are 2-decimal and 87.5% of them sit at ≤ 0.02; StandardScaler gives a rare tag
  wandering between 0.01 and 0.03 unit variance and the probe fits that noise. On 24 arXiv labels
  the same 256-d features scored micro-F1 0.347 standardized vs 0.566 raw at 50 labels, 0.620 vs
  0.697 at 500; dense unit-norm embeddings lost only at 50 labels (0.471 vs 0.517). Give raw
  features a C grid that reaches 100 to 1000. Quantizing to 1 to 3 bits recovers part of the loss,
  which is how it surfaced: a coarser code beat the floats. (`jev-tag-encoder/probe_codes.py`)
- **Quantizing skewed probabilities: cut in logit space, not uniformly.** Sign bit plus
  confidence buckets over Jev tag probabilities: 3 logit-spaced bits (cuts .03/.1/.25/.5/…)
  matched the floats on Bernoulli-score retrieval (−0.011 [−0.031, +0.009] nDCG@10) and cost
  0.043 micro-AP; 3 uniform bits cost 0.053 and 0.080. A threshold decision at 0.5 needs only the
  sign bit, and F1 at 0.5 was identical under every code. (`jev-tag-encoder/quant_eval.py`)

- **Model families with one tokenizer and one head width need not share a vector space; measure it
  before mixing sizes.** SauerkrautLM-MoEdernColBERT 1.5M/27M/115M share tokenizer and 128-d head, and
  every mixed query/document pair scores at chance on NanoBEIR (0.002–0.005 vs 0.59–0.64). With a shared
  tokenizer the check is one line: cosine of the same document token row across sizes (≈0 here).
  An orthogonal map recovers 27M→115M only to 0.444. (`moederncolbert-bench/RESULTS.md` findings 1–3)
- **A top-k MoE router makes cross-device parity a near-tie lottery.** MoEdernColBERT-1.5M has a
  top-2/top-3 router gap of 5.6e-8 on one of 41k fixture tokens; the same WGSL engine is at cosine 1.0
  on Metal and SwiftShader and 0.9958 min on an iPhone. Report per-row counts, and check router margins
  before chasing a kernel bug. (`moederncolbert-bench/RESULTS.md` finding 6)
- **sentence-transformers 6.2 `preprocess(task="query")` omits a legacy ColBERT marker that
  `encode_query` inserts.** For PyLate-era checkpoints with `query_prefix: "[Q] "`, build reference
  inputs through `encode_query`/`encode_document`, not `preprocess`; MoEdernColBERT's forward also keys
  full query attention on that marker. (`moederncolbert-bench/RESULTS.md` finding 8)

### A local algorithm can be written straight into a conv TRM's weights (weight-space-edit)

When the target of a small recurrent conv net is a known local rule (BFS wavefronts, cellular automata), writing the
weights by hand beat training outright: exact at every grid size where trained run7 plateaued at 63–89%. The tricks that
make post-norm SwiGLU blocks compute exact boolean logic, all in `weight-space-edit/trm/handtrm.py`:
- Put a large constant (1000×) in channel 0 of every vector: RMSNorm then only rescales, and ratios to channel 0 carry values.
- `silu(G)·u` with a large constant gate G is a linear pass-through (cancel or copy channels exactly).
- Two units `silu(β(k(s−θ)+½)) − silu(β(k(s−θ)−½))` divided by β make a clamped step; pick k so every legal input lands at
  |k(s−θ)| ≥ 1 (the summed x+y+z inputs arrive at ⅓–1 unit, which needed k=12, not 2).
- TRM feeds sums of its states; if the automaton is monotone (bits only turn on), re-quantising the sum gives the newest state.
- A halting head over the cell-mean can test global facts if you keep per-cell bits for them (frontier, start-labelled).
- Halting only on success makes unreachable cases run to the step cap; in a game loop that was the whole slowdown.

### A game policy can be written as a ReLU network by hand; calibrate the per-opponent share against one opponent (poker-hand-weights)

`poker-hand-weights/` (the site's `games/poker/net.js`) wrote a poker policy for eight variants as a 1,677-unit ReLU
network with every weight set by a line of code. The kit:
- An integer threshold is two ReLUs read as their difference, `relu(x − k + 1) − relu(x − k)`. AND of binary signals is
  `relu(Σ − (n − 1))`; OR of non-negative integers is `Σ − relu(Σ − 1)`; a value v in [0, B] gated by a binary flag g is
  `relu(v + B·g − B)`; a curve is a sum of ReLU ramps at fixed knots, with slopes interpolated from a formula.
- A builder that names every unit, lets later units refer to named linear combinations, and refuses a unit that reads its
  own layer made the 1,677 units writable. An exact check against the game's own evaluator (20,000 of 20,000 random
  hands) found both wiring bugs before any match was played.

The traps, each of which cost a revision:
- An AND fed a count is not an AND: `relu(trips + two-pairs + Σ pairs − 2)` fired on plain two pair because Σ pairs was 2.
  Weight the binary inputs so the sum clears only when all hold: `relu(10a + 10b + c − 20)`.
- If the share against n opponents is E^n, E has to be the share against one opponent. Values written against "the field"
  are discounted twice: a top set read as 9% of a four-way Omaha pot.
- Evidence about one opponent enters once. A bet strengthens the bettor's range, so it adds to the exponent (k = n + 0.6a);
  multiplying every opponent's exponent (n(1 + 0.6a)) made the network fold small pairs heads-up at a fifth of the pot.
- In a split pot, each half needs its own curve: raising a blended high-low share to the power n folded nut lows multiway.
- A tie-break bias is a threshold shift of bias/slope: −0.25 at slope 6 moved every value-bet threshold by 0.04.
- A policy with no opponent model, which reads every bet as strength, can lose to a uniformly random bettor (Stud Hi-Lo,
  −9.1 ± 3.8 bb/100) while the Monte Carlo bot with a per-seat table model beats the same player.

- **Fine-tuning a small model on new facts in one phrasing each stores the question strings, not the facts.**
  Monad (56M) trained on 10 Q/A rows per paper answered all 45 training questions verbatim and 8% of reworded
  held-out questions. Adding 40 paraphrases per paper (each fact asked several ways, the paper named differently each
  time) raised held-out to 29% at the same number of rows seen per paper. This is Allen-Zhu & Li's knowledge
  augmentation result ("Physics of Language Models 3.1", arXiv 2309.14316). Spend the budget on phrasings, not
  epochs, and test with a verbatim-recall probe next to the held-out one: it tells "not stored" from "stored but not
  extractable". (`monad-skygest-finetune/RESULTS.md`, findings 1-2)
- **A full fine-tune undoes a training-free weight edit, and re-applying the edit does not restore it.** A8p
  (Monad with a loop direction projected out of 8 attention output matrices) went from 6% to 23% dev loops after 8
  epochs of fine-tuning, though only a tenth of the direction came back in those matrices; projecting it out again
  gave 19% loops and lower MMLU. Measure the edit's target behaviour after any fine-tune. (`monad-skygest-finetune`, finding 4)
- **The Monad chat page's 8-bit graph is reproducible.** onnxruntime-genai 0.18.0 builder in fp32 (`-e webgpu`),
  the logits-index surgery, then onnxruntime `MatMulNBitsQuantizer(bits=8, block_size=32, is_symmetric=True,
  accuracy_level=4)` gives byte-identical tensors to the published `base_q8`; node names differ, so write new tensors
  into the published graph's data layout (`monad-skygest-finetune/assemble.py`) to keep `graph_sha256`. The builder's
  own `-p int8` gives a different graph (fp16 I/O, quantized embeddings).

### Score a compressed index by what the reader sees, not by its recall (answer-search-1bit)

- **Finding.** On a 100,000-post Bluesky index searched by Ettin-17m, going from 2-bit to 1-bit remex codes
  cut recall@40 against fp32 from 0.92 to 0.84, but the page's actual output (the best sentence of each of
  the top 40 posts, re-ranked with fp32 sentence vectors, top 10) changed by only 0.48 of 10 sentences
  [-0.67, -0.32]. A second-stage re-rank forgives most swaps near the first stage's cutoff.
- **Also.** remex's 2-bit code contains its 1-bit code exactly: `search_adc(..., precision=1)` on the 2-bit
  codes matched a native 1-bit index on every query. Ship the top bits and the low bits as separate sections
  and a page can search on the first half and upgrade when the rest arrives.
- **Rule.** Before choosing a bit width from recall, measure the metric after the pipeline's later stages;
  the gap between the two decides how far the first stage can be compressed. (`answer-search-1bit/RESULTS.md`)

### A receding-horizon planner needs a "continue" option and a long-range potential (doom-planner)

- **Re-planning every few steps restarts multi-phase plans.** A plan "turn 90 degrees, then run" chosen
  again after 8 of its 52 tics starts its turn over; two such plans alternated 122 times each and the player
  stood still. Score "the current plan, resumed from where it is" as one more option (with a small bonus),
  and when the chosen plan reaches the goal in every scenario, play it to the end. Without the second rule
  the player stood at Doom's exit switch for 6 s with every rollout predicting the exit.
- **Short rollouts need a potential that sees past the horizon.** With 1.5 s rollouts the score surface was
  flat (every option 0) once the nearby area was seen, and the planner backed into a wall. Walking distance
  to the nearest unseen wall, as a shortest path through the map's sector graph, gave it a gradient;
  straight-line distance pointed through walls and pinned the player beside the nearest one.
- **"Seen" needs a definition the target cannot dodge.** Doom never draws a portal line between two
  sectors of equal height, so it is never marked seen and stays the nearest target forever. Exclude what
  the renderer cannot draw, count lines near where the player has been as seen, and drop a target (and its
  neighbours) that has stayed nearest for 25 decisions with no progress.
- **Rule.** Before blaming the scoring, check that a planner of this kind can finish a plan, and that
  every target it is pulled toward can actually be reached. (`doom-planner/RESULTS.md`)

### Forking a GPU-resident game is a buffer copy (trm-doom-rollouts)

- **When a game's whole state lives in GPU storage buffers, `copyBufferToBuffer` aside and back is a fork.**
  gPu(doom) keeps it in four (sectors, things, line state, World). A restored game replayed 175 tics matched
  the original word for word, except a bit only drawing sets (the automap's "seen" flag). Tics run without
  drawing by recording `encodeFrame` into an encoder that is never submitted, since the engine submits the
  tic kernels itself: 6.8 ms a tic against 38 ms drawn on SwiftShader. Check a fork the same way: replay with
  the same inputs and hash every buffer.
- **A rollout's horizon has to reach the first consequence.** At 1 s nearly every combat rollout scored 0 for
  every move (no shot lands within a second), so the choice fell to tie-breaks; at 2 s, 35 of 37 decisions
  told the moves apart.
- **Rollouts in fights only, on top of a scripted bot, are cheap and decisive.** Over 18 same-seed pairs on
  E1M4 to E1M6 the scripted bot died 16 times and the same bot with rollout fights once. On an Apple GPU a
  decision of 840 rollout tics took 434 ms. (`trm-doom-rollouts/RESULTS.md`)
- **Sustained WebGPU load on a laptop needs breaks.** Three 7 to 9 minute rollout jobs back to back on the GPU
  bridge drove a Mac to a forced shutdown, and an iPhone tab lost its WebGPU device on both jobs it took.
  Queue one long job at a time and leave cooling time, or duty-cycle the work inside the job.
- **A learned planner that is fast on a GPU can be unusable on SwiftShader.** The trm-doom TRM planner did
  not finish 77 s of game in 50 minutes on SwiftShader. Test the control flow with the exact planner it
  imitates (BFS), and keep TRM runs for a real GPU.
- **Packing a small conv OCR model: 8-bit per-channel weights cost nothing measurable, 7-bit costs at tiny size, and a CTC head wants more than 4 bits.** PP-OCRv6 tiny and small (detector and recognizer), BatchNorm folded, int8 codes with one fp16 scale per output channel: codes within ±127 left the recognizer's character error unchanged within a 95% paired bootstrap interval (tiny recognizer on 400 real form lines +0.08%, interval -0.25 to +0.42); ±63 added +2.13% on tiny (+1.38 to +2.92) and ±31 more; the tiny detector's box F1 fell from 0.993 to 0.981 going from ±127 to ±63, while the small detector held 0.999 at ±63. The CTC output layer is about half of each recognizer's weights and is also the table from features to characters, so, like a token table, 4-bit there cost +0.09% on Latin lines (tiny). Do not carry a 6-bit result from a larger model down to a tiny one, and test the output layer's bits separately from the body's. Sample size matters: "not measurable" here means intervals of about ±0.4% on 400 lines. (`ppocr-pack/RESULTS.md`)

### Apple Silicon: what slows a GPU decoding a local model (bonsai-metal-bench, ane-workloads)

Measured on an M5 Max (128 GB) running Ternary Bonsai 2.5 27B through the PrismML llama.cpp fork, decode about 47 tok/s.

- **CPU memory streaming costs GPU decode about a third; CPU arithmetic and matrix math do not.** Six CPU processes
  streaming memory cut decode by 33 to 37% (prefill 21 to 24%) in two runs. Six processes of NEON arithmetic or Accelerate
  sgemm were within noise (-4% to +1%). The GPU and CPU share one memory system, so the load that matters is bytes,
  not cores. Run background work that reads large buffers at a time the GPU is idle. (`bonsai-metal-bench/RESULTS.md`, Finding 6)
- **A Core ML model running continuously on the Neural Engine costs GPU decode 7 to 10%** (a 17M-parameter encoder at
  about 1,000 pairs per second: 45.5 to 40.8, 45.0 to 41.8 and 45.1 to 41.7 tok/s). A synthetic 4 GFLOP encoder cost
  within noise. The same models on the CPU slowed 44 to 89% when the GPU was busy, so Neural Engine placement is what
  makes the work affordable beside a GPU. (`ane-workloads/RESULTS.md`, Finding 4)
- **Bonsai's MTP head gains 1.19x on Metal at 0.914 draft acceptance** (45.8 to 54.3 tok/s, one drafted token; prefill
  unchanged), well under the 1.9x a free verify would give. (`bonsai-metal-bench/RESULTS.md`, Finding 5)
- **A GPU Bridge timing on a Mac overstates native Metal by about 1.3x for kernels that stream memory and
  1.5x for kernels that loop; dispatch counts carry over unchanged.** On one M5 Max, the same kernels through
  Chrome 158's WebGPU and through native Metal: a dispatch inside a pass cost 1.2 to 1.3 µs on the GPU through
  either; copy and triad at 64 MB and up took 1.28 to 1.38x as long through WebGPU (about 545 GB/s natively,
  391 to 429 through Chrome); a 4,096-step multiply-add loop with no memory traffic took 1.52 to 1.58x; a
  matrix-vector product took 1.42 to 1.61x. Metal's fast and safe math modes differed by under 5%. Chrome
  rounds WebGPU timestamp queries to 65.536 µs, so repeat a short kernel within one pass and divide.
  Still 65.536 µs in Chrome 159, and feeding the pipeline 10x the data works too where repeating a pass would
  overwrite its own buffers. What a quantized reading looks like, so you notice before trusting it, is under
  "Profile WGSL engines per kernel" below. (`metal-calib/README.md`, `results/ratio*.json`,
  `gpu-bridge/README.md` `mel-mac-*`)
- **A Metal compute kernel file compiles as C++ on Linux behind a nine-line stand-in for `<metal_stdlib>`, so a WGSL
  port of it can be checked without a Mac.** Define `kernel` and `device` as empty, `constant` as `const`, `half` as
  `_Float16` and `uint3` as a struct, pass `-Wno-unknown-attributes` for the `[[buffer(n)]]` attributes, and call each
  kernel once per thread of the grid. Built with `-ffp-contract=off`, 14 kernels matched their WGSL ports on SwiftShader
  to 1e-4, and a WGSL kernel with one constant changed failed. This covers kernels that use scalars and pointers only;
  vector types and Metal intrinsics would need a larger stand-in. (`metal-calib/test/shim/metal_stdlib`, `test/ref.cpp`)
- **`ct.models.MLModel(path).get_compiled_model_path()` hands back a path that dies with the model object.** The temporary
  is garbage-collected, coremltools deletes the compiled `.mlmodelc`, and `MLComputePlan.load_from_path` then fails with
  "model is not found at URL". Keep the `MLModel` in a variable until the plan has loaded. (`ane-workloads/crossenc_coreml.py`)
- **A GPU rate "during" a workload needs a window longer than one `llama-bench` run.** `llama-bench` reloads the model
  per run and reports one rate per finished run, so a 4 to 40 s workload usually overlaps no finished run and the rate
  comes back empty. Size the workload to several runs, or check `gpu_busy_fraction`. (`ane-workloads/common.py`)
- **Apple Vision OCR is fast and weak on this benchmark; the loss is the recogniser, not the conversion.** 183 ms per page
  and a score of 29 (text) or 40 (documents arm) against 79 for Indra OCR on the same 2,937 Omni Parse Bench pages; our
  adapter lost 6 and 60 of 3,684 plain-text tests. (`ane-workloads/RESULTS.md`, Findings 6 and 7)
- **Time a network on each compute unit before moving it to the Neural Engine.** Indra's recogniser (a convolutional net with squeeze-and-excite blocks and a width mask) ran in 68.9 ms for a 16-line batch on the Neural Engine and 7.8 ms through Core ML on the CPU; its detector ran in 1.5 ms against 7.6. Core ML's op placement said 90% of the recogniser was on the Neural Engine, and that told nothing about speed. (`indra-coreml/RESULTS.md`, Findings 3 to 5)
- **Half precision on the Neural Engine changes a pipeline's output without changing its score.** The same Core ML models gave identical markdown on 14 of 15 pages in fp32 on the CPU and on 2 of 15 in fp16 on the Neural Engine, and scored 60.9% against 60.9% on 250 pages (paired gap 0.0001). Thresholded outputs (detector boxes) move a line; check the benchmark, not text equality. (`indra-coreml/RESULTS.md`, Findings 1 and 2)
- **A conv net's output inside the image depends on how far you pad it.** Padding a page's detector input with zeros to a bigger canvas changed the output by up to 36 more than 8 pixels from the page edge (output range 72), because layers past the first see the padded region's activations, not zeros. Convert one model per exact input size, or test a canvas before using it. (`indra-coreml/results/det_padding.json`)
- **Convert ONNX to Core ML in a process of its own.** onnx2torch plus coremltools needed `Clip` rewritten as Less/Where (its Min/Max become an empty concat), rank-6 reshapes and DepthToSpace as grouped convolutions, and `onnxsim` folding at fixed shapes. torch 2.7 on Apple Silicon segfaulted in NNPACK's convolution while tracing (turn NNPACK off), and a process holding both ONNX Runtime and Core ML models crashed when Core ML freed a numpy input on its own queue without the GIL (keep a reference to recent inputs). (`indra-coreml/onnx_prep.py`, `builders.py`, `indra_coreml.py`)

### SciFact's train and test splits share negated sibling claims (handwritten-retrieval)

126 of SciFact's 300 test claims have a training claim at word TF-IDF cosine 0.7 or more, usually the same sentence negated or with one number changed ("...is effective at decreasing homelessness" / "...is not effective..."), and 99% of those pairs cite the same paper. Anything fit on SciFact's training qrels can score through the sibling. A LambdaMART ranker with features that carry training labels into documents scored 85.7 on test against 72.1 for the same ranker on text features. On the 111 test claims with no training claim above cosine 0.3 it added 0.3. On a held-out slice of train that keeps siblings together, BM25 over the label-expanded documents scored 71.6 against 74.4 for plain BM25. A ranker with a per-document constant (document length) and a random early-stopping split scored 73.7, against 67.2 without the feature and with a sibling-grouped split (both changed at once). If you fit anything on SciFact train: group claims that share a judged document before any split, keep per-document constants out of the features, and report test claims with no close training neighbour separately. (`handwritten-retrieval/RESULTS.md`)

### NFCorpus label transfer is largest for test queries near a training query (handwritten-retrieval)

NFCorpus queries are NutritionFacts.org page titles, and pages on one topic cite the same papers. Carrying training labels into documents moved a text-feature ranker from 33.9 to 35.3 on the 73 test queries whose nearest training query is below cosine 0.3, and from 40.5 to 54.8 on the 96 at 0.7 or more. Report the split by neighbour similarity alongside any number that uses NFCorpus training qrels. (`handwritten-retrieval/RESULTS.md`)

### ArguAna's corpus has traps for retrieval and evaluation (handwritten-retrieval)

Every ArguAna query is itself a corpus passage, and 108 query ids are not in the corpus, so match the query by text. 109 passages appear twice under different ids, and 5 qrels point at missing documents. Only `test-*` passages have a title, so indexing titles rewards split membership. Arguments open with a short heading followed by two spaces and replies do not; that layout cue alone took word TF-IDF from 51.6 to 62.7 nDCG@10. (`handwritten-retrieval/RESULTS.md`)

### A ranker trained on label-free features can still memorise documents: cross-validate with document-disjoint folds (handwritten-retrieval-fable)

LambdaMART over about 50 label-free score features on SciFact gained 3.79 nDCG@10 over a linear fusion with random query folds and −0.41 with folds built from connected components of the query–document relevance graph, so that no relevant document is in two folds. Raw scores such as query likelihood carry document length, which is enough of a fingerprint for trees to learn "this document is often relevant". On test the same ranker gained 7.97 on claims with a near-copy in training and lost 1.37 on the rest. 196 of 300 SciFact test claims share a relevant document with a training claim, and all 323 NFCorpus test queries do, so a random-fold or train-to-test gain on either dataset says little about a new corpus. A linear fusion with under 20 weights does not have the capacity to do this. The entry "SciFact's train and test splits share negated sibling claims" reaches the same advice from a document-length feature; this one isolates the effect with the folds. (`handwritten-retrieval-fable/sf_cv.py`, `results/scifact_cv.json`)

### `trec_eval` reads scores as 32-bit floats and breaks ties by doc id (handwritten-retrieval-fable)

ArguAna has 109 passage texts stored twice under different ids, so any text-only scorer produces exact ties, and `pytrec_eval` then orders the tied documents by id, descending. The qrels mark one copy relevant, so the id decides the score for 218 of 1,406 queries. A jitter of 1e-7 added to float64 scores does not fix it, because the scores are cast to float32 on the way in. Emit ranks (`100 - i`) as scores after sorting with the jitter, and average a few seeds. The affected queries scored 55.95 against 77.37 for the rest. The duplicates themselves are listed under "ArguAna's corpus has traps for retrieval and evaluation". (`handwritten-retrieval-fable/arg_final.py`)

### PPMI-SVD term vectors from a 1.5M-abstract PubMed sample, used as soft term coverage (handwritten-retrieval-fable)

62 files of the PubMed baseline (2.4 GB download, about 15 minutes with 3 parallel fetches) reduce to 836 MB of title, abstract and MeSH text. For 18,176 target-corpus stems, sentence co-occurrence plus co-occurrence with MeSH headings, smoothed positive PMI and a 300-dimension randomised SVD take about 15 minutes on 4 vCPUs. The view that paid was not centroid cosine but soft coverage: a query term counts as present in a document that holds one of its 10 nearest neighbour terms (cosine at least 0.45), IDF-weighted. Added to a BM25 / TF-IDF / LSA fusion it was worth 0.97 nDCG@10 on SciFact test and 0.80 on NFCorpus. Swapping corpus document frequencies for PubMed ones did not help. (`handwritten-retrieval-fable/pubmed_vec.py`, `emb_views.py`)

### BEIR NFCorpus train qrels are all grade 1; tune on dev (handwritten-retrieval-fable)

Dev and test carry grades 1 and 2, train only 1. A pseudo-relevance feedback pass tuned on train gained 0.9 there and nothing on dev; tuned on one half of dev it lost on the other half. The two dev halves score 37.9 and 31.1 with the same system, so a dev difference under half a point is noise. (`handwritten-retrieval-fable/second.py`)

- **Labels from the agent's own later behaviour are a weak teacher for "which lines were needed".** Lines whose rare tokens the
  agent reused in its next four turns agree with a Sonnet judge at F1 0.48 on 7 outputs, and a 17M encoder trained on them reaches
  0.607 macro AUC on 1,500 outputs and 0.626 on 20,000, against 0.771 for flash-lite labels on the same 1,500. (`tool-output-skimmer`)
- **For a small encoder, the judge's quality beat the label count.** On the same 700 outputs Gemini 4 Helium labels give 0.809
  and Gemini 3.5 Flash-Lite labels 0.757 (paired +0.052 [0.037, 0.066]); the two judges agree at F1 0.57, and going from 300 to
  1,500 flash-lite labels adds 0.010 [-0.003, 0.024]. Helium cost 6x per item. Buy the better label first. (`tool-output-skimmer/RESULTS.md`)
- **A line scorer trained on one agent scaffold fails on another's output; about 75 labels from the target repair most of it.**
  Trained on OpenHands runs: 0.815 held-out in-domain, 0.554 on Claude Code outputs by five other models, below BM25 (0.592) and
  SparseUp zero-shot (0.688). Adding 75 task-disjoint labelled target outputs: 0.772. Test on a second agent's outputs before
  claiming a skimmer or filter generalizes. (`tool-output-skimmer/run/kaggle_job4.py`)
- **ModernBERT/Ettin ONNX runs its sliding-window layers as dense attention, so latency grows 3.4 to 4.3x per doubled length.**
  Ettin-17m int8, 4 threads: 17 ms at 256 tokens, 42 ms at 512, 144 ms at 1,024, 614 ms at 2,048. Train and score in 512-token
  windows (AUC -0.006 [-0.016, 0.005]) and the cost is linear. Dynamic int8 with the MLP output projections left in fp32 keeps
  the ranking (0.8279 fp32, 0.8283 int8 on 100 outputs). (`tool-output-skimmer/run/export_onnx.py`, `run/bench_onnx.py`)
- **Print the arm's name on the line with its result, and tag smoke runs.** A `tail` of a multi-arm Kaggle log showed a 20-step
  smoke run's 0.46 as if it were the 20,000-output arm (which scored 0.626); caught only when the log was read in full.

### NemotronH remote code: the PyTorch fallback gives most Mamba heads the wrong B and C (cascade3-cartridges)

NVIDIA ships Nemotron-H models with a `modeling_nemotron_h.py` that transformers loads with `trust_remote_code`. When
the mamba_ssm CUDA kernels are not installed it runs a plain-PyTorch Mamba2 path. In each Mamba layer the heads share,
in groups, the B and C vectors that write tokens into the state and read it out; the kernels the models were trained
with give each group consecutive heads (head h uses group h // (H/G)), and so does the file's own one-token decode
branch. The PyTorch prefill path instead repeats the group list (`.repeat(1, 1, H // G, 1)`, head h uses group h % G).
In Nemotron-Labs Cascade-3-30B-A3B (64 heads, 8 groups) that gives 56 heads the wrong group: on the first 1,024 tokens
of the `requests` library's `sessions.py`, the path scores 11.48 nats per token against 2.09 with the kernels'
grouping. The fix is to edit the downloaded file to `repeat_interleave(H // G, dim=2)` for B and C, as NVIDIA did in
Nemotron-3-Nano-30B's copy on 2025-12-15. The same `.repeat` line was found, by reading each repo's file, in
Cascade-2, Nano-4B, Nano-9B-v2 and Nemotron-H 4B/8B/47B. vLLM, SGLang, MLX and llama.cpp use the kernels' grouping.
The file also refuses to import without mamba_ssm, for one symbol (`rmsnorm_fn`); the stub package in
`cascade3-cartridges/stubs/` supplies it so the file imports on CPU, and does not fix the grouping.

### Prefix caching for Nemotron Mamba hybrids in vLLM 0.35: `--enable-prefix-caching --enable-mamba-shared-prefix-checkpoint` (cascade3-lane-server)

Nemotron-H models (Cascade-3, Nemotron 3.5 Lightning and relatives) mix Mamba2 layers, which keep a running state, with a
few attention layers. Their model cards serve them with `--enable-prefix-caching --mamba-cache-mode align`; vLLM 0.35.0
exits on the second flag with `unrecognized arguments`. In 0.35 the Mamba prefix-cache settings are
`--enable-mamba-shared-prefix-checkpoint`, `--mamba-block-size` and `--prefix-match-unit` (the CLI spelling of
`EngineArgs` fields). To list a vLLM version's options inside a container, print
`dataclasses.fields(vllm.engine.arg_utils.EngineArgs)`; `vllm serve --help=all` printed nothing on Modal.

### The Modal relay can reject a run right after its script is edited (cascade3-lane-server)

claude-workspace's `scripts/modal_relay.py` sends a job directory to a Cloudflare-hosted Modal client. Twice, a run
started within seconds of editing the job script failed with "`<script>` was modified during build process"; the same
upload succeeded when retried about 20 s later.

### A Modal redeploy leaves running containers on the old code (cascade3-lane-server)

After `modal deploy`, a web function's container that is already running keeps serving the
previous version: a new MCP tool did not appear in `tools/list` 30 s after a deploy that
reported success. Stopping the container (`modal container stop --yes <id>`, ids from
`modal container list`) made the next request start the new version.

### Read an ordinal decision model's answer as a median, not as a top pick over a confidence bar (model-router)

When a decision model returns probabilities over ordered options (effort ratings, model tiers), pick the hardest
option whose probability plus those above it reaches 0.5. The effort-escalator moved a turn only when one rating
reached 0.8, which left split answers at the default; on 211 held-out Claude Code turns at a medium default that
rule ran 32% of turns below the effort two hindsight judges said they needed, and the median 14%, with exact
matches 0.455 against 0.540. It needs no training. A calibrator over the same probabilities did slightly better
(0.583). The same reading fixes a cumulative floor rule set too high: P(tier or above) >= 0.75 was the worst tier
reader at 0.495. (`model-router/RESULTS.md` round 2)

### Label a Claude Code turn's failure from the user's next prompt with one decision-model call (model-router)

To label whether a turn went wrong without a judge reading the whole turn, ask Jev one yes/no question over the end
of the assistant's reply and the user's next message: does the message say the work was wrong, incomplete or not
what was asked, or ask for it to be fixed or redone? On 676 turns it agreed with two hindsight judges' `corrected`
flag at AUROC 0.878 and their `trouble` flag at 0.827, at one call a turn. Exclude non-human next messages (task
notifications, peer messages). Two traps when labelling subagent outcomes the same way: read only the parent's
first text after the result (for a background agent, after the completion that names its agentId), and leave out
review, audit and fresh-eyes dispatches, whose findings being acted on reads as rejection.
(`model-router/RESULTS.md` round 3)

### Put a same-setting repeat in any judged comparison of effort levels, and do not read effort effects off logs (model-router)

Logged turns do not show what reasoning effort does. On 946 Opus turns, those run at high effort were corrected by the
user 5 points more often than those at medium with the same difficulty rating, probably because effort is raised on turns
that are already going badly and because the default moved over the months along with the work. A paired replay avoids that, but a blind judge finds
differences between any two answers: in a two-turn pilot it preferred one of two answers from the same setting both
times. Answer each prompt twice at the reference setting and report the other setting's rate minus the repeat's.
Sending the repeat right after the first makes it read the prompt cache (about $0.03 against $0.10 on 30K characters).
A setting's cost is mostly input on such turns, so one judge call that compares both answers with the reference halves
the judging cost. (`model-router/RESULTS.md` round 4)

### GnuCOBOL compiles to wasm32 with emscripten, and several traps (php-in-cobol)

`cobc -C` turns the COBOL into C, `emcc` compiles it with libcob and a cross-built GMP, and a generated table replaces
`dlsym` for calls by a variable name (`php-in-cobol/wasm/build_deps.sh`, `build_wasm.py`).

- cobc's C passes one shared temporary field in two arguments of a call (`COB_SET_FLD`), which only works when the
  compiler evaluates arguments right to left. GCC on x86 does, clang does not: the call got the same field twice and
  PHP's `strtr` silently did nothing. Redefine the macro as a compound literal. Two statements in 224 sources were
  affected, so most tests pass while one function is wrong: compare the wasm build with the native one test by test.
- Cross-compiling leaves `COB_LI_IS_LL` and `COB_32_BIT_LONG` as unexpanded shell variables in `config.h`. A defined
  `COB_LI_IS_LL` makes libcob treat 32-bit `long` as 64-bit and cut numbers short.
- libcob's exit handler calls every program's cancel function with one argument, and wasm traps on a signature mismatch.
- libcob `calloc`s EXTERNAL tables at start-up (200 ms here on every run). Memory from `sbrk` is already zero.

Also `cobc -fno-computed-goto`, since wasm has no computed goto.

A `CALL` that passes fewer arguments than the program declares runs natively and traps in wasm. Pass `OMITTED` for each
missing one, and read the `wasm-ld: function signature mismatch` warning: each is a crash waiting for that path.

Two more traps in GnuCOBOL 3.1.2 and emscripten show up once a program touches files:

- The `CBL_` file routines (`CBL_CREATE_DIR`, `CBL_CHANGE_DIR`, `CBL_DELETE_FILE`) turn a one-character path into an
  empty one, natively too: `cob_str_from_fld` scans for trailing blanks with `i > 0`. Pass `./d` for `d`, `/.` for `/`.
- emscripten's file system resolves `file/.`, so a directory test that probes `file/.` calls every file a directory. Test with a change of
  directory and change back.

### A grader that reads fixtures in text mode can fail a correct program (php-in-cobol)

Python's text mode turns a lone CR into LF, so a `.phpt` whose expected output holds `\r` can never match. Read
fixtures as bytes and decode them; normalise `\r\n` only, as `run-tests.php` does. A swarm worker found this one
(`php-in-cobol`, `tests/inner.py`).

## Cache and measurement hygiene

- **Test a page that records sound by replacing `getUserMedia`, not with Chromium's fake-audio file.**
  `--use-file-for-fake-audio-capture` takes one file for the whole launch. An init script that returns a clone of a
  `MediaStreamAudioDestinationNode`'s stream lets the test load a different recording before every click, and lets it refuse the
  microphone or play silence. (`room-acoustics/test/page.mjs`)
- **Do not centre a search grid on the answer you expect.** A test looked for each room resonance on a 0.01 Hz grid that
  started exactly 0.25 Hz below the predicted frequency, so the prediction was itself a grid point and the test
  reported agreement to 1e-13 %. Starting the grid off-centre and refining the peak with a parabola gave the real
  worst case, 0.015 %. Agreement to machine precision from a float32 simulation is the sign to look for.
  (`room-acoustics/test/verify.mjs`)
- **A byte-matching decompilation runner has to compare relocations by target, and has to be
  validated on the original source.** Compile with `-ffunction-sections -fdata-sections` so every
  function and variable has its own section, zero the relocation fields, and compare each
  relocation by what it points at (named symbol, string contents, constant bytes, variable name),
  never by address; otherwise a reordered string literal fails a correct function. Then feed the
  original source through the same TU generator: swarm-decomp matched 2,699/2,699 at `-O0` and
  1,768/1,768 at `-O2`, and `-O1` source against `-O2` targets matched 139/1,768 as a negative
  control. (`swarm-decomp/tests/lib/objcmp.py`, `swarm-decomp/README.md` Method)

- **When tests depend on each other, a gate that merges only flips throws away the progress.** In
  decompilation a caller matches only once its static callees exist, and gcc emits a static only
  once something calls it; a flip-only gate discarded 125 partial workers, 39% of spend, 103 of
  them blocked on a missing callee. Emit a continuous per-test measure (byte-match fraction) and
  merge a no-flip candidate that raises it with zero regressions (`swarming-to-green`
  `gate.partial_credit`). Expect workers to force the dependency instead: within 17 minutes 31
  files carried `__attribute__((used))`/`noinline`/`noipa`; reject compiler-steering attributes in
  the runner from the start. (`swarm-decomp/README.md` Findings 7, 8)

- **To tell memory from decompilation, compare only what the binary does not fix.** Code bytes fix
  control flow, operations and symbol names; they do not fix local names, struct and field names,
  comments or formatting, and string contents come from `.rodata`. Collapse literals to `""`,
  drop symbol names, then measure verbatim lines, free-identifier recall and copied comments, with
  an obscure target as the control. Lua 5.4.7 against neat*: 249/673 vs 5/796 matched functions
  flagged, 44 vs 0 with upstream comments, free-identifier recall 0.689 vs 0.303; the 5 neat*
  flags were all dictated by the binary. (`swarm-decomp/pipeline/contamination.py`)

- **Give a small model with a search tool the results for its question before it starts.** Haiku 5.5 via
  `claude -p --effort low`, answering 300 MuSiQue multi-hop questions with a BM25 search tool limited to 3
  searches: running one extra search on the verbatim question and putting its results in the prompt lifted
  answer F1 from 0.532 to 0.570. It also beat simply allowing 4 searches by 0.045 (paired bootstrap 95% CI 0.008
  to 0.083). Raising the limit from 3 to 4 changed F1 by -0.008, because Haiku stops early: it averaged 1.97
  searches per question when allowed 4, and answered 29 of 300 with none. With the results in front of it Haiku
  searched less (1.11 per question) and was shown more of the paragraphs the answer needs (0.602 vs 0.525 of them for
  the 4-search arm). A final-answer re-ask (one extra turn when a rollout ends with no answer) fired on 1 of
  300, and `decide.py` replies parsed 312/312, so it is not worth adding to either. This does not carry
  to Haiku research subagents with Claude Code's WebSearch tool: on 100 of the questions pre-search scored
  F1 0.353 vs 0.365 without (CI -0.062 to 0.037), while cutting searches from 1.77 to 1.31. That tool's
  result is links plus a written summary, so pasting it in hands the subagent a guess, not passages. Whether
  a raw-text retriever on the web would restore the gain is untested, and 100 questions are underpowered: on
  the same 100, the BM25 arms differed by only 0.005. (`presearch-reask/RESULTS.md`)

- **Run a closed-book arm before scoring document QA on a Wikipedia-derived
  set.** On 20 hard HotpotQA questions with no document, Opus 5.5 answered 17
  and Sonnet 5 answered 15, so only 3 to 5 questions tested reading at all, and
  a "reads compressed images" result would have been mostly memory. The same
  arm exposed the reverse effect: shown a sheet it could not read, Sonnet got 4
  questions wrong that it answers right closed-book.
  (`lensvlm-select-expand/RESULTS.md` Findings 2, 5)

- **A retry needs the failed artifact and the failure output, not the failed model's
  explanation of itself.** Two contradictory claims exist about what to hand a retry: the
  `agent-routing` skill measures a large win for carrying the prior attempt plus raw test
  output, and SWE-Router (arXiv 2607.00053) restarts its strong model from the task
  description on an uncited claim that the weak model's reasoning biases it toward the
  weak model's mistakes. Held at 5 tasks x 3 replicates with the patch and the failing
  assertions in both arms and only the prior run's stated diagnosis varying: 13/15 with it,
  12/15 without, 24,252 output tokens against 24,504. The whole difference was one
  replicate of the one task that flips in every comparison. The narrative neither helps nor
  anchors, so the win belongs entirely to the artifacts. Pass the diff and the test output;
  do not spend tokens serialising a rationale.
  (`temporal-routing-headroom/RESULTS.md`, `data/analysis_rung2_reasoning.json`)

- **When one fixture flips in every comparison, stop reading it as a result.** Across this
  experiment `interval_merge` was attempted 8 times spanning two models, three effort
  levels, a concision variant and two context variants, and passed twice with no relation
  to the arm. Its reference implementation carries a baroque touching-and-containment
  condition that every run rewrites and most get wrong. A fixture whose outcome is
  uncorrelated with the manipulation is measuring itself; quarantine it and report the rest
  rather than letting it dominate a 5-task denominator.

- **Escalate by raising effort on the same model before escalating to a bigger one - the
  tier jump can cost 2.5x and buy nothing.** From an identical failed first attempt plus
  the failing assertions, Opus 5 at effort high and Sonnet 5 at effort medium rescued the
  same 4 of 5 tasks and both missed the same fifth. Opus spent 32,504 output tokens,
  Sonnet 11,691. Composed into full cascades over the same first rung: 13/14 solved at
  0.31x the cost of always-Opus with the same-model rung, 0.76x with the tier jump. The
  real gap is wider than the token ratio, because caches are model-scoped with no escape
  hatch, so a tier jump discards the first rung's prefix entirely while a same-model rung
  keeps at least the tools and system tiers (an effort change still invalidates the
  messages cache on every model). Measure the cheap model one effort step up before
  reaching for the expensive one.
  (`temporal-routing-headroom/RESULTS.md`, `data/analysis_agent_routing_arm.json`)

- **A prompt lever measured on long-output generation does not transfer to agentic repair
  work.** The concision instruction that cut Sonnet output 37% on spec-dense module
  generation cut it 2.9% on seeded-bug repair, with no quality change either way. A bug fix
  emits a small patch and a paragraph; there is little deliberation to cut. Before carrying
  a measured prompt lever to a new task family, check that the output shape it acted on is
  still the output shape you have.

- **A single-variable comparison can still produce disjoint failure sets.** The two rung-1
  runs above differ only in that one instruction. Both scored 9/14, and their failure sets
  differ by one task in each direction while four tasks failed in both. Any read of "this
  change fixed X" from a single pair of runs at this scale is unsupported; the stable
  intersection is the signal, the symmetric difference is noise.

- **An oracle over solo arms is not an upper bound on a cascade, and calling it one will
  make you stop too early.** `temporal-routing-headroom` computed an oracle router (send
  each task to the cheap tier iff the cheap tier solves it) at 0.47x the cost of always
  using the expensive tier, and treated it as the ceiling any router could reach. A
  Sonnet-to-Opus ladder then landed at 0.76x cost while solving 13 of 14 tasks against the
  oracle's 10, because rung 2 receives the first attempt and the failing assertions and is
  therefore a different, stronger operation than a cold run of the same model. Oracle
  ratios bound routing BETWEEN arms; they say nothing about a pipeline that composes them.
  (`temporal-routing-headroom/RESULTS.md`, `data/analysis_ladder.json`)

- **A cheap model plus a verified failure signal beats an expensive model plus the original
  prompt, on the same tasks.** In the same experiment Opus 5 at effort high, starting from
  the issue text, fell into a stop-early trap on three tasks. Opus starting from Sonnet's
  rejected patch and the failing assertions fixed all three. Always-Opus scored 10/14;
  Sonnet-then-Opus-on-failure scored 13/14 for less money, invoking the expensive tier on 5
  of 14 tasks. When a pipeline underperforms, look for a missing feedback channel before
  reaching for a bigger model.

- **Do not let a worker decide it needs help — it does not know.** Across 28 agent runs
  reporting a structured "did you finish" field, 28 said yes and 19 had actually passed the
  held-out suite; every one of the 9 failures self-reported success. The workers were not
  wrong about what they measured: they had passed the tests they could see, and those tests
  were satisfiable while the task was unfinished. Self-escalation ("try it, ask for help if
  you fail") therefore fails exactly on the tasks that need escalation. Put the escalation
  decision wherever the stronger check lives. In a subagent fan-out that is the
  orchestrator.
  (`temporal-routing-headroom/RESULTS.md`)

- **Cost headroom and tier discrimination are different quantities, and an oracle number
  reports the first while a router needs the second.** On `temporal-routing-headroom`'s
  paired task set the oracle router costs 0.473x all-strong, which reads like ample room
  for a router. Almost all of it comes from the nine of fourteen tasks BOTH tiers solve:
  route those cheap and the saving follows, with nothing to predict. The tiers actually
  disagree on one task, and four more defeat both. So the set can measure a
  cascade that escalates on verified failure, and cannot measure a router that predicts
  which tasks need the expensive tier. Before believing a routing experiment has signal,
  report |W \ S| and |S \ W| next to the oracle ratio; a large ratio with a tiny symmetric
  difference means the cheap tier is simply good enough. (`temporal-routing-headroom/RESULTS.md`)

- **A frontier model at high effort falls for a stop-early trap as readily as a cheap one
  at low effort.** The same experiment seeded bugs whose one wrong assumption appears at
  two call sites, so repairing the first turns the visible tests green while hidden tests
  stay red. Opus 5 at effort high and Sonnet 5 at effort low failed identically on three of
  four such tasks. Each left the exact residue the fixture predicted. Effort and tier buy
  depth on the cause a run is already looking at; neither prompts it to ask whether a
  second site shares the assumption. If your eval assumes the expensive tier is more
  thorough rather than more capable, check that assumption before routing on it.
  (`temporal-routing-headroom/RESULTS.md`)

- **A two-site bug is only coupled if you check that repairing each site alone still
  fails — three of six authored pairs did not.** `temporal-routing-headroom` needed bugs
  where one wrong assumption appears in two call sites, so a run that fixes the first and
  sees its tests go green ships a wrong patch. Authoring them by inspection produced three
  failures the build caught: a second site the test suite never exercises (a cron `*`
  field at its maximum value), a pair that interlocked so completely that repairing either
  half changed nothing observable, and a pair whose seeded off-by-one made a loop stop
  advancing, so pytest hung rather than failed. The invariants that separate a real pair
  from a plausible one: fixing site A alone leaves the hidden suite red, fixing site B
  alone leaves it red, and fixing site A turns the *visible* suite green with residue
  outside it. Also cap the suite runner's timeout and report it as a build error naming
  the fixture — a seeded bug that removes forward progress hangs instead of failing, and
  a raw `subprocess.TimeoutExpired` traceback does not say which fixture did it.
  (`temporal-routing-headroom/harness/build_tasks.py:build`, `RESULTS.md`)

- **A test that runs a tool inside the fixture it checks will fail the next
  reproducibility check.** Twice in one experiment: a `pytest` invocation with `cwd` set
  to the committed fixture left `__pycache__` there, which then showed as drift in a
  rebuild-and-diff and as tampering in a grader that compared directory entries. Both are
  gitignored, so neither showed in `git status`. Copy the fixture to a temp dir before
  running anything in it, and pass explicit ignores to the diff.
  (`temporal-routing-headroom/tests/test_harness.py`)

- **"The suite is red" is not evidence the seeded failure is the reason it is red.**
  `temporal-routing-headroom` generates bug-fix tasks by slicing a visible test file out
  of a hidden suite and seeding a bug, and its build-time check asserted the visible suite
  failed. Two of fourteen sliced suites failed on `NameError` instead: the slicer kept
  top-level constants and classes but dropped the non-test helper functions the hidden
  suites define for themselves. Both checks pass on a broken fixture because a suite that
  cannot resolve a name is also non-zero. Three of the four agent runs on those tasks then
  "fixed" the task by injecting the missing name through the repo's root `conftest.py` —
  a workaround for the harness, recorded as a trajectory about the bug. The invariant that
  works is the positive one: the fixture must be **green before the seeded defect** and
  red only after. Assert the failure mode too (no `NameError`, no collection error), not
  just the exit code. (`temporal-routing-headroom/RESULTS.md`)

- **Scope a grader to what the agent was told to edit, and revert the rest — checking the
  one directory you expect it to cheat in is not enough.** The same experiment restored
  `tests/` before grading, on the theory that tests are the thing worth protecting. Runs
  that wanted a name the tests referenced wrote to `conftest.py` instead, which the check
  never looked at. Rebuilding from the pristine fixture and overlaying only the package
  directory costs the same and closes every path at once, and reporting the discarded
  paths turns a silent pass into a visible one. Watch the check itself too: comparing
  directory entries marked all 28 runs tampered because a local `pytest` had left
  `__pycache__` in the pristine tree.
  (`temporal-routing-headroom/harness/grade_agentic.py:out_of_bounds_edits`)

- **Converting single-shot tasks into agentic ones changes the search, not the
  difficulty — check the cheap tier can still fail before building a routing experiment
  on them.** `temporal-routing-headroom` rebuilt `orchestrated-coding-pareto`'s 14 tasks
  as repos with seeded bugs. The set was supposed to carry a difficulty gradient to route
  over. Sonnet 5 at effort low solved 14/14 and Opus 5 at effort high 13/14, so the oracle
  router reduced to the all-weak arm and no decision was left to condition on. This is the same
  ceiling that made that experiment's round-0 orchestration arms vacuous. A one-replicate
  pilot costs an eighth of the full run and is the cheapest way to find it: any routing,
  cascade, or escalation experiment should measure the weak arm's failure rate first,
  because a cheap tier that never fails makes every such design unmeasurable.
  (`temporal-routing-headroom/RESULTS.md`)

- **A generated task fixture that embeds tool output is not reproducible until you
  normalise the output.** `temporal-routing-headroom` bakes real pytest output into each
  generated bug report, and a `--check` rebuild diffed clean on the code and dirty on the
  fixtures: `3 failed in 0.04s` against `0.03s`, then
  `<solution.core.TTLCache object at 0x7fe53ed42c90>` against a different address. Both
  came from pytest, neither from the generator. Strip run durations and object addresses
  before writing captured output into a committed artifact, and keep a `--check` mode
  that rebuilds into a temp dir and diffs, or the fixtures drift from their seeds without
  anyone noticing. Timestamps and temp paths do the same thing in any golden file. (`temporal-routing-headroom/harness/build_tasks.py:trim_pytest`)

- **A traceback in a generated prompt leaks the answer, and leaks it asymmetrically.**
  The same experiment needs bug reports whose text does not reveal where the bug lives —
  that is the premise it tests. Assertion failures name only the test file, but a
  task whose bug raises an exception produces a traceback naming the source file. So the
  presence of a source path in the report correlated with one difficulty class and
  handed away the label. An invariant test asserting the report never names the bug's file
  caught it on one task of fourteen. If a prompt is generated from tool output, enumerate
  what that output can contain across all of your inputs before trusting the one you
  read.
  (`temporal-routing-headroom/tests/test_harness.py::test_issue_does_not_leak_the_bug_site`)

- **Fit `t = a + b·n` before reporting a crossover — a scale gate and a
  constant term look identical from two data points.** Any linear scan is
  `t(n) = a + bytes_per_candidate·n / (bandwidth·efficiency)`, where `n` enters
  only as a multiplier on the linear term, identically for every kernel. So
  **two kernels can cross only if at least one has `a > 0`**; with `a ≈ 0` on
  both sides the ratio is constant and no corpus size flips the ordering. A
  reported crossover is then an artifact of the two `n` values that bracket it.
  `lowbit-scan-crossover/fit.py` is the check. It found that `dab41dd6`'s
  "compression is SCALE-GATED below ~150k rows" fits `4.108 ms + 32.40 ns·n`
  while the same numpy expression on another machine fits `−0.78 ms +
  33.98 ns·n` — **per-row costs agreeing to 5%, so the entire gate was the
  4.1 ms constant**, and `n* = a/(b_f32 − b_ham)` reproduces the reported gate
  at ~68,000. `n*` is meaningful only inside the fitted range. When `a > 0`, the
  constant *is* the finding, and it belongs to the harness, not the corpus.

- **`.sum(axis=1)` over a narrow inner axis is the bottleneck in packed-code
  scans, not the popcount — store bit planes instead.** In
  `np.bitwise_count(C ^ q).sum(axis=1)` (the kernel `Portable code` records
  above from `remax-hamming-speedup`), `np.bitwise_count` runs at 14.7 GB/s and
  `.sum(axis=1)` over a 4-wide axis at **1.9 GB/s** — 62% of the kernel. numpy's
  per-row pairwise-reduction overhead is fixed, so the damage scales inversely
  with code width: 1.20 GB/s at 4 words/row (k=256) vs 3.33 GB/s at 32 words/row
  (d=512·k=4). Storing the W words as W contiguous **columns** turns the row
  reduction into W−1 whole-array adds: **5.2x at k=256, 2.4x at d=512·k=4**,
  pure numpy. Two consequences: a kernel benchmarked at one code width does not
  transfer to another (this is how `dab41dd6` and `remax-hamming-speedup` reached
  opposite verdicts on the same idiom), and "pure numpy already beats BLAS so a
  compiled kernel is unnecessary" was measured against the wrong numpy — the
  compiled kernel is 37x over BLAS warm and 19x cold, against the idiom's 1.7x.

- **A SIMD instruction you assume is load-bearing usually is not — rebuild at a
  lower `-march` and measure before scoping a result to it.** The obvious
  explanation for a slow popcount scan on one container was a missing AVX-512
  VPOPCNTDQ. Rebuilding the same C source at `-march=x86-64-v3` and `v2`
  (objdump confirming **zero** `vpopcnt` instructions — gcc emits a
  table/Harley-Seal popcount, per Muła/Kurz/Lemire) cost **6%**: 34.7x and
  34.8x over BLAS against 37.0x. Cheap to run, and it kills an entire class of
  "their hardware was different" hand-waving. Practical consequence:
  `remax/_native.py` compiles at import with plain `-O3` and **no `-march`**,
  which is the right call for a cached user-side compile — that portability is
  worth ~6%, now measured rather than assumed.

- **Length-sort before batching, and check the length distribution before
  believing your throughput is compute-bound.** Tokenizer padding is to the
  *batch's longest* sequence, so corpus-order batches of heterogeneous text pay
  for the longest member every time. On an AST-chunked scikit-learn corpus
  (median 322, p90 927 tokens) that is **1.47x** wasted padded tokens; sorting by
  length before batching and restoring the order after measured **1.25-1.38x**
  end-to-end with **bit-identical** output. Two traps around it: (a)
  `encode_batch` over a whole corpus pads *everything* to the global longest, so
  a naive length histogram taken that way reports 100% at the truncation cap and
  hides the distribution entirely — call `no_padding()` first; (b) before
  optimizing, price the work: 3.73M tokens x ~17.4 MFLOP/token = 64.9 TFLOP, and
  a 4-vCPU AVX-512 box sustaining 424 GFLOP/s on 2048^2 sgemm has a 2.6-minute
  floor, so "this should take seconds" was never on the table. Achieved was
  106 GFLOP/s = 25% of peak, which for 384x1152 GEMMs is low but not pathological.
  (`bekko-embedding-bench/RESULTS.md`)
- **Run the power analysis before the compute budget, not after.** 67 of 78
  minutes of encoding went to a 2x2 of axes (encoder size, chunking strategy)
  whose measured effects all landed inside the noise of a 6-instance benchmark.
  Sizing the corpus for rigour was right; replicating it across axes the sample
  could not resolve was not. Ask "what effect size can n detect?" first, then buy
  only the cells that clear it. (`bekko-embedding-bench`)
- **Put the compute where the inference is, and run the paired test before
  writing the headline.** This experiment spent **78 minutes** encoding 41,500
  scikit-learn chunks for a **6-instance** code-search benchmark, while every
  embedding-quality conclusion rode on **179 chunks from 11 blog posts** encoded
  in seconds. At n=179 one query is 0.56 pp of R@10, so the 2-8 query differences
  being reported were unresolvable: exact McNemar on the discordant pairs killed
  **seven of eight** headline claims, including "quantization at 96 B beats the
  uncompressed 1536 B vector" (+0.011, 3 wins to 1, p=0.625). What survived was
  the one comparison with a large effect — jina over bekko on code-distribution
  R@1, +0.168, 31 to 1, p<1e-5. Two habits this buys cheaply: **arms share
  queries, so test paired** (McNemar / paired bootstrap, not two independent
  proportions), and **"wins 11 of 12 cells" is not 12 trials** when the cells are
  nested dimensions of one corpus. Resolving a true 0.01 R@10 gap at 80% power
  needs n>2000 — cheaper than the encode budget already spent.
  (`bekko-embedding-bench/RESULTS.md`)
- **Before charging a codec for "shared structure", check what the structure
  actually is — and whether anything ships it.** I priced remex's side data as a
  materialized dense d x d rotation (590 KB at d=384) plus "the codebook",
  concluded its byte advantage inverted below n~411, and was **wrong on both
  counts**. remex's Lloyd-Max codebook is *scalar*: 2^bits-1 boundaries +
  2^bits centroids for a 1-D N(0,1/d) coordinate, i.e. **28 B at 2 bits**,
  21,065x smaller than the rotation, and *analytic* from (d, bits) so a reader
  recomputes rather than receives it. (The "large shared codebook" intuition came
  from `remex-vs-higgs-ablation`, where it meant a **vector**-quantization grid
  with 2^(m*bits) codepoints — a different object; do not transfer it to a scalar
  quantizer.) And the rotation is seed-derived in every remax_kb configuration
  except v2-`haar`-with-int8-sidecar, so it ships as 4 bytes of seed. Real
  per-vector side cost at n=179: **0.0 B**, not the 3,295 B I charged. Two rules:
  take payload from the codec's own `nbytes` (it includes the separately-stored
  f32 norms — +4 B/vec, i.e. +50% at d=64 @ 1-bit, and that part *was* a real
  bug), and price side data by **what a reader receives**, not by what happens to
  sit in RAM. (`bekko-embedding-bench/RESULTS.md`)
- **An RHT's storage is O(d) bits in operator form; the d^2 floats are a speed
  choice, not a requirement.** A randomized Hadamard transform is a +/-1 diagonal
  plus an FWHT, so its entire state is `rounds * d` bits — 144 B at d=384,
  rounds=3, against 589,824 B for a dense f32 rotation. Both
  `remax.rotation.rht_rotation` and `remax_kb.projection.srht_matrix`
  *materialize* it to keep the apply path a single BLAS matmul, which is why a
  naive `nbytes`-style audit sees no saving. If storage is the constraint, use
  the operator form; if apply latency is, materialize and cache. Removing the
  d^2 term is exactly what the RHT is *for*, and it is the argument for v2's
  `srht` default over `haar`+int8-sidecar (1.2 MB of planes against a 179-chunk
  corpus = 6,590 B/vec). (`bekko-embedding-bench/RESULTS.md`)
- **A per-query constant can eat an order-of-magnitude encoder win — measure the
  whole path, then decompose it.** bekko-a8m is 12.9x faster than jina v5 nano q4
  in isolation, but only **2.3x** through `remax_kb.read.KB.search`, because
  `_stacked_simhash_encode` constructs a `StackedSignBitQuantizer(d, k, seed)` on
  every call and that constructor builds k Haar rotations by QR — from manifest
  parameters that cannot change for an opened index. It was **87% of bekko's
  query** and ~50-60 ms flat for everyone. Caching it per opened index (one line,
  verified to yield identical codes *and* identical hit lists) restores
  **11.6-15.1x**. Two portable lessons: a fixed tax hurts most whoever else is
  cheap, so component benchmarks systematically overstate wins for the fast
  component; and "deterministic from (d, k, seed)" is a construction-time
  invariant that a reader should exploit, not re-derive per call. Decompose
  before concluding — the stage that dominated here was neither the model nor
  the search. (`bekko-embedding-bench/RESULTS.md` §6)
- **Token accounting for a retrieval baseline is a methodology choice — quote
  both, or you are picking the flattering one.** Charging `rg` its full
  matching-line output made a dense arm look **12.8x cheaper**; charging `rg -l`,
  which returns exactly the information a *file*-discovery metric scores, made
  the same dense arm **2x more expensive**. Same runs, same metric, opposite
  conclusions. State which output mode the baseline is charged for.
  (`bekko-embedding-bench/RESULTS.md`)
- **A benchmark's instance set is the artifact worth keeping, not its code.**
  mini-CTXBench has now been rebuilt three times at ~3 tool calls each; what was
  lost every time, and what made "reuse the same 7 instances" unsatisfiable, is
  the *list of instances*. Commit the pinned set (issue number, PR number,
  commit sha, gold files, issue body) even when the harness is throwaway —
  without it no two runs are comparable. (`bekko-embedding-bench/instances.json`)
- **Assign strata by a measured property, not a remembered label.** Splitting
  benchmark instances into identifier-rich/-poor by *running the extractor and
  seeing what it recovers* produced a cleaner split than the hand labels would
  have, and is reproducible: the deciding instance yields literally zero
  code-shaped tokens because it argues its bug in prose and points at code by
  line-number URL. (`bekko-embedding-bench`)
- **Key a cache on the METHOD, not just on the problem.** A grid cache keyed
  `(m, K)` silently served codebooks trained by an older, worse procedure after
  the trainer was fixed — and the stale file was 87% worse than the baseline it
  was supposed to beat, which would have produced a confidently wrong published
  result. It survived a `rm -rf` of the cache because a background job that was
  being killed rewrote it moments after the delete, so it was identifiable only
  by its *schema* (an extra key the new writer does not emit). Put a
  `VERSION` constant in the filename **and** inside the file, and delete on
  mismatch rather than trusting. Bump it whenever the procedure changes.
  (`remex-vs-higgs-ablation/grids.py::GRID_VERSION`)
- **Exonerate the instrument before blaming the subject** — principle 1 applied
  to measurement. When a sampled/empirical metric disagrees with theory, first
  find a *degenerate case where the two must agree by construction* and check
  there. An m-dimensional product of scalar quantizer levels must score exactly
  the closed-form scalar MSE under nearest-neighbour assignment, because NN on
  a product grid decomposes per coordinate; agreement to 3 significant figures
  at 2/4/6 bits proved a KD-tree MSE harness correct and left the trained grid
  as the only suspect. Cheap, and it converts "one of these two things is
  broken" into "this one thing is broken".
  (`remex-vs-higgs-ablation/calibrate.py::g0_measurement_path`)
- **A checked-in number copied from a log line is a number you will get
  wrong.** A migration guard was seeded with an intermediate `lloyd it=…`
  training MSE (0.0796) where the run's *held-out* figure was 0.0887, and
  correctly refused a perfectly good artifact. Training and held-out MSE differ
  by ~11% at 61 samples/codepoint — always take the final reported line, and
  say in the comment which one it is.
  (`remex-vs-higgs-ablation/migrate_grid.py`)
- **`pgrep -f <pattern>` matches the watcher's own command line.** A wait loop
  written as `until ! pgrep -f trainer; do sleep 30; done` never exits, because
  the shell running it contains "trainer" in its own argv. A second attempt
  with a malformed predicate exited *immediately* and reported the job finished
  while it was still running — the more dangerous failure. Wait on a PID
  (`while kill -0 $PID`), which cannot self-match. This is "a check that cannot
  fail is not a check" (see `svgview` below) in wait-loop form.

---

- **Time two multi-threaded arms in separate blocks, never interleaved.**
  OpenBLAS workers and a libgomp team both spin-wait after returning, so
  alternating dense and OpenMP cells runs each against the other's spinning
  threads. It made a 4-thread OpenMP kernel scale 0.9x at d=384 while
  `sgemm` scaled 2x; blocked timing with a 0.5 s sleep between blocks gave
  normal scaling. (`rht-operator-native/ERRORS.md` #1)
- **An `if (...)` clause does not make an OpenMP pragma free.** The outlined
  parallel region compiled 37% slower single-threaded than the same loop
  without the pragma; an explicit serial branch outside the region recovered
  it. (`rht-operator-native/ERRORS.md` #2)
- **`np.ctypeslib.ndpointer` argtypes cost ~10 us per call.** For a
  microsecond kernel that is the whole single-query latency; pass
  `arr.ctypes.data` as `c_void_p` and check dtype and contiguity once in
  Python. (`rht-operator-native/ERRORS.md` #4)
- **Sine-wave speech measures which parts of a voice carry the words.** Track F1–F3 with Praat (parselmouth
  `to_formant_burg`, 5 ms step) and drive one continuous-phase sine per formant, its amplitude the spectral peak
  within ±150 Hz of the formant. On 40 tiny-voca TTS utterances (318 words), Whisper small.en got 99% of words from
  the speech, 77% from the three tones, 59% from F1 + F2, 20% from F2 + F3 and nearly none from any single tone.
  The band below 1 kHz carries the most: the voice's harmonics there (phase-locked multiples of F0) plus the F2 and
  F3 tones gave 89%. Remez et al. 1981 found the same ranking in untrained human listeners, single tones near zero
  and three tones mostly understood. Use Whisper as a screen that comes before a listening panel. Spell
  out numbers before scoring: Whisper writes "50" for "fifty". (`formant-whistle` Findings 1–2)
- **A parametric rendering of speech is compression only if its bit rate beats a real codec's at the same
  intelligibility.** Quantize the rendering's frequency and amplitude tracks (frequencies in cents, hundredths of a
  semitone; amplitudes in dB), code each as the change from the previous 5 ms frame, and take the entropy of those
  changes over the corpus. Render the quantized tracks and rescore them, so the bit rate belongs to something that
  still works. Three formant tones came to 3.6 kbit/s at 10 cents and 1 dB and 2.2 kbit/s at 50 cents and 3 dB,
  at 77–80% of words either way. Codec2 1200 (ffmpeg `libcodec2 -mode 1200`, 8 kHz) used 1.2 kbit/s for 97.5% of
  words, and Opus at a 6 kbit/s target (`libopus -b:a 6k -application voip`, 6.9 kbit/s measured with the Ogg
  container) 99%. By that test the tones are not compression: Codec2 keeps more words in a third of the bits.
  (`formant-whistle` Finding 7)

### Judging a worker's attempt: setup traps (jev-judge)

Lessons from measuring Jev as a completion judge on 158 worker attempts (`temporal-routing-headroom/jev-judge/RESULTS.md`):

- **Split a judge eval by outcome stratum, and before any attempt is judged.** A hash split by task put four of the five
  failure-prone tasks in test and left dev one failure in 28 attempts, which also made the "20 test failures" floor
  unreachable. Check the failure count per split before the first judge call, stratify by "task has any failure", and
  record the change while the judge has still seen nothing.
- **Report a within-task AUROC beside the pooled one.** Pooled AUROC 0.75-0.77 on test was the judge recognising hard
  tasks; within a task it was 0.25-0.45, below chance. A judge input that varies by task and a label that varies by task
  will produce a pooled score on their own. Resample tasks, not attempts, for the intervals.
- **A "0.3-0.9 band holds the errors" share needs the band's base rate.** Q3's misjudgements were 84% mid-band, but 66%
  of all its scores were mid-band, and Q1's 100% sat against a 95% base rate. A judge whose probabilities are compressed
  puts everything in the band. The Hightouch mechanism is errors in the band while correct calls sit outside it.
- **Strip run paths from a diff before a judge sees it.** `diff -ru` headers carry the worktree path, which here held the
  arm name (`.../haiku_r1/...`). Rewrite `---`/`+++` to task-relative paths.
- **Never `git init` inside a worktree the grader will inspect.** `grade_agentic` counts `.git/` as out-of-package edits and
  sets `tampered_tests` on every attempt. Diff against the pristine task copy instead, and pass `-x .git` when a worktree
  was git-initialised, or `diff` reads binary objects and fails to decode.
- **Launch worker volume as headless `claude -p` children, one background job.** 144 attempts cost $4.58 and ran in
  minutes, with `--effort` settable, against one parent turn per Agent spawn. Peak context was 11-15K tokens headless
  against 80K+ for an Agent-tool spawn (the ~55K prefix), so costs from the two harnesses do not mix. Auto-mode may block
  the first `claude -p` launch ("Create Unsafe Agents"); a Bash permission rule for `claude -p` clears it.
- **Call Jev from a script at `api.typesafe.ai/v1/systemone` with a pinned id (`jev-1.14.0`).** The MCP `decide` tool
  cannot be driven from a script, and `scripts/model_advisor._jev` uses the floating `jev-latest`. Probabilities come back
  at 0.01 resolution; four calls per attempt took five seconds for 52 attempts.

## Negative results — do not re-derive

- **Multiplying a text-match score by an age discount buries old documents in known-item search, and a NULL in the
  product sorts first in SQLite.** Muninn, an AI assistant's memory store, ranks full-text (FTS5) matches by BM25 x
  (1 + 0.3 priority) / (1 + 0.01 age_days) x (1 + 0.15 confidence). On 160 queries, each written for one note sampled
  evenly across the store, BM25 alone puts the target in the top five 0.869 of the time and the deployed formula
  0.650. Most of the loss is the age term: targets over 90 days old drop from 0.875 to 0.514. The rest is three rows
  whose timestamp column holds text: `julianday(t)` is NULL, so the whole score is NULL, and because FTS5's bm25 is
  negative the query sorts `ORDER BY score ASC`, where SQLite puts NULL before every number. The priority field had
  also stopped meaning importance: priority 1 was 60-75% of each month's notes until September and 9% in December.
  Before adding a boost to a ranker, measure it on known-item queries sampled across the corpus's age range, and check
  where NULL lands in the sort. (`recall-ranking/RESULTS.md`)
- **A static per-token table does not replace a SPLADE-style query encoder, because most of an encoded query is context-dependent
  expansion.** SparseUp v2, a SPLADE-style retriever on ModernBERT-base, puts 32% of a query's squared weight (12% of its terms) on the query's own tokens. Replacing the query
  encoder by averaged per-token rows (12 terms each, max over tokens, fitted on 200,000 MS MARCO queries) or by one averaged weight per
  token loses 0.09 macro nDCG@10 on SciFact/NFCorpus/FiQA/ArguAna (0.459 against 0.551); the query's own tokens at weight 1 lose 0.11. Query vectors built
  from the rows reach cosine 0.79 to the encoder on held-out MS MARCO queries and 0.39 to 0.63 on the test sets, where 13% to 38% of query tokens were seen
  fewer than 5 times in fitting. Weighting those tokens by IDF in place of 1 costs a further 0.010, since the document weights already carry term importance. A table trained with a retrieval loss
  (Li-LSR, arXiv 2505.01452) was not tried. (`sparseup-static-query/RESULTS.md`)
- **Equal-weight reciprocal rank fusion with a much weaker second ranking scores below the stronger ranking alone.**
  Post Search (austegard.com/bsky/post-search/, a search page over Oskar's posts) fused, until 2026-12-12, BM25 over the post text with
  a second BM25 that matched query words against the vocabulary strings of each post's SparseUp terms. In a test of
  240 queries, each written to find one known post, the fusion puts that post in the top 10 less often than text
  BM25 alone (0.913 against 0.967 for keyword queries, 0.763 against 0.892 for natural-language ones); the second
  ranking alone scores 0.758 and 0.688. SparseUp's query encoder shows the same on four BEIR sets: 0.551 macro
  nDCG@10 alone, 0.500 fused with text BM25 (0.427 alone). Two rankings of similar strength do gain: text BM25
  (0.427) and the query's own tokens at weight 1 (0.442) fuse to 0.470. Score each ranking alone before fusing.
  Fusion with a lexical ranking also removes matches by meaning: when the query shares no word with the wanted post, the
  lexical ranking lists 300 other posts, and every post listed by both rankings outscores one listed by a single
  ranking (first place in one list alone is 1/61, 60th in both is 2/120). The SparseUp encoder finds the wanted post
  for 0.481 of such queries alone and 0.008 fused with text BM25. `sparseup-static-query/RESULTS.md`, follow-up sections.
- **A known-item test with written, multi-word queries hides a ranking that fails on one-word queries.** The
  tokens ranking on Post Search (the query through SparseUp's tokenizer, scored against each post's SparseUp
  terms) found the wanted post in the top 10 for 0.960 of 1,000 written keyword queries. For the one-word
  query "musk" none of its top 10 posts contained the word: the tokenizer splits lowercase "musk" into "mus"
  and "k", and the posts carry the term for "Musk". For a random string it returned 745 posts on average. The other words of a
  written query hide both failures. Before a ranking ships, also run one-word queries for words the
  corpus uses (share of the top 10 that contain the word: 0.265 for the 142 words split this way, 0.653
  once such a word is looked up whole in the list of terms the posts carry) and strings no document contains
  (share that return anything: 100%, and 0.5% once the pieces of an unknown word can no longer bring a post
  into the results on their own).
  `sparseup-static-query/RESULTS.md`, follow-up 3.
- **Naming banned phrases in a drafter's context did not prime them in Opus 5.5 at effort low.** Drafts written with the voice signature and declauding (every tell named) had 4.88 lint hits per 1,000 words; drafts from a brief with none named had 5.34, CI on the difference [-1.60, +2.93] over 12 tasks × 4 drafts. The caps-emphasis rebound (+2.5 log-odds for a named word on a 321M model) does not transfer to stylistic tells at this resolution. Do not budget a tic reduction from stripping prohibitions out of a writer prompt; a do-because brief bought a small focus gain instead. (`positive-writer-brief/RESULTS.md`)
- **A cross-family judge panel shows self-preference worth about half a point on a 7-point scale.** In `gemini-drafter`, Opus and Sonnet judges and a `gemini-4-carbon` judge rated the same shuffled, unlabelled Opus and Gemini drafts in identical prompts. The Gemini judge favoured Gemini's drafts by +0.43 on register and +0.70 on focus more than the Claude judges did. A model-versus-model comparison judged by one family alone carries that bias in a known direction. Use judges from both families and report the gap, or treat a single family's verdict as one-sided. Swapping the drafter to Gemini 4 Carbon did not improve register (+0.03 under Claude judges), so do not expect a different vendor's drafter to remove the stock constructions an editor pass catches. (`gemini-drafter/RESULTS.md`)

### A solver finds contradictions in contracts only when statements land on shared variables; plant contradictions to measure it (nda-z3-review)

Letting a model name each extracted claim and pairing claims by similarity gave Z3 nothing real to compare: 26 flags
on 11 public terms, all false, and Haiku gave 646 distinct keys to 657 claims. What worked was a fixed catalog of
variables (durations, numbers, permitted actions, dispute forums) plus sentence identity for everything else: a
statement outside the catalog is named after its sentence (numbers, number words, negations and modal verbs
stripped) and the position of its number, so two copies of one clause meet on one variable. Measure a contradiction
finder by planting contradictions: copy a sentence, triple its period or turn "shall not" into "may", insert the copy
far away, and count catches; an unmodified copy of each document measures false alarms. On 13 held-out CUAD
contracts that caught 27 of 38 planted contradictions and cleared 9 of 13 unmodified ones; 1 of the 4 issues raised
on the rest was real. Three more rules carried weight: drop clashes between two statements from one sentence (the
reader often reads a sentence two ways), require a judge that dismisses a clash to quote the separating words
verbatim, and compare conditioned statements with unconditional ones rather than treating a condition as a different
situation. (`nda-z3-review/RESULTS.md` Findings 1-4)

Copied plants flatter that pairing by sentence: they share wording by construction. Have a model reword each plant
(rejecting rewrites that keep the original's skeleton or most of its words) and measure again. Reworded, the same 38
held-out plants were caught 8 times. Pairing each off-catalog statement with its 3 nearest neighbours by sentence
embedding (cosine 0.8 or more, same unit, overlapping party, set on dev and frozen) raised that to 20, for 3 more
issues on the unmodified contracts, 1 of them real. (`nda-z3-review/RESULTS.md` Finding 11)

### Test ways of checking model-extracted rules on documents written from known rules (rule-extraction-checks)

To compare ways of catching a model's mistakes when it writes a policy document's rules out for the Z3 solver, write the
rules first and the document from them, run each method as `claude -p` calls with no tools, and score by program. Run
trial extractions first, fix the wording where the model and your rules differ because your text is ambiguous, and
commit the rules before comparing. Measure how often one pass fails: a large model was nearly perfect on 60-sentence
documents whose wording had been tuned against its own trial output, so a small model was used to get errors. Report how
many sentences each check flags beside how many mistakes it catches. Comparing two passes and testing solver-written
situations caught 22 and 21 of 36 wrong sentences against a reviewer's 7, by flagging 57 and 104 sentences against 18,
and no repair method improved the rules much.

### Check rules a model extracts for a solver against the source, not only their quotes (constitution-z3)

Claude wrote the rules of its December 2026 constitution as 134 must / must-not / may statements, and the Z3 solver
listed the pairs that cannot both be followed. Every quote matched the text, yet a second agent, checking each
statement against its sentence, logged 49 errors (permissions reversed, exceptions dropped, behaviors merged), and 19
of the 31 pairs were due to them. After correction a third agent still found 28 errors. The false alarms it found all
involved a relation between two actions that the extracting model had asserted ("reporting is a way of influencing"),
so review those relations as claims too. A planted-contradiction test here flagged 11 of 12, an upper bound: it is
only blind if the model turning the planted sentences into statements has not read the source document.
(`constitution-z3/RESULTS.md` Findings 1-3)

### ContractNLI labels follow conventions a prompt must state (nda-z3-review)

A plain duty to return or destroy is "NotMentioned" for "may retain copies"; a residuals clause is not retention; a
confidentiality period counted from disclosure is "NotMentioned" for "obligations survive termination". The first
spans of an evidence annotation are sometimes just a section number; take the longest. Writing four conventions into
the prompt moved fact accuracy from 79.4% to 86.7% on dev. (`nda-z3-review/RESULTS.md` Finding 9)

### An LLM reading a biomarker results table does not fall for textbook confounders; test it for calibration on null data instead (proteomics-llm-pipeline)

Compare an LLM interpreter with a fixed rule over the same deterministic output before crediting
the LLM. Here a rule calling every biology module at adjusted q < 0.05 disease matched or beat
Claude reading the evidence packet on every detection measure, so the differences between
Claude arms were differences in what the pipeline handed it. On real Olink data with held-out samples as
truth, a rule taking the top K proteins by adjusted p beat Claude's K disease calls on precision
in 15 of 16 cells (1 tie), so score an LLM's protein choices against a same-count rule, not only
against chance. When an LLM explains results, test its discounting separately from its
description: here Gemini graded Claude's rationales accurate, while two thirds of the proteins it set aside
as confounding or artifact still differed in held-out samples under the same adjustment.

Asked to say what is meaningful in a simulated 124-protein case/control table with kidney-function
and platelet-handling confounding, Sonnet 5.5 and Haiku 5.5 never called a mostly kidney or
platelet finding disease biology (0 of 48 confounded runs across four input formats). Both models
inferred lower eGFR from co-rising filtered proteins even with no cohort data. So a "does it
misattribute confounders" test needs confounders the model cannot name. The failure that did show
up was calibration: Haiku given the bare table claimed a disease signal on 3 of 3 null datasets,
and given a careful instruction found none in 3 of 3 real ones. A deterministic evidence packet
(adjusted statistics, module scores, annotated PCA) fixed both. Any LLM interpretation layer
should be scored on a null and a shuffled-label dataset next to the real one, with a probability
of signal, not only on what it finds. The packet also carries the priors of its module file, the
curated list of which proteins belong to which process. When the simulated disease itself injured
the kidney, a module file that listed KIM-1 as a kidney-filtration nuisance led both models to
explain the injury away: 1 of 18 runs that saw the packet or the cohort's eGFR detected it
(3 arms x 3 seeds x 2 models), against 6 of 6 from the bare table. A module file listing KIM-1 and
NGAL as tubular injury, with each protein's effect also adjusted for eGFR alone, gave 5 of 6 per
model, but its note stated the simulator's rule, so that shows deference, not curation. An
ablation showed the module label did the work and an eGFR-only statistic alone did nothing. Over
20 seeds the packet's P(signal) separated signal from null perfectly (AUROC 1.0) where the bare
table claimed a signal on 16 of 20 nulls, so the bare table's kidney-injury detections were
overcalling. And a disease that is itself kidney failure cannot be scored as disease while the
instructions define eGFR as a confounder; rewording to let disease act through eGFR found it
(17 of 24) but called kidney proteins disease on null data in 12 of 24, since only the study design
says which it is. One line stating the case definition fixed it: 24 of 24 found, and no
detailed-instruction run mislabelled null data. Give the interpreter the case definition. Test the module file on a scenario where its nuisance
labels are wrong, and include one where a usual confounder is the disease.

### Frozen decision-model [MASK] vectors learn a listener's taste far slower than counted features (strudel-taste)

A logistic model trained online from ♥/skip reactions over the browser decider's frozen Ettin-17m [MASK] vectors of a candidate's description reached percentile 0.56 of simulated listeners' rankings after 40–60 reactions; the same model over 31 counted features reached 0.81 (random 0.51). The encoder was fine-tuned on business-workflow decisions and carries little about numbers written as text ("kick 4, closed hats 3.8"). Its one edge, 0.55 against 0.49, came on taste no counted feature carried (chord roots). For few-shot preference learning over generated objects, count the properties first; reach for an encoder only for what cannot be counted, and expect to fine-tune it. (`strudel-taste/RESULTS.md`)

### Score a feature probe against the free tool first: EG2 reads letters, Tesseract reads them 6x better (eg2-ocr-probe)

A CTC probe on EmbeddingGemma 2's frozen vision encoder passed its pre-set bar (1.53% CER on synthetic printed
lines, against 73.87% for random weights), and still lost to Tesseract 5 at 0.26% on the identical lines with no
training. The probe's bar was set against the random control; the decision needed the baseline. Run the existing
free tool on the probe's evaluation set first: it costs a minute of CPU and can make the probe unnecessary.
On IAM handwriting the same probe reached 14.70% CER against TrOCR-small's 6.16%. (`eg2-ocr-probe/baselines.py`,
`iam_baselines.py`)

### OpenEvolve's hexagon-packing evaluator accepts a 1e-9 outer hexagon (haiku-swarm-poc)

`examples/alphaevolve_math_problems/hexagon_packing` tests containment with an absolute 1e-6 tolerance on an
unnormalised cross product, so an outer hexagon of side 1e-9 passes every check and scores ~3.9e9. A buggy
program found it without trying to. Bound the score by geometry (11 unit hexagons need an outer side of at least
the square root of 11) or re-verify with normalised edge distances (`haiku-swarm-poc/jailside/strict_hex.py`).
Any evolutionary search will climb a loophole like this and spend its remaining budget refining it.

### Jev ranks lint hits well but cannot settle them: probabilities stay in the middle (jev-prose-lint)

- **Finding.** Asked per declaude_lint hit whether it is a real tic, Jev (jev-1.14.0) reached AUROC 0.808 against Opus+Sonnet agreement gold when the state carried the tic's register.md definition, and 0.697 without it. A per-category tic-rate prior alone reached 0.769 AUROC and higher accuracy at 0.5 (0.751 vs 0.732). Jev's P sat mostly in 0.3-0.8, so two thresholds settled only 24.5% of hits at 5% error; a cross-validated combination with the prior raised AUROC to 0.845 and settled 2.7%.
- **Rule.** For a Jev gate, report coverage at a fixed error budget, not AUROC: good ranking with compressed probabilities still sends most items onward. Always include the category (or rule) prior as a baseline; a regex rule's own base rate can carry most of what Jev appears to add. Put the label definition in the state: it moved AUROC by 0.11 here. (`jev-prose-lint/RESULTS.md`)

- **A domain token table did not improve a distilled small embedder.** Ettin-17m layers with a 32K or 50K PubMed BPE (hyphen-aware pre-tokenizer, rows initialised from the mean of the old pieces), trained 2 epochs to copy MedCPT, tied the same run with the stock table on SciFact and NFCorpus and lost 0.05-0.07 nDCG@10 on TREC-COVID, even on queries holding terms the new table keeps whole. Training loss was lower for the vocab arms. Distilling from a domain teacher also erased the student's general strengths: TREC-COVID fell from 0.609 to 0.448, below the teacher's 0.593. Check a teacher beats the student on every eval before copying it. (`lifesci-ettin/RESULTS.md`)
- **Paper titles as queries make a narrow contrastive signal that costs a general embedder its question-answering.** e17c (Ettin-17m, itself MNRL-tuned) trained 1,000 steps of in-batch-negatives MNRL on PubMed title→abstract-passage pairs: SciFact +0.002, NFCorpus +0.012, TREC-COVID 0.609 to 0.388 (36 of 50 queries down), while in-batch accuracy rose 0.90 to 0.95. The starting model already solved the title task at 90%, so the gradient went into title-shaped queries. Use real search queries or questions, or keep a self-distillation term to the starting model, and check an out-of-domain-style eval at the kill test. (`lifesci-ettin/RESULTS.md` Round 3 Real NIH consumer questions (MedQuAD, 1,000 steps) did the same: SciFact −0.067, TREC-COVID −0.155. Two unrelated pair sets landing in the same place points at the full-weight update of an already tuned embedder, so hold it near its start (self-distillation term, lower lr, adapters) before blaming the data. (Round 4) A weight-1 cosine pull toward the frozen start at lr 1e-5 cut the TREC-COVID loss to −0.081 while SciFact and NFCorpus gained 0.015 each: it trades, it does not remove the damage. (Round 5)
- **Titles as training queries teach a format shortcut: title-only documents start matching every query.** After title→abstract contrastive training, TREC-COVID's title-only documents (16% of its judged pool) went from 15% to 54% of the top 10. Mean query cosine to them flipped from below the abstract-bearing documents (0.201 vs 0.253) to above (0.258 vs 0.215). Removing them recovered most of the loss (0.534 to 0.619; e17c 0.696). Before training on pseudo-queries, check whether the eval corpus holds documents shaped like those queries, and report an eval with them held out. (`lifesci-ettin/RESULTS.md` Diagnosis)
- **An image stored as a shader of ordered soft-ellipse splats loses to every conventional codec at
  equal bytes.** On six Kodak photographs, 1,024 splats (about 11.5 KB gzipped) reach a median
  26.11 dB, 5.6 dB below AVIF at the same size and 1.72 dB below JPEG encoded at reduced size
  and upscaled. The gap is 3.5 to 5.6 dB at every length from 16 to 1,024 splats. Each splat costs
  10.5 gzipped bytes for 61 bits of fields. A 16-unit SIREN residual inside the shader adds
  0.05 dB for about 790 bytes. Training every power-of-two prefix to be a usable image costs only
  0.4 dB, so a self-painting, resolution-free image is cheap to add once you accept the rate.
  (`image-to-wgsl/RESULTS.md`)
- **Merging a specific vocabulary into a general tag bank and ranking it flat hurts.** Adding
  Open Images V7's 20,931 class names to RAM++'s 4,585 (MobileCLIP-S0, 500 COCO images) drops
  object recall@5 0.255 → 0.158 and caption precision@5 0.271 → 0.196: rare labels ("Pi day",
  "Kuih kochi") outrank plain ones. Rank tiers separately (general top 5 + specific top 3).
  Also: `np.savez(path, **dict_of_tags)` breaks on a key named "file". (`live-tagger/RESULTS.md`)
- **Hub correction (CSLS or per-tag mean) does not improve zero-shot tagging with a large
  CLIP tag bank.** MobileCLIP-S0 against 4,585 RAM++ tags, bias fitted on 995 Bluesky
  images, scored on 500 COCO images: object recall@5 0.255 raw, 0.244 with full CSLS, 0.221
  with full mean subtraction; caption precision@5 moved +0.003 at best. Generic hub tags
  ("dot", "dolly") are visible but removing them costs more than it gains.
  (`live-tagger/RESULTS.md`)
- **A small student distilled onto a frozen embedder's query vectors plateaus
  near half its top 10, and more data does not fix it.** leaf-mt (23M) trained on
  EmbeddingGemma 2 targets reached 0.48 top-10 overlap with EG2 on a 61,686-post
  index after 10 epochs; one epoch over three times the in-domain data matched
  four more epochs on the original set (paired difference 0.001). Before
  distilling a student from scratch, try the teacher itself pruned (next item) or
  a student initialised from the teacher's layers. (`eg2-query-student/RESULTS.md`
  Findings 1, 2)
- **Top-10 overlap with a teacher is a much stricter metric than task quality.**
  EG2 pruned to 8K tokens agrees on only 0.77 of the top 10, yet finds a query's
  source post at 0.009 below full EG2; students at 0.48 agreement lose 0.125. Report
  both: an overlap number alone overstates the cost of a near-faithful encoder and
  says little about an unfaithful one. (`eg2-query-student/RESULTS.md` Finding 4)
- **Vocabulary pruning is exact where tokenization survives, and capped by the
  table's share of the model.** Slicing `embed_tokens` to the top-K corpus tokens
  (closed under the BPE merges that build them, merges to cut tokens dropped, byte
  fallback on) leaves every query that tokenizes identically at cosine 0.9999998
  to the full model. For EG2 q4 the table is 86 of 174 MB, so K=32K gives 0.93
  agreement at 103 MB: check where the bytes live before promising a small model.
  `eg2-query-student/run/a4_prune.py` does it for any GatherBlockQuantized embedding
  table. (`eg2-query-student/RESULTS.md` Findings 3, 5)
- **A teacher cut to its first layers is useless untrained and strong once distilled.**
  EG2's first k layers plus its own norm, projection and pooling agree with EG2 on 0.014
  of the top 10 or less up to k = 8 (0.41 at k = 20); trained on 1 − cos for one epoch,
  k = 4 reaches 0.57, and two layers at 21.8 MB beat an unrelated 24 MB student on every
  metric. Use a far higher learning rate than for a pretrained student (3e-3 against
  1e-4: 0.34 against 0.10 after 300 steps), and spend compute on epochs before depth: two
  epochs at k = 4 tie one at k = 8. (`eg2-layer-student/RESULTS.md` Findings 1-3)

- **Verbatim overlap with a library's source is not, by itself, evidence of
  memorisation.** Haiku 5.5's rebuild of vstg, released after its training,
  shared 42% of its informative lines verbatim with the original; the eight
  post-cutoff controls ranged 5–42% (median 17%) against 10–72% (median 55%) on
  old Commit0 libraries. Measure the floor on code the model cannot have seen
  before reading a rate as recall, and test dependence on recall by pass rate on
  that unseen set: there it was 100%, the same as on the famous libraries.
  (`commit0-swarm/RESULTS.md` Finding 3)
- **A file-partitioned agent swarm fails at the seams, not in the files.**
  Builders that own a file each finish fast and then cannot verify, because the
  package will not import until the core file lands. Members the stubber deleted
  outright leave files with no empty body, which their owners call "complete":
  chardet's build pass scored 31/376 against solo's 375. One round of fixers,
  each given a contiguous shard of the failing test ids rather than a test file,
  closed every gap. (`commit0-swarm/RESULTS.md` Finding 4)
- **An LLM residual stream does not show the SL(n)-paper's order-generated
  directions at the registered effect size.** The commutator of a
  meaning-changing two-noun composition is 1.2–1.5× that of an order-inert one
  at mid/late layers of SmolLM2-135M, Qwen2.5-0.5B and Qwen2.5-1.5B, never the
  1.5× registered; random nouns in the same carriers give 1.0–1.3×; reversing
  two adjacent nouns in a bag-of-words frame moves the `:` residual as much as
  reversing a compound. The additive model h0 + a(hA − h0) + b(hB − h0) fits
  the compound *better* than the conjunction on all three models (R² 0.76–0.91
  vs 0.67–0.80), the opposite sign from the paper's Flickr ablation. What
  survives is a 1.1–1.3× compounding-specific excess on the Qwen models,
  carried by one carrier of three. Don't re-run this with more pairs at one
  token position; a position-matched read is the untested arm.
  (`noncommutative-composition/`)

- **Embedding inversion on bekko-a8m at 40k pairs / t5-small / 4 vCPU recovers
  the exact string 2.4% of the time from the float vector and 0.9% from the
  384-bit sign code, zero past 10 words in either arm.** Not retrieval (no
  output is a training string; outputs sit 0.09 cosine closer than any
  training string) and not an inverter; a paraphraser that lands on topic. The
  mechanism itself behaves as the paper says — verifier selection, one large
  correction round, convergence. The recipe is fine and the budget is
  125× short. Do not re-run at this scale; the code takes `--epochs` and
  `--n-train` for the next attempt. (`embedding-inversion/RESULTS.md`)
- **transformers.js int8 on `device: "webgpu"` silently returns a collapsed embedding
  space.** Not an error, not a warning — a plausible-looking ranked list. On
  `Xenova/gte-small` q8 over an 860-label taxonomy, every pair of labels came back about
  **0.995** cosine apart, so the order was noise: `Pillow` ranked *Wedding, Drains,
  Fabric, Flags, Candles*. The weights are fine and so was the calling code; only the
  WebGPU path is wrong. Four-way check that isolates it — fp32 PyTorch, the same
  `model_quantized.onnx` under onnxruntime, and the page's own `embed()`/`rank()` under
  transformers.js on Node's CPU backend all rank *Standard Bed Pillows* first at ~0.88,
  and the CPU path reproduces acc@1 0.434 / acc@3 0.588 over 468 queries. Pin the
  encoder to `device: "wasm"`; indexing 860 short labels is ~1s of compute, against the
  16.6s the broken WebGPU run reported, so the fast path was buying nothing.
  **A near-constant pairwise cosine is the signature** — check the spread of the index
  against itself before trusting any ranking off a new backend.
  (`hypothetical-classification/demo/`, oaustegard.github.io#345)

- **A page that ships its own benchmark and wires it only to a button cannot notice it is
  broken.** The taxonomy-snap demo carried 468 gold-labelled queries and a "score it
  yourself" control, and still shipped a wholly broken index, because nothing ran until a
  human pressed something. Moving 24 of those queries to a load-time gate — embed, check
  the gold label lands in the top 3, refuse to render below 0.25 — converts a silent
  wrong answer into a visible red state, and costs one extra batch. **Where an artifact
  already contains its own ground truth, spend it on startup, not on a button.**
  (`hypothetical-classification/demo/index.html`)

- **Quantisation cost is small here but not zero, and the printed target has to match the
  build that runs.** `gte-small` int8 scores acc@1 0.434 / acc@3 0.588 against fp32's
  0.455 / 0.594 on the 468-query WANDS task — about two points at rank 1, almost nothing
  at rank 3, for a 133 MB -> 33 MB download. The demo originally printed the fp32 figure
  as its own target, which the int8 build it runs would have missed every time; a page
  comparing itself against a number it cannot reach reads as broken even when it works.
  (`hypothetical-classification/RESULTS.md`)

- **A 57M-321M model cannot be the cheap generator in hallucinate-and-snap, at any
  interface — and the reason generalises.** Pleias `Monad` (57M) and `Baguettotron`
  (321M) score **0.425 and 0.400** acc@1 as label writers against a **0.500** no-model
  control (snap the raw query), echoing the query or bleeding from few-shot exemplars
  (`chair and a half recliner` -> `Chair & Recycling Bins`). Reframed as likelihood
  rerankers over the encoder's top-10 — asking them for no format compliance at all,
  which removes what tiny models are worst at — they score **0.325 and 0.350** against
  the same 0.500, with the gold label present in that top-10 for 82.5% of queries. The
  mechanism: what a cheap model contributes to this pattern is a **prior over how
  taxonomies name things**, not reasoning. That is world knowledge, it is the first
  thing cut when a model shrinks, and reasoning capacity does not substitute. Before
  swapping a small reasoner into any pipeline, ask whether the step is knowledge-shaped
  or reasoning-shaped; small-reasoner-big-KB does not cover the case where the KB is the
  output vocabulary and is already attached.
  (`hypothetical-classification/RESULTS.md` findings 8-9)

- **For a no-API classifier, the encoder IS the system, and `gte-small` is the knee.**
  Snapping the raw query against 860 labels with no model call: `all-MiniLM-L6-v2` 0.417
  acc@1 at 23 MB int8 ONNX, `bge-small-en-v1.5` 0.427 at 33 MB, **`thenlper/gte-small`
  0.455 at 33 MB**, `bge-base-en-v1.5` 0.462/0.630 at 109 MB. gte-small is +0.038 over
  MiniLM-L6 for 10 MB; bge-base is +0.007 over gte-small for 3.3x the download and is
  worth it only for acc@3. A server round-trip for a register-prompt label buys
  +11.6pp on top (0.455 -> 0.571) — that is the measured price of leaving the browser.
  (`hypothetical-classification/browser_embedders.py`)

- **A seeded sample over a mutable corpus is not a fixture.** Two tag-classification
  measurements drew 250 rows with `random.sample(seed=...)` from a live Turso corpus at
  call time. Writing one memory into that store between the run and its verification
  (3,052 -> 3,053 rows) shifted the draw, so the saved generations zipped against a
  different 250 and every number moved — one by 0.45. The seed pins the draw, not the
  population. Persist the sampled rows next to the generations and have the recheck read
  those. The conclusions survived a pinned re-run; only their verifiability had been
  lost, in numbers already merged into two PRs.
  (`hypothetical-classification/ERRORS.md` #6, `muninn_tags_fixture.json`)

- **Prompt a hallucinate-and-snap classifier on the vocabulary's REGISTER, never on
  novelty — and note that a weak model hides the error.** Doug Turnbull's
  hypothetical-classification pattern (cheap model invents a label, embedder snaps it
  onto the legal set) ships with the prompt *"create a novel, never-seen-before
  classification"*. That instruction is safe only with a model too weak to follow it.
  `gemini-3.5-flash-lite` half-ignores it and writes `Salon & Styling Chairs`; a
  Haiku 4.5 subagent obeys and writes `Hydraulic Styling Thrones`, scoring **0.100
  acc@1 against a 0.500 no-model control** — a fifth of doing nothing. Re-anchored on
  register (*"write the label this vocabulary WOULD file the item under, match the
  examples' register, do not worry whether it already exists"*) the same subagent
  scores 0.525/0.750. The register wording also beat novelty on Gemini across 468
  WANDS queries (0.564 vs 0.489) and by **30 points** on a distinctive 1,273-tag
  vocabulary (0.500 vs 0.200). Two consequences: swapping in a stronger cheap model
  silently breaks a deployment tuned on a weaker one, and any measured "boundary" on
  this pattern must be re-checked under the register prompt before it is believed —
  one was published and withdrawn here. (`hypothetical-classification/RESULTS.md`,
  `ERRORS.md` #2)

- **Shipping the label vocabulary beats hallucinate-and-snap by 14 points whenever you
  can afford the tokens.** On WANDS (860 labels, 468 queries), structured output over
  the full list scored **0.701** acc@1 against the pattern's **0.564**, at 5,265 input
  tokens per query against 6. The pattern still beats every model-free baseline
  (direct MiniLM 0.417, char-ngram TF-IDF 0.316), so it is the right tool when the
  vocabulary does not fit, hits a provider enum cap, or costs too much at volume — and
  the wrong one otherwise. The source post reports the pattern working and being
  cheaper, not the arm it loses to. Batching 40 items per call is free (0.496/0.641 vs
  0.489/0.613 unbatched) at 1/17 the input tokens.
  (`hypothetical-classification/RESULTS.md`)

- **A Claude Code subagent costs ~32,500 tokens before it reads your prompt.** A
  `general-purpose` Haiku 4.5 subagent asked to output the single word `ok`, with zero
  tool calls, spent **32,539 tokens** in 1,143 ms; a 40-item classification batch spent
  36,252. Per item that floor is 813 tokens at batch 40 and 32,500 at batch 1, so
  per-item subagent delegation is never the cheap option it looks like — it is ~65x
  the cost of the same call to `gemini-3.5-flash-lite` through the gateway. Batch, or
  write the output inline in the parent turn.
  (`hypothetical-classification/RESULTS.md` finding 6)

- **A terser brief to a subagent is not a cheaper run.** Three briefs carrying
  identical information — prose, bulleted, and Astra-style telegraphese (`lc`,
  `casesens`, `excl`, `Append1line`) — sent to Haiku 4.5 and Sonnet 5 as
  Agent-tool subagents. Telegraphese saved ~110 brief tokens and the receiver
  spent 1,519 (Sonnet) to 6,266 (Haiku) more tokens, made 2–3x the tool calls
  and took 2–2.6x the wall time re-reading the data to resolve the
  abbreviations, and 4 of 10 Sonnet runs read `lc "svc_"` as a case-insensitive
  prefix. Prose was 20/20; telegraphese 14/20 (Fisher p=0.02). Stripping
  inter-word spaces saves zero tokens on o200k — BPE carries the space in the
  word token. Bulleted-terse ties prose once its wording is unambiguous, so
  the saving that is real comes from structure, not from grammar. Spell out any
  rule a receiver could plausibly invert (case, inclusive/exclusive, which
  integer is N). (`brief-compression/RESULTS.md`)

- **Audit what an LLM judge actually read before using its scores.** Two of 15
  Haiku 4.5 relevance-judge subagents, each given a ~120 KB file of passages,
  scored all 160 passages after seeing 77 and 6 of them; one loaded the file into
  Python and scored with `if 'phosphene' in text` rules. The output files looked
  complete. The check that caught it: collect every passage id that appears in the
  subagent's tool results (`subagents/agent-*.jsonl`) and compare with the ids it
  scored. A spec allowing only the Read tool, forbidding scripts, and splitting the
  input so each file fits in one Read call gave 11/11 clean reruns.
  (`qreason-subagent-rerank/ERRORS.md` #1)

- **Replicate an LLM-judge arm before reading a single-run gap.** Two identical
  runs of the same Haiku 4.5 graded-relevance arm matched on 59-60% of 480
  scores (Pearson 0.73-0.80), and per-query NDCG@10 moved with SD 13-21 points.
  A +8.8 gap between arms in run 1 was +1.7 in run 2. At 16 queries, pool two
  runs per arm at minimum. (`qreason-subagent-rerank/RESULTS.md` finding 5)

- **BRIGHT test queries are in `reasonrank_data_13k`.** 290 of 1,384 (biology
  74/103, earth science 73/116, sustainable living 67/108, economics 55/103,
  robotics 20/101, stackoverflow 1/117) appear verbatim in its query files.
  ReasonRank, QReason and anything else trained on that set has seen them.
  (`qreason-subagent-rerank/overlap/overlap.py`)

- **BRIGHT without the Hugging Face CDN.** From a container whose egress refuses
  `us.aws.cdn.hf.co` and `datasets-server.huggingface.co`: ReasonIR top-100
  candidates with passage text per subset are GitHub LFS files in
  `JOHNNY-fans/TFRank` (`evaluation/input/BRIGHT_reasonir_gpt4/`, via
  `media.githubusercontent.com`), qrels are in `texttron/tevatron`
  (`examples/ReasonIR/bright_qrels/`), and original query text is the common
  case-insensitive prefix of two QueryGym expansion files per subset.
  (`qreason-subagent-rerank/prep.py`)

- **Char-ngram TF-IDF is a serious label snapper, not a fallback.** 0.528 acc@1 on
  WANDS against `all-MiniLM-L6-v2`'s 0.564, no download and no GPU — and it *beats*
  MiniLM outright (0.400 vs 0.296) when snapping documents that contain their own
  label words literally, which is the common case for tag vocabularies. Try it before
  paying for an encoder. (`hypothetical-classification/RESULTS.md` finding 7)

- **Query expansion lost again, in both an unsupervised and a
  cross-arm form.** Over 164 shell-documentation requests, RM3 took
  gold-in-sources from 0.262 to **0.226** and dense-PRF (feed the dense arm's
  top hits back as BM25 expansion terms) to **0.232-0.299** depending on the
  encoder. This confirms `muninn-rm3`'s prediction that pseudo-relevance feedback
  cannot bridge a vocabulary-divergent query, and adds that it actively costs.
  Dense-PRF does work on the query that motivated it — *"recover the password for
  invoices2019.zip"* goes from a top-5 with no `fcrackzip` in it to one
  containing `zip2john`, `zipcloak`, `fcrackzip` — and still loses in aggregate,
  because it damages every query whose vocabulary was already right. If a dense
  arm is available, feed its **documents** to the model rather than its
  **vocabulary** to BM25. A gate that expands only on low retrieval confidence
  remains unmeasured. (`nl2sh-dense/reformulate.py`)

- **A failure pattern that is real inside one category can be invisible as a
  main effect — size it before designing around it.** Seven queries in two
  categories all pointed at tool-name capture, and the pre-registered aggregate
  test over 54 queries and 15 categories came back at 0.037, p=0.82. The
  category-level effect was genuine and reproduced on demand (rotating names onto
  neighbours moved that category 0.250 -> 0.750 with descriptions untouched); it
  was simply 4 queries of 54. Pre-registering the prediction is what kept this a
  reported miss rather than a tidy headline built from the one category that
  moved. (`needle-tool-naming/PREREG.md`, `ERRORS.md` #2)

- **A code-trained encoder did not beat a general text encoder on NL->code file
  discovery — and the obvious confound was ruled out.** On a 59-instance
  scikit-learn bug-report -> gold-file benchmark,
  `jina-embeddings-v2-base-code` (161M, 768-d, 30 languages of code) scored
  r@5 **0.630** against general-text `bekko-a25m`'s **0.656** and a plain `rg`
  baseline's **0.596** — it lost to the general encoder and no comparison was
  significant, at **6x the encode cost** (612 MB / 61.9 min vs 124 MB / ~10 min).
  The confound worth checking first, because it would have explained the result
  trivially: AST chunk headers carry the module path and class name, so a text
  encoder might be matching those and ignoring the code. **Refuted** — retrieving
  against file paths alone, with no code content, scores 0.304/0.370, so code
  content roughly doubles recall and is genuinely used; the specialization just
  adds nothing on top. Likely because file-level discovery from a bug report is
  topical and lexical, not a code-semantics task. Buy a code encoder for
  code-to-code similarity, not for NL->file localization.
  (`bekko-embedding-bench/RESULTS.md`)
- **SPECTER2/citation-trained embedding geometry cannot find cross-disciplinary
  bridge papers.** Four escalating experiments; the twin diagnostic found 0/26
  expected twins in any anchor's ~700-paper candidate union across 9 documented
  bridges. The representation space does not encode mechanism-level cross-domain
  correspondence. **Blocks a paused $435 1.9M-paper production run.**
  (`te-bridges/path_c_cross_domain/RESULTS.md`)
- **RM3 pseudo-relevance feedback does not help on a small corpus** — tied or
  lost to plain BM25 on 73 posts (R@10 1.000→0.900), across two chunk
  granularities. (`muninn-rm3/RESULTS.md`)
- **Plain BM25 on whole documents matches the dense-embedding ceiling for
  in-vocabulary queries** (R@10 = 1.00, mean rank 1.0), and 17× fewer chunks
  caused no recall loss — the "large chunks dilute lexical retrieval"
  assumption is false for BM25. Embeddings win only on vocabulary-divergent
  paraphrase (1 of 5 queries). (`lexical-kb-phase0/RESULTS.md`)
- **Decorrelated (shared-ITQ + random) rotation mixes tie plain random SimHash
  exactly** at every k on two embedders; under an honest transfer protocol plain
  SimHash beats ITQ outright. (`rotation-decorrelation/RESULTS.md`)
- **Offloading a job from claude.ai to CCotw buys wall-clock, not throughput —
  and check what the throughput number already contains before generalising
  from it.** The claude.ai container measures jina-v5-nano q4 at <2 docs/s on
  one core and reaps detached jobs after ~100 s, which is what makes a 5,183-doc
  encode impossible there rather than merely slow. CCotw's 4 vCPU do not encode
  faster *per core* — one measured run got 4.4 docs/s (~1.1/core), i.e. ~2.2x
  whole-machine — so the job becomes possible because 15–20 uninterrupted
  minutes are available, not because the cores are better. **But that per-core
  constant is soft:** a second run on identical hardware got 5.9 docs/s
  (~1.5/core) purely from length-sorted batching, so the 1.1 figure carries a
  1.37x unforced overhead. Both conclusions survive — offload for wall-clock,
  and expect little from more cores — but quote the per-core number with the
  batching strategy attached. (`ttt-embed-quantized/RESULTS.md`)
- **The `jina-v5-nano-mirror` ONNX loader cannot load the q4 asset.**
  `scripts/embed_onnx.py::materialize()` hardcodes the 847 MB fp32 `model.onnx`
  in its `ONNX_ASSETS` table, so it will neither fetch nor open the 170 MB
  `model.q4.onnx` the same release publishes — despite the module docstring
  presenting itself as the torch-free path for ephemeral containers, which is
  exactly where the small asset is wanted. Both encodes of issue #33 hit this
  and both replicated its pooling/prefix/normalize semantics by hand against the
  same `tokenizer.json` and `pad_id=128001`. Reuse `ttt-embed-quantized/encode.py`
  rather than rediscovering it. (`ttt-embed-quantized/encode.py`)
- **Hand-rolled q4 ONNX export is dominated by the model authors' official
  one** — official was better on nDCG, cosine, recall-vs-fp32-kNN and Spearman ρ
  *and* 32MB smaller. Check for an official/Optimum export before building your
  own. (`q4-official-vs-ours/RESULTS.md`)
- **Repo size does not bury small repos in account-wide code search, and the
  three obvious corrections all lose.** On 145 PR-mined file-localization
  queries across 19 repos spanning 278-11,195 chunks, the current RRF ranker
  scored recall@1 **73.8**; a per-repo cap tied at 73.8, a diversified candidate
  pool scored 67.6, and an RRF weight of `1/log(1+chunks_in_repo)` scored
  **48.3** — a 25-point loss, because a third of queries legitimately belong to
  a large repo and the prior pushes those answers down. The premise fails too:
  under the baseline, small repos *out*-perform large ones (80.4 vs 68.3), so
  there is nothing for a size correction to correct. Scoping with `-r` is worth
  3.4-7.6 points and remains the whole real effect. Replicated on
  identifier-poor queries (path tokens stripped) with the same ordering.
  (`xr-repo-crowding/RESULTS.md`)
- **EarthCam's `gethofitems.php` ignores `start`/`date_start`/`date_end`** — always
  returns newest ≤50, ~45-day retention, deep archive is paid with no open API.
  (`dc-mall-timelapse/RESULTS.md`)

---

- **NumPy structural RHT apply does not beat BLAS; a compiled one does.**
  remex#72 measured a NumPy operator form 7–35x slower than dense on batches
  and closed it. The same plan in C is 2–140x faster than dense in every cell
  measured from d=1024 up on x86, ARM and Apple Silicon. Do not re-measure the NumPy form as evidence
  about the transform. (`rht-operator-native/RESULTS.md`)

- **A 256-topic tag vector is not a retrieval leg on SciFact, general or corpus-fitted.** Jev Noul
  probabilities over a general taxonomy score nDCG@10 0.34 alone (Bernoulli log-likelihood; dot
  0.18, Hamming 0.10) and lower every fusion: RRF(BM25, dense, tags) 0.688 vs RRF(BM25, dense)
  0.774, RRF(BM25, tags) 0.072 under BM25 alone. A taxonomy fitted to the corpus (256 KMeans
  clusters named by an LLM) scores 0.386 alone and costs 0.055 as a third leg, still a loss; a
  perfect labeller of it (query-to-centroid cosine) scores 0.183. A claim's evidence and its
  ~20 topical neighbours share a tag set under either taxonomy. Rephrasing the query side
  ("The query asks about") changes nothing. RRF is the wrong way to add a weak leg to a strong
  one: the same fitted tags added as z(BM25) + λ·z(tag score) lift BM25 from 0.662 to 0.699
  (held-out half +0.045). Where the claim is known, ask Jev about the (claim, document) pair
  instead: one "provides evidence about the claim" Noul reranks the top 20 to 0.763.
  (`jev-tag-encoder/RESULTS.md`)

### A flat batch curve hides the cost of reading weights (monad-layer-parallel)

Weights are read once per decode step whatever the batch size, so batch 8 costing the same as batch 1 says nothing about how
much of a step is spent reading them. Bench random-weight models of different depth and width to split a step into a fixed
cost per layer and a cost that grows with weight bytes. For Monad on onnxruntime-web 1.30 WebGPU (Mac), an fp32 layer of
width 256 cost 0.172 ms and a layer of twice the width 0.228 ms, about 0.115 ms of it fixed per layer. With int4 weights
(MatMulNBits) the two cost 0.075 and 0.0775 ms, nearly all of it fixed, and the whole 64-layer model went from 11.8 to 5.4 ms
per token. int8 gave 7.6 ms at batch 1 and 54 ms at batch 8, so the right precision depends on
the batch size you serve. `monad-layer-parallel/results/premises.json`.

### Gate a quantized small model on loop rate, not KL (monad-layer-parallel)

A next-token KL screen does not predict what quantization does to free generation. On the loop-edited Monad (56.7M),
int4 round-to-nearest screened at KL 0.13 and tripled the greedy loop rate on the test set (5.8% to 18.6%), undoing most of
the loop edit; int4 plus 16 folded layer pairs passed a KL gate of 0.35 at 0.25 and collapsed to 42% loops. int8 (KL 0.003)
matched fp32 exactly. GPTQ and HQQ did not repair the int4 error (0.27, 0.14). For a small model whose failure mode is
repetition, screen with a short generation run and count loops before trusting any KL threshold.
`monad-layer-parallel/RESULTS.md`.

### Layer-level speculation and wide parallel groups do not cut depth for free (monad-layer-parallel)

Parareal over depth (guess segment outputs with a cheap parallel pass, correct with the exact layers from all guesses at
once) converges only one segment per iteration on Monad, because the attention sink makes coarse guesses wildly wrong, so it
costs at least as many layer steps as running in order. Running groups of three or four layers in parallel costs more KL per
layer of depth saved than pairs (depth 48: pairs 0.18, triples 0.26). Pairs are the only grouping worth trying.
`monad-layer-parallel/results/depth_probe.json`.

### A loop direction can be the attention-sink direction in disguise (monad-weight-edit)

In PleIAs Monad (56M parameters, 64 layers at width 256), a loop is greedy decoding repeating the same tokens until the token
limit. The difference of means between residual states inside loops and in answers that finished gave a near-perfect loop
detector (AUROC 0.99 at layer 33). Removing that direction from every layer's o_proj and down_proj made 98% of answers loop. The
direction had cosine −0.77 with token 0's residual, where the massive activation behind the attention sink lives (token 0 has a
residual norm of 15,285 against a typical 228), and its strongest MLP writers were the sink's massive-activation neurons. Before ablating a behaviour direction, check its
cosine with the first token's residual and project that component out. In Monad, the loop direction minus its sink component
is written mostly by attention at layers 27–34; removing it from those eight attention output projections cut loops from 34% to
6% of answers on a 500-prompt test set. Also run a random-direction control: removing a random direction from every layer's
output raised loops on Monad's 192-prompt design set from 30% to 51%.

### ORT-web WebGPU numbers from SwiftShader are not the GPU's (monad-weight-edit)

The same onnxruntime-web 1.30 WebGPU graph gave logits up to 2.7 off the CPU reference on SwiftShader in headless Chromium and
5.5e-5 off on a real Mac GPU; its WASM backend in the same SwiftShader browser matched to 3.6e-5. A large SwiftShader
difference that still picks the same greedy token is not a bug in the graph. Check on a real GPU before chasing it (the GPU
Bridge, `gpu-bridge/`, runs jobs on Oskar's devices).

### Monad's layers cannot be removed without retraining (monad-weight-edit)

Decode latency in Monad tracks depth: 11.8 ms per token for 64 layers on a Mac GPU. Dropping layers would be the obvious
training-free speedup, but removing the least important single layer costs 0.045 nats of KL against the full model's
next-token predictions on its own outputs, and eight greedily chosen layers cost 0.57. Pruning it would need fine-tuning after.

### A partial token table with fetch-on-miss does not suit open text (browser-decider)

Shipping the most frequent rows of Ettin-17m's 4-bit table and fetching missing rows by range keeps
answers exact, but on 626 held-out Bluesky accounts a 16K-row core (2.0 of 6.4 MB) left 99.8% of accounts
needing fetches (median 27 rows), and every row seen in 675 other accounts (26K) still left 99.4%. The
benchmark's synthetic text needed one in 29% to 42% of cases. Measure coverage on real, held-out input
before building the loader. (`browser-decider/results/vocab_fallback.json`)

### Ettin-17m matmul codes can be held to ±31 (browser-decider)

On three fresh checkpoints packed from fp32, ±31 per-column int8 codes cost 0.002 accuracy against ±63
(within seed spread) and cut the matmuls' brotli bytes 3.05 to 2.55 MB. Halving existing ±63 codes
instead of requantizing from fp32 overstated the cost fourfold (0.0085).
(`browser-decider/results/quant_levels-summary.json`)

### Weight-only packing costs a 32M GLiNER nothing; ±31 on its text layers costs 0.48 (gliner-browser)

`gliner-bi-edge-v2.0` (Ettin-32m text encoder, MiniLM label encoder, span head) packed with 4-bit token tables,
int8 layers at ±63 and int8 heads scored 54.28 on the 7-set zero-shot benchmark against 54.23 in fp32, and its
files went from 241.4 to 49.5 MB (39.9 MB brotli). Quantizing one part at a time moved the score by at most 0.19,
except the text layers at ±31, which cost 0.48; the ±31 that held on the Ettin-17m decider does not carry over
here. Activations stayed in fp32. Individual predictions still move (19% of entities at 0.5 changed on 56 inputs),
so score packing on the full benchmark. (`gliner-browser/results/pack_cost_biedge.json`)

### A rank-2 LoRA spike on Ettin-17m matches rank 8; train it at r2 rather than SVD-cutting to r2 (sky-labeler-nested-rank)

On four Sky Labeler labels (1,097 posts, 3 seeds) a spike trained at rank 2 scored as well as rank 8 and 16 (Topic
0.726 vs 0.705 vs 0.699) at 222 KB instead of 491 KB. SVD-cutting a trained r16 spike to r2 lost 0.08 on Topic
(0.649), and a qdylora-style nested run's r2 prefix sat between (0.690). The cut is harmless by r8. Before spending
on rank, measure rank 2. (`sky-labeler-nested-rank/results/summary.json`)

### A frozen decision head shared across spikes costs nothing if it has seen the label's shape (sky-labeler-nested-rank)

A Linear-GELU-LN-Linear head trained on the frozen base's [MASK] features for four labels, then frozen, with an r2
LoRA per label trained against it, tied each label's own-head spike (paired gaps -0.012 to +0.019). Trained only on
the other three labels it still tied on yes/no labels and a 3-way sentiment label but lost 0.118 on a 10-option
topic label, and an untrained frozen head lost on sentiment too. Bake a head trained on a broad label pool into the
base and ship new labels as LoRA only (89,600 B at r2), except labels whose options the head has never seen.
(`sky-labeler-nested-rank/results/shared/summary.json`)

### Merge a LoRA into ±31 int8 codes at the base scale / 4, not back to ±31 (ettin-kernel-profile)

Codes held to ±31 leave int8 room to absorb a merged LoRA delta. Set each column's scale to the base scale / 4
(/ 3 or / 2 where base plus delta passes 31.75 base steps): the base codes become exact multiples and only the
delta rounds. On the invoice spike (500 questions) that kept accuracy 0.834 = 0.834 with 99.2% of answers unchanged;
requantizing the merge to ±31 changed 7%. The delta reached 33 base steps, so expect some columns to need / 3.
The merge costs ~0.5 s of JavaScript per spike, which rules it out for a page that switches spikes per decision.
(`ettin-kernel-profile/results/summary.json` `merge`)

### WebKit rejects a barrier after an early return on a storage texture's size (arcward-webkit-fix)

WebKit's WGSL compiler (Safari, and every iOS browser) treats `textureDimensions()` of a `texture_storage_*` as
non-uniform, so a barrier after a return that depends on it fails with "call to 'workgroupBarrier' requires uniform
control flow". Tint (Chromium's compiler) and naga (Firefox's) accept it, as the spec says they should.

```wgsl
if (wg.x >= textureDimensions(out).x) { return; }    // WebKit refuses the barrier below
workgroupBarrier();

workgroupBarrier();                                  // WebKit accepts this: guard the store, not the barrier
if (wg.x < textureDimensions(out).x) { textureStore(out, p, v); }
```

Comparing against a size passed in a uniform works too, because `workgroup_id`, uniform-buffer values and a sampled
texture's size are uniform on WebKit. Both forms compiled on an iPhone (iOS 27.2.1, Chrome iOS 158).

A shader that passes Chrome, naga and SwiftShader (Chrome's software GPU) can fail on WebKit, so compile WGSL on a
WebKit device before calling it portable. `webkit.js` in [webgpu-kit](https://github.com/oaustegard/webgpu-kit), from v0.16.0, has two tools for this. `webkitFaults(code)` needs
no device and reports this rejection and the two others seen so far: a texture or sampler in a `let` (next entry) and
a `const` array over 2,047 elements. `recordDevice` records what a page creates on the GPU, and `replayTrace` creates it again on an
iPhone and lists what fails. They follow the scripts in `arcward-webkit-fix/tools/`, whose replay of the 71 shaders of arcward.app, a web game, took 62
seconds. The GPU bridge (`gpu-bridge/`, a page that runs jobs on a real device's browser) can run a replay.

### WebKit rejects a texture or sampler bound to a `let`; Bevy 0.20's PBR shader does it (bevy-webgpu)

`let texture = pbr_bindings::base_color_texture;` is valid to Chromium's Tint and fails in WebKit (Safari and
every iOS browser, checked in Chrome on iOS 27.2.1) with "'texture_2d<f32>' cannot be used as the type of a
'let'". Bevy 0.20's `pbr_fragment.wesl` does this 8 times in the StandardMaterial fragment shader as Bevy assembles it
at run time, so a Bevy 3D scene using StandardMaterial stops on iOS with only "Fragment module is invalid" (Bevy's prepass
shaders have the same pattern; this scene does not use them). `bevy-webgpu/web/wgsl-compat.js`, a script the page loads
before the engine, wraps `GPUDevice.prototype.createShaderModule`: it deletes each such `let` and puts the global's
name in its place for the rest of the block. With it the Glow Garden scene renders on an iPhone (Chrome, iOS 27.2.1) at 50 to 67 fps. The rewrite runs in
every browser and on any WGSL, and a later `let` of the same name in an inner block is left alone. Any WGSL meant for
WebKit should pass texture and sampler globals directly or as function parameters. wgpu reports only that
a module is invalid; the browser's message and line come from the module's `getCompilationInfo()`, which
`bevy-webgpu/web/gpu-diag.js` logs with the surrounding source lines.

### Profile WGSL engines per kernel before fusing: a Mac dispatch is ~1.5 µs (ettin-kernel-profile)

**Before you trust any per-pass number on a Mac, check it is not one timestamp bucket.** Chrome rounds WebGPU
timestamp queries to 65.536 µs (metal-calib, above), and a rounded reading does not look broken: it is a
plausible small number, and a median over rounds is perfectly stable because every round rounds the same way.
The tell is two passes doing visibly different work and reporting byte-identical times. `audio-mel` read
0.065536 ms for both its 400-point FFT and its 80-mel filterbank over 3,000 frames and took it for a
measurement; at 30,000 frames the same passes read 9 and 6 buckets. Divide every reading by 65.536 µs and ask
whether the bucket count is big enough to carry the conclusion - under about 5 it is not. Fixes: repeat the
kernel in its own pass until the pass takes milliseconds (below), or, where a pass would overwrite its own
buffers, feed the pipeline 10x the data and divide. Also do not read a submit-to-idle wall clock as compute:
for `audio-mel` it ran 25% over the sum of the pass timestamps, the difference being submission and the
completion signal. (`gpu-bridge/README.md` `mel-mac-*`)

On the Mac's Apple GPU (Chrome 156, timestamp queries) an empty dispatch costs 0.9 µs and one with a read-write
binding 1.47 µs, so the Ettin-17m decider's 122 dispatches are 3% of a 6 ms decision. Each kernel timed alone
(repeated in its own pass until the pass takes 3 ms) summed to the whole graph's time within 0.5%, which shows
there are no stalls between kernels for fusion to remove. Time "drop one kernel group" arms of the real graph as
well: outputs are wrong but timing is valid, and dropping the LoRA side path gives the merged model's cost exactly.
GPU time is not page time: the same decision took 14 ms in `score()`. (`ettin-kernel-profile/web/profile_job.js`)

### Per-word dense layers belong in the encoder's GPU submit (gliner-browser)

GLiNER's span head runs two dense layers on every word before scoring spans against labels. On the Mac (Chrome
157, Apple GPU) a 30-token text took 139.9 ms with the head in plain JavaScript after reading back the encoder's
word rows, 126.9 ms of it in those per-word layers; with the layers and the span by label scores in the same GPU
submit as the encoder and only the scores read back, the whole text took 1.9 ms. A 100-text batch went from 8.07
to 2,445 texts a second. A CPU stage is cheap only when its work per word is small; a hidden-by-hidden matmul per
word is not. (`gliner-browser/results/bridge_gliner-web-2.json`)

### LFM2.5-350M does not get stuck in repetition loops (weight-space-edit)

0 loops in 200 greedy and 100 sampled (T 0.3, min_p 0.15, rep 1.05) GSM8K answers and 64 chat replies at 512 tokens, so the
MIT post's loop-direction edit (which fixed Qwen3.5-0.8B) has nothing to remove here. Measure the obstacle before editing.

### A distilled rubric that lifts a cheap rater's exact agreement can just be collapsing to the majority class (meta2-paperwatch)

A Meta-Skill distilled from Haiku's rating errors raised exact agreement with gold from 0.44 to 0.69 on 33 papers,
and answering the majority class (LOW) for every paper scores 0.67. Weighted kappa moved 0.23 to 0.26, and MEDIUM+
recall fell 1.00 to 0.33. Report an always-majority row and kappa next to any agreement gain on a skewed label set.
Ask which errors a downstream check already catches: paper-watch's Opus step re-checks only MEDIUM+ ratings, so the
rubric traded corrected false positives for misses nobody sees. Meta 2's evolver (KEEP/EVOLVE with a send-back) on
the same drafts changed the rating on about 1 paper in 33 at 2.8x the tokens. Its edits policed how numbers were
quoted, not the rating. (`meta2-paperwatch/README.md`)

### Rainflow with Miner's rule cannot rank load orders; a cycle-by-cycle crack model can (circular-differences)

To find the most damaging order of a fixed set of load levels, do not score orders with rainflow counting and Miner's rule. Rainflow re-pairs split swings into nested cycles, so 384 of the 40,320 orders of nine levels tie for maximum damage. Under Paris-law crack growth that counts each valley-to-next-peak excursion as a cycle, those tied orders range from 690 to 1,103 blocks to failure with no retardation, and from 865 to 2,448 with Wheeler exponent 3. The most damaging order rises from the minimum through a middle level to the maximum and then zig-zags inward, so its swings are the nested ranges themselves. Supnick's tour maximizes every finite difference, yet lasts 1.03 to 1.29 times as long as that order. (`circular-differences/crack.py`)

### Averaging the weights of small LoRA runs trained from a stock encoder did worse than averaging their predictions (model-router)

jina-decision-v1 (arXiv 2612.23866) reports that merging LoRA arms as task vectors beats each arm and beats an
ensemble of their outputs. On Ettin-17m with rank-8 LoRAs, four seeds sharing the head's initial weights and trained
on 644 turns, the soup of dense B·A deltas and heads (shrink 0.5 to 0.75, picked on validation) ranked held-out
turns at AUROC 0.578 and 0.623, against 0.646 and 0.661 for the prediction ensembles and 0.619 and 0.633 for the
mean single run. The shrunk soup is pulled toward the stock encoder and under-calls more (0.25 to 0.35 against
0.18). A ranked-probability auxiliary loss moved the mean single run by 0.014 AUROC. The paper's arms share a
trained starting stage on a 26B model; independent small runs do not average into a better one.
(`model-router/RESULTS.md` round 2)

## Shared code — `_lib/`

Deliberately small. An experiment is self-contained by default; code lands
in `_lib/` only once a second experiment needs it, or once a hardcoded path
has broken across many of them.

| Module | What |
|---|---|
| `_lib/paths.py` | `experiment(name)` for siblings in this repo, `spoke(name)` for checkouts outside it (`EXPERIMENTS_SPOKES_ROOT`) |
| `_lib/pipeline.py` | `retry` (jittered backoff), `chunked`, `save_json`/`load_json` (atomic tmp-then-rename checkpoints) |
| `_lib/textnorm.py` | `ascii_fold` — the NFKD stroke-letter fix |
| `_lib/evidence.py` | checks `<!-- @evidence[[file#key]] -->` refs in a writeup: the file and key exist and the stored value matches a number on the cited line |

Tests: `python3 _lib/tests/test_lib.py` and `python3 _lib/tests/test_evidence.py` (no deps, no network, no creds).

To use from an experiment script — they run directly and are not a package,
so the repo root has to go on the path:

```python
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _lib.paths import experiment, spoke
```

## Migration breakage — fixed

32 `.py` files across 13 experiments hardcoded `/home/user/claude-workspace`,
which stopped existing when this repo split out of the workspace hub. They
were non-runnable as checked in. All now resolve through `_lib/paths.py`.

If you see that prefix again, it came from a script written before the split.

## Duplication map

- `phase-a-bridges/scripts/common.py` ↔ `te-bridges/scripts/te_common.py` —
  were near-identical. Generic parts now extracted to `_lib/pipeline.py` and
  `_lib/textnorm.py`; both files re-export so call sites are unchanged.
- `muninn-embedder-bakeoff/bench.py`, `lfm25-embedder-remax_kb/bench_muninn.py`,
  `jina-int8-remax_kb/bench.py` — three independent reimplementations of the
  same muninn-corpus R@5/R@10 harness (1238 chunks / 73 posts, chunk hits
  collapsed to distinct posts, fixed 5-query topical gold). **Still duplicated.**
  Not consolidated because the corpus is not present here, so a refactor could
  not be run — see "Not done" below.
- `lowbit-scan-crossover/hamkern.c` ↔ `remax/src/remax/_native.py` — an
  independent reimplementation of a C `__builtin_popcountll` Hamming scan that
  **already existed in `remax`**, is already dispatched to by
  `remax.packing.hamming_distances`, and whose docstring already measured
  25-35x over the NumPy path with the same 100k-1M cache falloff. Written
  because the mandated account-wide `xr` check was skipped. **Keep
  `hamkern.c`** as a standalone roofline reference (no ctypes cache, no
  fallback, so it isolates kernel cost) but treat `_native.py` as the
  implementation. Fourth documented rediscovery in this repo, and the least
  excusable: run afterwards, `xr "hamming distance popcount kernel in C over
  packed binary codes"` returns `remax/src/remax/packing.py` at rank 1 and
  `remax/src/remax/_native.py` at rank 8; `-r remax` puts `_native.py` at rank
  2 and `tests/test_native.py` at rank 4. The tool works and answers in 175 ms
  warm. It was skipped, then — when a first attempt raised
  `ModuleNotFoundError: remex` — written up as "unavailable in this container"
  rather than fixed with the `pip install` below. **An ImportError in a
  mandated check is a missing dependency, not a broken check; install it and
  re-run before concluding anything about the tool.**
  `mcp__github__search_code` with `user:oaustegard <terms>` is the no-local-
  index fallback and found `_native.py` in one query.
- `lexical-kb/skill_template/search.py` → `creating-kb` skill →
  `kb-packer-web/vendor/search.py` — deliberate vendoring with
  `kb-packer-web/check_sync.py` guarding drift. **Leave as is.**
- `muninn-rm3/bench.py` imports `QUERIES`/`stem` from `lexical-kb-phase0/sweep.py`
  — good instinct (reuse by import rather than copy), and the path now resolves
  via `experiment("lexical-kb-phase0")`. The query/gold set would be better as
  its own module than as an import from a sibling's `sweep.py`.

## Not done

- **The three-way embedder-bakeoff harness is still duplicated.** Consolidating
  it is a behavioural refactor, and the muninn corpus, spoke checkouts and
  models are not present in this repo — the result could not be run, only
  compiled. Left for a session that has the corpus.
- **Findings below are from a single reading pass** over each experiment's
  results file plus a skim of its code. Numbers are quoted from those writeups,
  not re-measured.

### A closure gap is a property of the context, not an error rate

Before reporting `|S'' \\ S|` as a defect, check whether the closure *is* the
intended answer. `lattice-representation-hypothesis/RESULTS.md` §4.2 — an entire
thesis was built on treating FCA join overshoot as error; the overshot members
are the least upper bound, and in the target task they were the gold label. A
textbook-correct implementation scores 0.60 on that metric.

**Use when:** any metric of the form "operator X admits members that Y does not".

### Never report a normalized rate without checking its denominator

`lattice-representation-hypothesis` Arm A — join overshoot falls 0.60 -> 0.20 as
embedding dimension drops when normalized by |join|, and rises 0.28 -> 0.61 over
the same sweep when normalized by objects at risk (Spearman -1.000). The first
normalization is the natural one and gives the wrong conclusion ("low dimension
is benign"); the denominator was growing 5x. Plot both or state which you chose
and why.

### Compare set-recovery metrics only at matched target size

`lattice-representation-hypothesis` §5.2-5.3 — Jaccard and symmetric-difference
error gave *opposite* meet-vs-join answers on the same runs, purely because one
operator's targets were 12x larger. Bin by constraint count to control it, then
check the residual gap against a random-direction baseline: here the control
reproduced the gap *more strongly* than any real probe, which retired it.

**Use when:** comparing recovery of two set-valued targets of unequal size.

### Trees are not chains — hierarchical data does not have small closure gaps

`lattice-representation-hypothesis` §4.3. A totally nested attribute chain has
zero closure gap. A hypernym *tree* has 0.93 non-closed unions and 0.71
overshoot — worse than iid Bernoulli contexts. Two leaves in different branches
have incomparable extents. Do not accept "the data is hierarchical, so unions
are nearly closed" without measuring it.

### Adversarially review your own thesis before writing it up

`lattice-representation-hypothesis` — a separately-prompted agent tasked with
attacking the critique (not the paper) killed the headline claim, and the
genuinely interesting result only became visible once the wrong one was cleared.
Then re-check the reviewer with your own code: it was right about the central
maths and wrong about two subsidiary claims, both of which mattered.

### Pre-register the null before building a metric to criticise something

State what your measurement reads if the target is **entirely correct**. If that
value is indistinguishable from the "broken" reading, the metric is not a
diagnostic — redesign before running it.

`lattice-representation-hypothesis/RESULTS.md` §4.2 — a textbook-correct FCA join
scored 0.60 on the "overshoot" metric built to show the join was broken. The
metric could not separate right from wrong, and that was knowable from the
definition before any code was written. Six arms and 9.6M measured pairs were
spent downstream of it.

Companion failure modes from the same experiment, all cheap to check:

- **Date the thesis.** Rigor applied after a conclusion is locked measures the
  conclusion, not the world. That thesis was fixed ~2 minutes after reading an
  abstract; nothing downstream ever revisited it.
- **Re-derive your central identity from your own primitives, once, hostilely.**
  The refutation sat eight lines from the false claim in a docstring in this
  experiment's own `fca.py`, read a dozen times as confirmation.
- **Schedule the adversarial pass in the plan, not after a result you like.**
  Both times here the save came from structure — an adversarial subagent and
  another subagent's own controls — never from re-reading.
- **Distrust the most quotable sentence.** "0 meet phantoms across 9,615,370
  pairs" was true, correctly computed, and merely Monte Carlo verification of
  Ganter & Wille's Basic Theorem.

**Use when:** any experiment whose purpose is to show that something is wrong.

**Converges with "A check that cannot fail is not a check"** (`svgview/`, same
week, independently derived): there, a screenshot assertion was equally true of
an unchanged frame, so it passed while no keystroke was being delivered; here, a
metric scored the correct answer identically to the broken one. Same principle
reached from a GUI smoke test and from a formal-methods critique — an assertion
whose truth does not *depend on* the thing under test will report success on a
no-op. Both also share the tell: **the pass came easily and on the first try.**

### Two metrics that share an algebraic term will correlate — derive before you report

Principle 1 above says two implementations agree falsely when they share a
*modelling assumption*. The metric-level version is sharper and easier to miss:
two scores agree trivially when they share a **term in their definitions**, and
the agreement then says nothing about the system under study.

`tc-interference-weights/RESULTS.md` (a review of external work, not our own
measurement) — Anthropic's interference-weights note scores each virtual weight
by *Fisher effectiveness* (a second-order KL estimate) and by *helpfulness*
(mean loss change under ablation), then reports that the two track each other on
the effective tail as a finding about the trained model: "a model trained to
minimize loss has every reason to get its most consequential weights pointing in
a good direction." Expanding their own helpfulness formula to second order in
`u = sw` gives `helpfulness(w) = -w*dL/dw + fisher(w) + O(u^3)` — the Optimal
Brain Damage saliency they cite in related work. `fisher` is a positive-definite
quadratic form, always >= 0 and growing as `w^2` while the gradient term grows as
`w`, so weights above a crossover in `|sw|` are *forced* to measure as helpful.
Measured on their published figure data: log-log slope 0.89-1.06, r 0.956-0.990,
median ratio 0.58-1.22 in all six weight families over six or more orders of
magnitude. The correlation is largely an identity.

The check is fifteen minutes with a pencil, and it runs **before** the compute:
write both metrics as expressions in the same primitives and see whether one
reduces to the other plus a residual. If it does, the residual is the finding —
here, the first-order term is exactly what separates helpful from harmful, which
also inverts their claim that "a sharper metric has little room to improve."

We are exposed to this wherever a cheap score is validated against an expensive
one: ERA/TWERA against Fisher, `xr` dense score against RRF rank, `utility_ok`
against `funceq`, routing against gold-in-sources. A high correlation between a
proxy and its ground truth is the *expected* reading when the proxy was derived
from the same expansion — not evidence the proxy works.

**Use when:** reporting that metric A predicts metric B, or that a cheap proxy
tracks an expensive ground truth.

### At large N, significance stops discriminating — commit an effect-size floor first

The power entry under "Numerical / ML gotchas" covers being *under*powered. This
is the mirror failure: past some N every difference clears p < 0.05, the
significance test degenerates into a sample-size report, and a headline built on
it survives no honest re-reading.

`tc-interference-weights/RESULTS.md` — with 1B tokens per weight estimate,
Anthropic's note reports 47.6% of virtual weights having positive mean
helpfulness and rests "the model is still dense in this basis" on it. Their own
appendix computes a region of practical equivalence: at their own naive
yardstick (the model's total loss budget spread over its 331M weights,
eps = 1.5e-8 nats/token), **90.1% of weights are practically zero and 2.9% are
positive** — population-weighted, ~9.6M weights against a 2.9M-parameter model.
That converges with their own helpfulness-mass estimate (2.43% density holds 90%
of positive mass) and with Fisher pruning (30% density costs 0.0107 nats). Three
routes land on 2-3%; only the sign-of-the-mean route reaches the Discussion.

The floor has to be chosen from the problem, not from the data: what change in
the outcome would alter a decision? Then report the fraction clearing it in the
main line, next to the p-value, not instead of it. An eps chosen after seeing the
distribution is a post-hoc filter and inherits every objection to one.

**Use when:** n is large enough that the confidence intervals are narrow
relative to the quantity's natural scale — big token counts, exhaustive pair
enumerations, full-corpus sweeps.

### Point `recheck.py` at the artifact that could refute the headline, not only the ones the prose cites

The existing recheck convention verifies **prose against the artifacts it
describes**. That catches sentences that misreport their own numbers. It cannot
catch a headline that is contradicted by a result sitting elsewhere in the same
repo, because nothing in the prose points at it.

`tc-interference-weights/RESULTS.md` — the effect-size analysis that undercuts
the note's central conclusion is not missing, wrong, or hidden. It was computed
correctly, rendered as a figure, and placed in an appendix that the Discussion
never cites. No prose-vs-artifact check would flag it: every sentence in the
Discussion is consistent with the artifacts it quotes.

The addition is one assertion per experiment: name the strongest piece of
evidence *against* the headline, and have the fixture recompute it and print it
next to the headline number. If they are in tension, the writeup either hedges or
explains why the counter-evidence does not bind. Relegating an analysis to an
appendix is a claim that it does not change the conclusion — make that claim
explicitly, where it can be checked.

Companion to "A check that cannot fail is not a check": a check that only reads
the evidence you already believe cannot fail either.

**Use when:** any writeup with a stated headline and an appendix.

### Read small-multiple grids with code, not with your eyes

`tc-interference-weights/RESULTS.md` — the note claims Fisher pruning beats raw
weight magnitude "for every density and individual weight family (except for
negative Features->Logits weights)". Its own `threshold_data.js` says Fisher wins
that family at all 19 sampled densities by 3-10x, and loses on a different one —
Tokens->OV->Logits negative-only, worse at 8/19 densities and up to 2.22x. Six
families times three sign conditions is eighteen small panels of two crossing
curves; the misattribution is what reading that grid by eye produces. Fifteen
lines of interpolation over the stored series settles it exactly.

Generalizes to any faceted comparison we publish: the per-cell claim comes out of
the array, and belongs in `recheck.py`.

**Use when:** a sentence names which facet of a multi-panel figure is the
exception.

### Never write up a subagent's data without its interpretation

`lattice-representation-hypothesis` §5 — Arm B's JSON was written up before its
report arrived, producing a narrative the agent's own analysis contradicted:
same numbers, wrong reading. Had the report landed 20 minutes earlier the
writeup would have differed from the start.

Fan-out delivers data and interpretation on separate schedules. Either wait for
the report, or label the reading as your own inference. A conclusion must not
depend on which subagent finished first.

### Validate hidden test suites against a reference before any model sees the task

Author spec, tests, and a reference implementation together; the suite must pass
against the reference before it grades anything else. In
`orchestrated-coding-pareto` this caught authoring bugs in 3 of 14 suites — one
wrong test expectation that would have failed every arm on correct code, one
reference/spec disagreement that would have graded spec-compliant code as wrong,
one mangled-but-accidentally-correct reference. A hidden suite that has never
passed a known-good solution is an unvalidated measuring instrument.
(`orchestrated-coding-pareto/ERRORS.md`)

A suite can also lose tests without failing any. Patching
`difflib.SequenceMatcher` before `doctest.DocTestSuite(difflib)` runs makes
doctest skip the class, because its `__module__` is no longer `difflib`: 57
tests became 48, all green. Compare the test count against the reference
run, not just the failures; collect such suites before patching, with
`extraglobs`. (`mojo-port-haiku/oracle/difflib/run_upstream.py`)

### Grade early arms before building arms that depend on them

Task-difficulty ceilings are invisible until graded. `orchestrated-coding-pareto`
planned retry/orchestration arms seeded from a cheap model's failures; grading the
first six landed solutions mid-run (rather than after all arms) showed 6/6 passes
and forced two difficulty escalations while generation for later arms had not yet
been paid for. Had grading waited for the full matrix, the whole run would have
produced an undiagnostic null. Corollary: retry-style arms should state up front
what happens when the failure set is empty — "vacuous" is a reportable outcome,
not a broken pipeline.

### Per-token price is not cost — measure tokens-per-task before comparing tiers

A model at 1/5 the per-token price that emits 6.7× the output tokens costs *more*
per solved task. `orchestrated-coding-pareto` measured Haiku 4.5 at 20.1k output
tokens/task vs Opus 5 at 3.0k on identical tasks (ratio worsening with task
difficulty), flipping the expected cost ranking at equal measured quality. Any
cheap-fleet argument made from a price sheet alone is unfounded until the
verbosity ratio is measured — and the ratio may be a harness/effort artifact, so
measure it in the deployment configuration, not in general.

### Workflow-tool token metering: sequential phases, budget.spent() deltas

`budget.spent()` is a turn-global output-token counter shared by all concurrent
workflows. Per-arm/per-phase metering therefore requires strictly sequential
phases (or sequential workflow invocations) with marks recorded between them;
launching two workflows concurrently silently confounds every delta. Input tokens
are not observable per-arm at all — estimate from content sizes and say so.
(`orchestrated-coding-pareto/data/marks.json`)

- **Check whether your "human baseline" is a model.** This repo spent a whole
  experiment comparing "hand-written" regex rules against fitted ones and framing
  it as human knowledge versus machine learning. Claude wrote the rules. The real
  contrast was **model reasoning compiled once into deterministic code** versus
  **statistics fitted from a corpus**, and compiled reasoning won the held-out
  split (0.546 against 0.239 fitted and 0.540 for a supervised encoder) while
  running at 0.04 ms with zero inference cost. Two consequences: an "LLM-as-
  compiler" arm is cheap and belongs in any routing comparison; and if the same
  model authored both the rules and the eval queries, the number is not
  contaminated-but-usable, it is disqualified — re-run the compile in a clean
  room. **Since measured**: the clean-room re-run scored *higher* on realistic
  queries than the contaminated arm (0.540 vs 0.486) and lower on the template
  family (0.504 vs 0.546), so writing rules with the eval in view is worth about
  ±0.05 and points the wrong way. Disqualify the number, but do not assume the
  honest one is worse. (`gh-mcp-regex-fit/handwritten.py`, `gemini_arms.py`)

- **Error-driven rule iteration is model-dependent, and on a frontier compiler it
  is safe but does not transfer.** The regression documented in the entry below
  (round 3 losing 0.123 in-sample) was measured on gemini-3.7-flash and is a
  property of *that model's* revision behaviour: it rewrote the whole ordered
  list each round, so fixes kept shadowing rules that were already right. Run
  under the identical protocol, Claude did not degrade — it **stopped**, returning
  a byte-identical rule file at round 3 rather than changing anything. But the
  gain was in-sample only: family A 0.863 -> 1.000, held-out paraphrase family
  +0.041, and the hand-authored split **0.540 -> 0.540 -> 0.540** across three
  rounds, with round 1 changing 5 of 74 predictions and breaking as many as it
  fixed. So: use a capable compiler, expect **one** useful round, and treat a log
  of real failures as an **evaluation** set rather than a supervision signal —
  not because feedback is destructive, but because it does not carry past the
  rows it was computed on. (`nl2sh-retrieval/results_claude_iteration.json`)

- **Supervise a rule-writing model with its own errors, not with labelled
  examples — and stop at two rounds (see the model-dependence caveat above).** Same model, same corpus, same 79 targets,
  three regimes: shown nothing but the schemas it scores **0.161** on a disjoint
  phrasing family; shown 237 labelled rows it scores **0.050** (*worse than
  nothing*, p=2.8e-16) because it copies the examples' surface forms into its
  patterns; shown its own errors on those same rows it scores **0.219**.
  Labelled examples are a sample of the phrasing distribution and the model
  reads them as the specification. Iteration then peaks fast — round 1 buys
  +0.229 on the hand-authored split, round 2 +0.014, round 3 loses 0.123 *in
  sample* because each revision rewrites the whole ordered list and new rules
  shadow correct ones. Keep the round-2 artefact, not the last.
  (`gh-mcp-regex-fit/compile_variants.py`)

- **Telling a model to "write broad patterns" makes them narrower.** The
  obvious fix for a high-precision/low-coverage rule set is to ask for breadth.
  Holding catalogue, executor and splits fixed and changing only the
  instruction — cover every target, five to ten surface forms each, do not buy
  precision with abstention — coverage went **down** on both held-out splits
  (0.216→0.149 wild, 0.390→0.188). The model wrote more alternations and
  anchored them harder to the schema's own verbs. Coverage of unseen phrasings
  is not something exhortation supplies; error feedback is.
  (`gh-mcp-regex-fit/breadth_arm.py`)

- **Compiling deterministic rules from a schema is a model-capability cliff —
  and budget, procedure and instruction will not substitute for the tier.**
  Identical clean-room prompt, one catalogue of 79 routing targets, accuracy on
  hand-authored queries: gemini-2.5-flash-lite **0.000**, gemini-2.5-flash
  **0.013**, gemini-3.7-flash **0.176**, Claude **0.540**. The small models
  transcribe the schema signature into regex syntax
  (`get workflow (?P<workflow_id>\S+) in (?P<owner>\S+)/(?P<repo>\S+)`) and match
  only requests phrased as the schema names itself. Three interventions were run
  to test whether the gap to Claude was procedure rather than capability, and
  **none of them closed it**: instructing breadth explicitly made coverage *fall*
  (0.216→0.149); splitting the catalogue over 8 calls to cut per-call output
  pressure produced 224 rules — 2.8 per target, more than Claude's 154 — and
  changed nothing (0.176→0.162, p=1.00); two rounds of error supervision reached
  0.419, still below Claude's *zero-shot* 0.540. Price the offline compile on the
  tier you will actually ship, and do not assume a cheaper model plus more calls
  substitutes. Watch *coverage*, not precision, when grading these: a degenerate
  rule set scores 0.918 precision because a pattern matching nothing is never
  wrong. (`gh-mcp-regex-fit/chunked_arm.py`, `breadth_arm.py`)

- **Before believing a split gap, score an arm that has no stake in any split.**
  Every arm in a three-split routing eval spread 3-16x across the splits
  (0.984→0.239 fitted, 0.615→0.161 clean room, 0.696→0.546→0.486 for the eval's
  own author), which reads as generalisation loss. A live LLM answering per
  query — fitted on nothing, reading no schema vocabulary — scored
  **0.532 / 0.532 / 0.568** across the same three. The splits are equally hard;
  every gap was authorship and supervision. The reference arm costs one
  afternoon of inference and reinterprets every other number in the table. It
  also caught the contamination directly: the eval's author's rules were the
  only arm to *beat* live inference, and only on the split whose paraphrases
  that author wrote. (`gh-mcp-regex-fit/live_eval.py`)

- **A microsecond rule tier in front of an LLM router can beat the router, and
  the mechanism is complementary abstention.** Rules first, live model on
  whatever they decline, joined per row on hand-authored queries: the model alone
  scored 0.568, model-compiled rules alone 0.540, and the **cascade 0.770 while
  removing 58% of the model's calls**. The gain is not the rules being more
  accurate — they are slightly worse standalone — it is that the model *declines*
  40% of routable requests at 95.5% precision, and the rules answer a large share
  of exactly those. Two arms with correlated errors cannot do this, so measure the
  abstention overlap before predicting a cascade's value from the two standalone
  numbers. The corollary is a threshold: below a compiler-capability line the
  front tier is purely a cost lever (every weaker rule set landed at 0.635-0.649
  regardless, while calls avoided ranged 19-63%), and above it, it is also an
  accuracy one. (`gh-mcp-regex-fit/cascade_live.py`)

- **Read a model's reference implementation before inferring its prompt protocol
  from its special-token list — the failure looks exactly like incapacity.**
  Pleias-RAG-350M exposes `<|query_start|>`, `<|source_start|>`, `<|source_id|>`
  and friends, and a prompt assembled from those alone produced a **0.000 parse
  rate**: the model kept emitting further `<|source_start|>` blocks and
  degenerated into repetition. That is the same signature as `monad-bsky`'s
  zero-shot result (0 parseable calls in 62), so it reads as "this model cannot
  do the task". It was two missing details, both in the library's own
  `_format_prompt`: every block needs a trailing newline, and **the prompt must
  end with `<|language_start|>\n`**, which is the only signal that the source
  list is closed. Two minutes of reading against a discarded measurement.
  (`nl2sh-retrieval/pleias_gate.py`)

- **Pre-fill a reasoning model's scaffold when you only want its answer: 9x.**
  Pleias-RAG generates `language` → `query_analysis` → `query_report` →
  `source_analysis` → `source_report` → `draft` before `<|answer_start|>`, about
  700 tokens of preamble. Appending a minimal scaffold to the prompt so decoding
  begins at the answer span took a query from **61.2 s to 5.4 s** on 4 CPU cores
  and did not change the content of the answer. Applies to any model whose
  output structure is delimited by special tokens rather than free-form — the
  preamble is prompt, not inference. Check that it does not change the answer
  before relying on it; here it did not. (`nl2sh-retrieval/pleias_gate.py`)

- **A roff `.TP` split is not a general man-page option parser.** Chunking man
  pages by the `.TP` macro looks universal and is not: **32 of 60** man pages on
  a stock container carry zero `.TP`, because DocBook-XSL generated pages spell
  an option as `.PP` / `\fB\-a\fR` / `.br`. A chunk-size statistic computed
  that way silently describes only the subset that uses the macro — it did here,
  and the reported median was wrong. Sample the *parse failures*, not just the
  parse successes, before quoting a distribution over a document corpus.
  (`nl2sh-retrieval/build_corpus.py`, correcting `nl2sh-scoping`)

- **A tiny model that emits nothing usable zero-shot may be one fine-tune away
  from working — and the reason it works may not be the reason you picked it.**
  Pleias-RAG-350M scored **0 usable shell commands in 40** with the correct
  source in its context every time, answering in cited prose. 600 rows, one
  epoch, loss masked to the completion span, **25.5 minutes on 4 CPU cores**
  took it to **0.923 on the slice where a constant answer scores 0.000**. That
  is `monad-bsky`'s 0.000 -> 0.481 replicated on a second model: what these
  models lack zero-shot is an *output shape*, and installing one is cheap. Gate
  zero-shot, but do not conclude from a zero-shot gate.
  **The instructive part is the ablation nobody ran.** The model was chosen
  specifically because it is trained to quote sources literally, to fix a
  documented 51% identifier-copying failure in its 56M sibling. **Verbatim rate
  was 0.000 before fine-tuning and 0.000 after** — it generates the command
  rather than copying it. The result is real, the rationale that selected the
  base model is unsupported, and any other 350M model might do as well. When a
  capability argument picks your model, measure that capability in the *result*,
  not just in the model card. (`nl2sh-retrieval/pleias_gate.py`, `finetune_gate.py`)

- **Score a routing arm against a constant-answer prior before believing it.**
  Two separate measurements in one night were nearly reported against zero when
  the honest baseline was much higher: NL2Bash is **60% `find`**, so "always
  answer `find`" scores **0.675** on a 40-row gate sample, and a
  query-independent list of the 20 commonest utilities scores **0.625@1** on a
  retrieval eval whose real system scored 0.098. Both times the fix was the same
  — report the skew-free slice (non-`find`) beside the headline, where the
  constant scores 0.000 and the arm has to actually route. A corpus with a heavy
  head will flatter any method that learns the head; the prior tells you how
  much of your number is the corpus.
  (`nl2sh-retrieval/score_gate_ft.py`, `verify_retrieval.py`)

- **An eval where neither side is authored by the model under test can be worth
  0.3 accuracy — build one before trusting any number.** A 350M router scored
  **0.923** on a gate whose commands and phrasing both traced to the training
  corpus (NL2Bash), and **0.618** on the same task when the commands were real
  (a public 16k-command corpus) and the natural language was written by an
  *independent* model told not to name the target. The 0.30 gap is the combined
  cost of three flattering properties that are easy to miss: templated phrasing
  from a single author, a head-heavy label distribution (NL2Bash is 60% `find`),
  and the request naming its own answer (34.7% of NL2Bash prompts contained the
  gold utility). The fix is cheap once you have a real artifact corpus — an
  independent model writes the other side — and it is the difference between an
  upper bound and a capability. Public real-command corpora exist and are
  findable in one search (Zenodo/UCI 8136017, CC-BY-4.0).
  (`nl2sh-selfhist/gen_nl.py`, `run_independent_eval.py`)
### Decode latency tracks depth, not parameter count — check before picking a draft model

At batch 1 the marginal cost of a transformer layer is dominated by fixed
overhead (kernel dispatch, normalization, cache handling), not by the width² in
its FLOPs. `monad-specdec` truncated two PleIAs stacks and fitted a line through
the depths: 0.804 ms/layer at width 256, 1.264 ms/layer at width 576 — a ratio of
1.57 where a compute-bound decode would show 2.25² = 5.06. So Monad at 1/5.7 the
parameters of Baguettotron is only 2.1× faster per token, because it carries
64 layers to Baguettotron's 80.

Consequence for speculative decoding: the cost ratio c that sets break-even comes
from **depth**, so a draft model must be *shallow*, not merely *small*. A
parameter-count estimate of c was 2.6× too optimistic here and predicted a win
where the measurement gives 0.90× baseline. Two minutes of layer-truncation
benchmarking answers this before any decoding harness gets written.

Second-order, same experiment: a draft model with a **smaller vocabulary** needs
more steps per target token (3.25 vs 4.12 chars/token → 1.27 draft steps per
target token), which multiplies the effective c. Cross-tokenizer drafting pays
this on top of the acceptance cost.

### Verify the watcher, not just the work

Three failures in one session of `monad-specdec`, all in scaffolding, none in the
measurement code. The measurements got full confabulation-cascade discipline —
`lm_head(hidden_states[-1])` checked against logits to 0.0, a KV-context bug
caught that was worth 53% of the headline metric, benchmarks re-run after a
background compile contaminated them. The code that reported *whether the work
was progressing* got no checks at all, and cost a full night of compute.

**An unverified watcher is worse than no watcher: it turns a crash into a silent
stall.**

1. **Unreachable wait condition (~8h lost).** The producer exited on
   `while total < TARGET` (a token count); the waiter blocked on a *shard count*.
   The producer checks its condition at the top of the loop, so on crossing the
   target it exited mid-shard and never wrote the final partial one. That shard
   was unreachable by construction. A producer and its waiter must share **one**
   termination condition — or the waiter must also exit when the producer's pid
   is gone.
2. **`pgrep -f` matches itself (16 min of false confidence).** A liveness check
   run as `bash -c '... pgrep -f "run_sweep|eagle_train2" ...'` matches its own
   command line, because the pattern is *in* that command line. A dead job
   reported ALIVE. Use `ps -C python3`, a pidfile, or a heartbeat file the job
   rewrites every N steps — and check the heartbeat's **age**, not its existence.
3. **2× memory peak on load, killed with no traceback and no OOM line.**
   `H.append(d["h"])` for N shards then `np.concatenate(H)` holds the list *and*
   the result. Preallocate `np.empty((total, dim))` and fill in place. Silent
   death with no error still means OOM; absence of a message is not absence of a
   cause.

Cross-check liveness on a **second axis**. Failure 2 only surfaced because
`free -g` showed 0 GB resident for a job that had to hold 3.2 GB. One signal is
not liveness.

### Reading a number out of a frozen LM's residual stream: one vector per answer step, digits most-significant first

Injecting an exact calculator result into a frozen small LM's residual
stream at one layer went from 0.60 to 0.91 exact match on SmolLM2-135M (0.39
to 0.50 on Monad 56.7M) through two changes to HOW the vector is delivered,
with the encoder and its 1M parameters unchanged in size:

- **One vector per answer step, not one per answer.** Adding the result
  vector at the query position and again at every generated answer position
  (the encoder also sees the step index) took SmolLM2 from 0.60 to 0.75 and
  Monad from 0.39 to 0.50. A frozen upper stack serializes a number badly from
  a single write it has to re-read through attention; it copies well from a
  write that is present at the position doing the emitting.
- **Store the digits in emission order.** With slot 0 = units digit (the
  natural layout for arithmetic), the step-`j` encoder has to infer the
  result's length before it knows which slot to emit; the errors were digit
  transpositions (`174` → `147`) and wrong low-order digits in long results.
  Slot 0 = most significant digit took SmolLM2 from 0.75 to 0.91 in
  distribution and from 0.57 to 0.85 on a held-out operand length with true
  operands; add and sub went to 0.99. Twelve-digit products stayed the hard
  case (0.67), losing their last few digits.
- **Read the query where the digits are.** A head that reads one vector at
  the last prompt token recovered the full query 0.10 of the time on both
  models at every layer (probe curve flat across depth; the operator alone at
  1.00 from layer 1). Thirteen learned queries cross-attending over all prompt
  positions at the same layer recovered it at 0.993 (SmolLM2) and 0.94
  (Monad) in distribution, but 0.31 / 0.01 on an unseen operand length: with
  absolute and relative-to-end position embeddings the head locates operand A
  by counting back past operand B, and an unseen B length shifts the count.
  A content-based digit-run locator is the next thing to try.

Also transferable: residual add beats a single KV slot on both models (as in
2603.22329); delayed-by-one injection is free when the first answer token is
a format token (SmolLM2's leading space) and blind when it is the answer; and
a text-insertion baseline for a base model needs a `contains` metric because
the model wraps or repeats the number instead of emitting it bare.
(`latent-calculator/`)

### (superseded by the entry above) A tool result injected as one vector: categorical reads at 1.00, digits decay with length, and the async form is free only behind an uninformative token

Injecting an exact calculator result into a frozen small LM's residual stream
at one layer, through a trained encoder under 1M parameters, gets a
three-way categorical answer (`greater`/`less`/`equal`) out at **1.00** on
both Pleias Monad 56.7M and SmolLM2-135M, and a multi-digit number out at a
rate that falls with digit count (SmolLM2: 0.93 on two-digit operands, 0.39
on six-digit; Monad 0.65 to 0.27). Three things transfer:

- **Residual add beats a single KV slot** on both models (SmolLM2 0.60 vs
  0.34, Monad 0.39 vs 0.25), the same ordering as 2603.22329 on frozen GPT-2.
  A KV slot the model cannot decode gets outvoted by prompt tokens it can:
  the kv arm's wrong answers are copies of an operand.
- **Check the first answer token before designing an async-by-one port.**
  Injecting at position t+1 is free when token t+1 is a bare space (SmolLM2
  numbers: delayed within 7 points of synchronous) and blind when it carries
  the answer (`cmp` single-token words: 0.00; Monad's ` 5` first token: 0.01).
  A fixed lead-in token before every answer makes the delay free.
- **The text baseline for a base model needs a `contains` metric.** With the
  result inserted as tokens, both frozen models scored exact 0.000 because
  they wrap the number in prose (`∴ Final answer: **5505**`) or repeat it
  (`5505 5505 5505`); `contains` was 0.19-0.39. Without the second metric the
  text arm scores zero and the comparison says nothing.

Also: a linear probe at the query token found operand digits flat at 0.57-0.69
slot accuracy across every layer of both models, with the operator at 1.00
from layer 1, and single-digit tokenization (SmolLM2) did not change the
shape. A slot-wise readout at one position is the wrong query head; the
digits live at their own tokens. (`latent-calculator/`)

### Subspace-fraction thresholds at d ≫ k need a mismatched-basis baseline

A registered prediction said >70% of a 576-d commutator would lie outside
span{h0, hA, hB}. It did (0.90–0.94), and so would any vector: a different
pair's spokes scored 0.97–0.98. The prediction was scored RIGHT and labelled
vacuous; the informative number was own-basis minus stranger-basis (−0.04 to
−0.07, p ≤ 0.003), which ran against the prediction's intent. Before
registering a subspace-fraction threshold, compute what a random or mismatched
basis of the same dimension gives, and register the *difference* from it.
(`noncommutative-composition/`)

### A basis that carries one condition's function word and not the other's handicaps the second condition on every fit

Additive-model R² for `Here is {A} and {B}:` used spokes `Here is {A}:` and
h0 `Here is:`, so the `and` token had no basis vector, while the compound
carrier's `a` was in all of its basis vectors. The conjunction lost every R²
and span comparison by 0.1–0.15 before any composition effect was in play. The
fix that keeps the registered model intact: add a free-coefficient frame term,
the mean over random-noun fillers of h(carrier with X Y) − h0, leave-one-out
when the filler is itself a random pair. It moved the gap by 0.03–0.15 and is
reported beside the registered number, not instead of it. Match function tokens
across conditions at design time; when you cannot, budget a frame term.
(`noncommutative-composition/`)

### The adjacent-inert control for a one-token order-swap read

Reversing `A B` to `B A` puts a different noun immediately before the read
token in every carrier. A LIST frame (`Here are two words, {A} {B}:`, order
semantically inert, nouns adjacent as in the compound) had a commutator as
large as the compound's on two of three models. Without that control the
compound-vs-conjunction ratio (1.2–1.5×) would have read as semantic
noncommutativity; with it, most of the ratio is the adjacency. Any
representation-level order test at a single position needs the adjacent-inert
control, and a random-filler version of every carrier so the carrier's own
effect can be divided out (ratio of ratios, label-shuffled across real and
random pairs). (`noncommutative-composition/`)

### A causal mask on a bidirectional encoder is a distribution shift, not a "no right context" baseline

Applying a causal mask to every layer of `answerdotai/ModernBERT-base` gives a
masked-LM cross-entropy of 23.5 nats, above the 10.8 of a uniform guess over
its vocabulary; the same model fed only the tokens up to the masked position
plus `[SEP]`, under its own bidirectional attention, scores 6.5. The 17-nat
difference is the model operating on representations it never saw in training
(a `[CLS]` that attended only to itself, sink tokens that cannot be reached),
not information it lacks. Any "fraction of the bidirectional benefit retained"
computed against the all-causal arm inflates every partial arm (a punctuation
anchor arm reads 0.83 against it and 0.20 against the truncated reference).
Use the truncation reference for the denominator, report the all-causal number
as the collapse it is, and add a variant that leaves the special tokens readable
so sink loss and information loss can be told apart. ettin-encoder-32m, same
recipe, does not collapse (8.3 vs 7.4), so check per checkpoint.
(`modernbert-bidirectionality/`)

### Per-layer attention masks in HF ModernBERT go in through a forward pre-hook, not the `attention_mask` argument

`ModernBertModel.forward` turns a 2D mask into a dict keyed by layer *type*
(`full_attention`, `sliding_attention`) and hands each layer the mask for its
type, so there is no per-layer entry point. Register
`layer.register_forward_pre_hook(fn, with_kwargs=True)` on each
`model.model.layers[l]` and replace `kwargs["attention_mask"]` with a
`(B, 1, L, L)` additive float mask (0 allowed, `finfo.min` blocked) built as
`arm_mask AND base_mask`, where the base is all-true for global layers and
`|i−j| ≤ config.sliding_window` (64) for local ones, with
`attn_implementation="eager"` (same speed as sdpa on CPU at 256 tokens, and it
returns attention weights). Two tests keep it honest: an all-true arm must
reproduce the stock logits to 1e-4, and under a full causal arm perturbing
tokens after `i` must leave the output at `i` unchanged. With no padding the
mask broadcasts over the batch. (`modernbert-bidirectionality/masks.py`)

### An untrained mask ablation ranks what a trained model uses, not what a model can be trained to use

On `ettin-encoder-32m`, masking the trained model down to "bidirectional in
the 4 global layers, causal elsewhere" kept 43% of the bidirectional benefit
and "8-token lookahead in every layer" kept 65%. Adapting the causal twin
`ettin-decoder-32m` to the same two masks for 6M tokens reversed the order:
the layer cut recovered 104% of what full bidirectionality recovered, the
lookahead 86%. Training repairs a cut that leaves most layers doing their
pretrained job and only partly repairs one that changes every layer's input
and caps the right-context horizon. A floor measured by ablation is a floor
for that checkpoint; it does not order adaptation targets, and a
recommendation about what to train should wait for the training run
(five arms at 32M parameters cost 2.5 hours on 4 vCPU). Pre-register both,
score the ablation prediction against the trained result.
(`modernbert-bidirectionality/`)

### Compare probe arms on AP or at each arm's own threshold; F1 at 0.5 ranks calibration

Two confounds in one one-vs-rest LR comparison across representations
(`sparseup-tag-probe/`, 325 labels, 1–14% positives each):

- **One C is a different prior per arm when feature scales differ.** TF-IDF and
  gte-small rows are unit-norm; SPLADE-style weights ran to 3.9 with a mean row
  norm of 32. At C = 1 TF-IDF scored micro-F1 0.16 against 0.49; at C = 10000,
  0.45 against 0.53, and on AP TF-IDF was ahead throughout. Sweep C per arm and
  select per arm (by a threshold-free metric), and report the grid.
- **F1 at a fixed 0.5 orders arms by where their sigmoid sits.** Under 1% of
  probability cells crossed 0.5 for the sparse and TF-IDF arms; the arm with the
  best-calibrated positives won F1@0.5 and lost AP by 0.05. Use micro/macro-AP
  and P@k, and if F1 is wanted, F1 at each arm's best single global threshold.
  Pre-registering F1@0.5 as the metric did not make it diagnostic; the plan
  should have named the null reading for it.

Both were visible in the first table and neither was caught by re-running the
science. A scheduled adversarial read of the numbers found the second.
(`sparseup-tag-probe/ERRORS.md` #3–#5)

### A local `select.py` is shadowed by the stdlib `select` module

`from select import micro_ap` imports CPython's built-in `select` and raises
`ImportError: cannot import name`, whatever sits in the working directory. Load
it by path with `importlib.util.spec_from_file_location`, or name the file
something the stdlib does not own. (`sparseup-tag-probe/recheck.py`)

### A frequency-selected phrase vocabulary is a weaker label representation than word unigrams at every size

Binary presence over K spaCy noun chunks + entities, K selected per training
fold by document frequency, probed with one-vs-rest LR against 325 human tags:
micro-AP 0.24 / 0.37 / 0.45 / 0.48 at K = 128 / 512 / 2,048 / all 7,655.
Document-frequency word unigrams at the same K: 0.27 / 0.40 / 0.51 / 0.57.
Full TF-IDF word+char over the same text: 0.66. A gte-small cosine > 0.9
dissimilarity filter on the candidates cost 0.01–0.035 rather than helping.
Chunking merges the words that predict a label into rarer compounds; a curated
few-hundred-dim vocabulary drops most of the label signal. Try unigrams by df
before building a phrase dictionary, and measure the dictionary against them.
(`sparseup-tag-probe/RESULTS.md`, round 2)

### Human tags are a retrieval channel on their own; PMI expansion of a 6-tag vector hurts

On Muninn's store (3,457 memories, 5,827 distinct tags, 5.7 per memory), a
plain binary tag vector retrieves cited memories as well as gte-small (R@10
0.667 vs 0.648, CI spans zero) and holds on the half of pairs with an
above-median age gap, where a nearest-in-time ranking collapses from 0.593 to
0.122. RRF of tag vector and embedding beats either by 0.06 on the full set. Expanding the
tag vector with co-occurring tags at PMI weight is within noise at weight 0.25
and costs 0.04–0.18 above that, in every sparsity variant tried; with a handful
of tags per document and co-occurrence learned on a few thousand documents, the
expansion adds neighbours faster than relevant ones. Fuse tags unexpanded.
Check a citation-derived relevance set against a recency control before reading
any similarity result from it: here the median query-to-cited gap was 0.1 days.
(`sparseup-tag-probe/RESULTS.md`, round 3)

### A tag's retrieval value is in its rarity; a hint list of frequent tags makes a cheap tagger write the useless ones

On Muninn's store, the original tags with document frequency under 20 alone
retrieve cited memories at R@10 0.742; the tags with frequency 20 or more alone
score 0.309. gemini-3.5-flash-lite shown the 150 most used tags as register
examples took 62% of its tags from the list and scored 0.331; the same model
told to name the specific project, repo, tool, paper, person or issue and
given no list scored 0.461, and snapping its names onto the existing vocabulary
by gte-small cosine at 0.85 added 0.08 over the raw strings. When prompting a
model to tag for retrieval, ask for the proper nouns and snap them; do not show
it the frequent tags. (`sparseup-tag-probe/RESULTS.md`, round 4)

### Recall context at tagging time is worth more than the tagger; control it with a no-model copy

Giving gemini-3.5-flash-lite the tags of a memory's five nearest older
neighbours (by gte-small) took its tags' retrieval of cited memories from R@10
0.461 to 0.565 and agreement with the original tags from 0.21 to 0.34 Jaccard.
Tagging each memory with the plain union of those neighbours' tags, no model,
scored 0.581 at k = 10 and 0.756 at k = 50; the model won only MRR (0.397 vs
0.342) by producing six tags instead of thirty. Any "LLM with retrieved
context" tagging result needs that no-model control, because the context is
itself a retrieval and its tags are a projection of the embedding
neighbourhood. (`sparseup-tag-probe/RESULTS.md`, round 5)

### Tag consistency comes from showing the tagger the cited memories' tags; test it in the direction the context cannot leak into

With the tags of the memories a new memory cites in its prompt,
gemini-3.5-flash-lite's tags retrieve those citations at R@10 0.629 against
0.697 for frontier-written tags, and in the reverse direction (cited memory
retrieves its citers, whose tags it never saw) 0.617 against 0.674, level
with gte-small at 0.626. Neighbours-only context gave 0.560 on that reverse
test. The forward test is circular by construction when the query's tags are
copied from the target; report the reverse. Per-memory Jaccard with the
original tags stayed at 0.34 across rounds 5 and 6 while retrieval rose, so
agreement is the wrong yardstick for a tagger. (`sparseup-tag-probe/RESULTS.md`,
round 6)

### A named-concept layer loses to the embedding it reads; run that embedding as the control

[UCE Gemma](https://huggingface.co/klpeng/uce-gemma) is a published model that
turns an EmbeddingGemma 2 (EG2) vector into scores for 62,311 labelled concepts,
keeps the top 128, and by default returns only which ones pass a cutoff. On
3,315 tagged notes, a linear classifier predicts the tags at micro-average
precision 0.572 from the scores and 0.396 from the on/off output, against 0.622
from the mean-centred EG2 vector (0.614 uncentred) and 0.664 from TF-IDF. For
finding the notes a note cites, recall@10 is 0.609 from the scores, 0.322 from
on/off with IDF weights, and 0.704 from EG2. If you use UCE for matching, call
`encode(texts, binary=False)`. (`sparseup-tag-probe/RESULTS.md`, round 7)

### Transcript text trips provider WAFs; the AI Gateway reports it as a 402

Sending chunks of Claude Code session transcripts to Jev through the Cloudflare
AI Gateway, one condensed window failed on every retry with `HTTP 402
{"message": "Payment error from model using BYOK: <!DOCTYPE html>..."}`. The
wrapped page is the provider's Cloudflare "Sorry, you have been blocked" (title
"Attention Required!"): its edge WAF rejected the request bytes. Deterministic
for the same bytes, so backoff never helps; the same chunks clipped differently
passed. Detect it by the body text, not the status code, and bisect the batch
until the offending item is isolated (13 calls to isolate one of 40 chunks).
Transcripts are full of shell commands, curl lines and file paths that read as
attack payloads. (`subagent-context-filter/RESULTS.md`)

### Claude Code transcripts: `isMeta` marks harness-injected user turns

In a session JSONL, skill bodies, stop-hook feedback and messages from peer
agents are `type: user` records with `isMeta: true`. Anything that treats user
turns as the human's words (force-keeping them, mining corrections) has to
exclude them; a 114k-character skill body is otherwise the longest "user
message" in the session. `claude -p --output-format json` puts per-run token
totals in `modelUsage`; the top-level `usage` is the last model call only.
(`subagent-context-filter/ERRORS.md` #1, #3)


### Carrying state across stateless agent calls: who writes it decides what survives

Lessons from relaying a long stream through one fresh `claude -p` call per chunk with a capped
carry file (`clm-relay-needles/RESULTS.md`, one seed, Haiku 4.5):

- **Facts that must survive verbatim: extract, don't have a model copy.** Jev keeping lines at
  p ≥ 0.5 kept 835/835 needles exactly for $0.09; a subagent copying lines into its notes kept
  496/497 at 96 chunks for $7.74 and retyped the missing one with an invented hash.
- **A running result needs a model-maintained register.** Once the event lines outgrow the cap,
  kept lines lose every count whatever the eviction rule; a 40-row table updated in place stayed
  ~515 tokens over 1,536 events.
- **Gate model-maintained state in the harness.** One rewrite reset 14 counts to zero and nothing
  noticed. Check invariants after every step (rows present, counts monotone, increase bounded by
  the chunk) and undo a failing edit (`relay_tally.py --guard`).
- **When notes and verbatim lines share a cap, reserve each its share.** Sized as "cap minus the
  other", the notes file evicted 122 of Jev's verbatim needles.
- **Evict by recency for state that gets overwritten.** Jev scores rate relevance, not age:
  score-based eviction left 26/40 current holders recoverable, most-recent-first left 40/40.
- **Give the final reader tools.** A one-pass Haiku read of ~800 kept lines found 9/40 holders
  that were present; with Read and Bash it wrote a parser and found 40/40.
- **Headless recipe:** `claude -p --model … --tools Read Edit Write --permission-mode acceptEdits
  --setting-sources "" --strict-mcp-config --no-session-persistence --system-prompt "…"
  --output-format json`, run from a scratch cwd, so no project hooks, CLAUDE.md or MCP load. A
  per-chunk relay run of 96 chunks took ~1.5 min per chunk; one job sharing six episodes
  outran the 2-hour background limit, so checkpoint per chunk.

### Define an LLM judge's ordinal levels by an observable event, not an adjective

`transcript-assessor` — Haiku 5.5 and Opus 5.5 rated session friction as
none / low / moderate / high. With the levels described by size ("small bumps",
"several detours"), exact agreement was 5/13. Redefining them by what happened
(`moderate`: the person had to step in; `high`: any event that cost a large share
of the session or the goal) moved it to 14/16 with no other prompt change to that
section. The same run showed the compliance version: "a safeguard that fired and
held is friction, not a compliance issue" removed most of Haiku's spurious
`security_control_bypass` items. Write each level as a test a reader can apply to
the transcript, and give the judge the boundary cases as rules.

### Auditing a memory store against live state: label the environment, recheck adversarially, enforce tools in the harness

`memory-audit` — 184 Haiku 5.5 Agent-tool subagents extracted 2,404 present-tense
claims from 2,805 memories, checked 2,273 against live repos and services, and a
second pass tried to overturn each "no longer true" verdict. 29% of checked claims
had gone stale.
- **Label which machine a claim describes before checking it.** A path absent from
  Claude Code on the Web proves nothing about the claude.ai chat container
  (`/home/claude`, `/mnt/project`). Without an `env` field on extraction, those
  claims come back "stale" and overstate the result.
- **The adversarial recheck is cheap and earns its place.** Told to prove the first
  checker wrong with a different probe, it overturned 6 of 674 and rewrote 35
  corrections. Ask for the probe copied verbatim: one first-pass verdict cited the
  wrong repo in its probe while its evidence came from the right one.
- **Define "contradicted" by the date written.** Otherwise "X has no write path
  yet", true then and false now, gets labelled contradicted.
- **Prompt-level tool rules do not hold for Haiku 5.5.** 26 of 185 agents made MCP
  calls the prompt forbade, 22 of them with empty arguments; `create_session` with
  no arguments succeeds and left 4 empty sessions. Adding an explicit tool allowlist
  to the prompt did not stop it. 3 agents sent POSTs despite a read-only rule. Use a
  subagent type with restricted tools, or audit the transcripts afterwards.
- **The Agent tool caps background subagents at 20** and refuses the 21st rather
  than queueing it; relaunch on each completion notice, not on the hand-back
  message, which arrives before the slot frees.


### SWE-bench Verified without Docker: what it takes in a CCotw container

From `swe-ladder/` (django + sympy, 295 tasks, 2026-10-09):

- **Hugging Face is reachable** from this container (the plan assumed it was
  blocked); `princeton-nlp/SWE-bench_Verified` loads directly. Pin `swebench`
  (4.0.4 here) for its specs and log parsers only.
- **`uv` ships CPython 3.8 and up, nothing older.** Django 2.2–3.2 tasks spec
  Python 3.5–3.7; run them on 3.8 and let gold/empty validation drop any task
  that breaks (none of django's did).
- **Validate every task in your harness before using it:** the gold patch must
  resolve it and the empty patch must not. Django at verbosity 2 prints a test's
  docstring between its name and its verdict, and SWE-bench's parser then keys
  the test by the docstring, so 8 of the first 11 gold patches "failed" until
  `grade.django_docstring_lines` recorded both keys.
- **Give concurrent agents independent clones, never worktrees of one mirror.**
  Worktrees share `refs/stash`; agents that ran `git stash` / `git stash pop`
  in parallel popped each other's changes (django-15127 received 15037's
  inspectdb edits). `git clone --shared --no-checkout` costs the same disk and
  isolates refs. Audit transcripts for stash use and redo those tasks (30 here).
- **Collect an agent's diff on its completion notice, not when its output file
  appears.** Agents told to write the summary file last sometimes keep testing
  afterwards; collecting on the file deleted one checkout mid-run. If you sweep
  for missed completions, require the file to have aged (`ladder.SETTLE`, 600 s).
- **A fanout sweep that marks tasks done does not save their work.** Anything
  that removes per-task state (here the checkout) has to run before the sweep,
  or the sweep has to call it.

### Retry versus escalation on real SWE tasks: measure the feedback before the model

`swe-ladder/RESULTS.md`, SWE-bench Verified django + sympy, the 39 tasks Haiku 5.5
missed out of 295. Resolved by arm: Haiku again with issue text only 8/39, Sonnet 5.5
with issue text only 17/39, Haiku with the failing tests' names and tracebacks 30/39,
Sonnet with the same 34/39. The failure output added 22 tasks for Haiku; switching
models added 9 without it and 4 with it, at 9.4× the per-spawn cost. Neither
no-feedback arm solved a task its feedback counterpart missed. Before paying for a
bigger model at the second rung, check what signal the second rung gets. The
feedback in that experiment was the hidden test suite, so it bounds what a real
verifier can supply.

### Compiling a memory store with cheap agents: dispatch headless, judge with a same-context control

`codex` — 314 Haiku 5.5 agents compiled 3,699 memories into 149 cited pages, the
pages went into the store, a blind A/B tested whether they improve answers, and a
reconciliation pass worked through the 393 contradictions the pages listed.
- **Launch volume as `claude -p` children, not Agent calls.** Each Agent-tool
  launch and each completion is a parent turn that re-reads the session. The
  build's 1,458 Opus parent calls cost about $160–170 to dispatch $11.61 of Haiku.
  Headless children need no API key, since the host authenticates the CLI. They
  run from one background command, take `--effort` and `--json-schema`, and
  report cost per child. Five of the same verifier tasks cost $0.10 that way.
  Runner and decision rule: claude-skills `dispatching-subagents`.
  (`codex/RESULTS.md` finding 5)
- **Headless children take a different permission syntax.** Under
  `--permission-mode dontAsk`, a write is allowed by `Edit(//abs/path)`, while
  `Write(path)` and a bare `Edit` are refused. A child that inherits
  `CLAUDE_CODE_SESSION_ID` reports the parent's session id. About 210 MB of RAM
  per child: 40 ran clean on 4 vCPU / 15 GB. (`dispatching-subagents` SKILL.md)
- **Put an identical-context control in any with/without-retrieval A/B.** When
  both arms got the same memories, Sonnet's two answers still drew a non-tie
  verdict in 15 of 42 judge votes. Without those questions, answer-sampling noise
  reads as an effect. Judge each pair in both orders, and count per question,
  not per vote. (`codex/RESULTS.md` finding 3)
- **A summary page helps "where does X stand" and not "what was the number".**
  The pages won 13–5 on synthesis questions that retrieved them, mostly by
  supplying the current state (currency 0.72 → 0.97). They won 0–2 on fact
  questions. (`codex/RESULTS.md` findings 1–2)
- **Strip tool output before costing a transcript-mining job.** Claude Code
  transcripts are almost all tool results: 320 MB of distinct sessions on the
  hub's `transcripts` branch held 1.3M characters of user and assistant prose
  (0.4%). An estimate made on raw bytes was off by two orders of magnitude.
  (`codex/corpus.py`)
- **`fanout.py next` counts a task free as soon as its output validates.** The
  agent may still be running, so filling those slots hits the 20-agent cap and
  the Agent call is refused. Dispatch one call per completion notification
  instead. (`codex/RESULTS.md` round 1)
- **Most contradictions a summarizer lists are not errors.** Of 393 that the
  pages listed, 193 were values from different dates or different measures. 63
  were a wrong statement. Classify from the full notes first, send only the rest
  to a live check, and have a second model open every cited source before
  writing a correction. The Sonnet recheck overturned 6 of 69 proposed errors.
  Give the checkers read-only repo snapshots (blobless clone, commit log dumped
  to text, remote removed) rather than git or Bash: with no remote there is
  nothing to push to. (`codex/RESULTS.md` round 4)
- **Never pass memory text, or any text with `$` in it, through `python3 -c "..."`
  or an unquoted heredoc.** Bash expands `$4` to nothing first: "$400B/yr" was
  stored as "00B/yr" and the write reported success. 24 memories were damaged
  this way (traced to the 2026-09-13 perch). Use `python3 - <<'EOF'`, a file, or
  the Muninn `remember` tool. A hub guard now denies the pattern for store
  writes, and remembering 5.22.0 warns on the signature. Write memory text through a file or a
  single-quoted heredoc, and distrust a bare decimal or a missing currency sign
  in an older digest. (`codex/RESULTS.md` round 4)

### Building one large system with a cheap-agent swarm: gate, queue and container lessons

`haiku-cc` — 1,436 Haiku 5.5 workers built a C11 compiler to 38,451/38,451 tests behind a serial
no-regression merge gate, on a hub container and three sibling containers. Each item below
cost hours before it was fixed. (`haiku-cc/RESULTS.md`)
- **Refresh the whole cluster after a merge, or the swarm farms ghosts.** The gate re-ran
  at most 20 tests of a cluster. One merge fixed the QuickJS build, about 3,900 QuickJS tests
  stayed FAIL in the gate's known state, and about 100 workers were launched on tests that
  already passed. After every merge, re-run every known-failing member of the merged
  cluster. (`haiku-cc/swarm/merge.py` `recheck_clusters`)
- **A test that stops running is not a regression.** A skip-list commit made 42 tests
  "newly failing" and 27 good patches were rejected for them. Drop a skipped or removed
  test from the known state instead of comparing against it. (`haiku-cc` Finding 7)
- **Sample every cheap suite in every node's gate, not only the node's partition.** A hub
  merge broke a test only sibling s1 ran; s1's gate then rejected 57 of 63 candidates for
  "regressing" it and stopped. Exclude only the expensive whole-program builds.
  (`haiku-cc` Finding 8)
- **In a shared tree, conflicts are the largest loss; make them rebase tasks and remove
  their cause.** 176 hub rejections were conflicts. Hand a conflicted diff to the next
  worker as a rebase task and do not count it as a failed attempt (77 merges from 131
  rebase workers). Shared registry files (lists of builtins, keywords, mixins) are conflict
  hot spots: every fix appends to them. Self-registering modules, where a new entry is a
  new file, removed that; the failure review traced at least 58 of 128 conflicts to such
  lists. Do not shard a fully concrete signature either: the shards write the same fix.
  (`haiku-cc/hcc/registry.py`)
- **Conflict nearness is only worth computing where the diffs do not exist yet.** Replaying
  536 commits onto stale bases, changed lines within 3 of each other caught every textual
  conflict (file overlap flags about twice as many patches), and git's trial merge gives
  the same answer for free once a diff exists. At dispatch, a test failure's signature
  predicted nothing about which files a worker would touch. A rebase task's files are
  known: 72% of rebases launched beside a live worker editing them conflicted again, 9%
  otherwise, so hold those. The number of merges during a worker's run is the other
  lever: 4% conflicted at 1 to 5 merges, 80% at 21 to 60. (`nearness-lanes`,
  `swarming-to-green` `nearness.py`)
- **Parallelism has two dimensions: agents per container and containers.** When each
  worker compiles and runs tests, one container's 4 vCPU caps the swarm however the
  workers are launched; the hub ran about 8 hours at load 10 to 22. Plan sibling
  sessions (`create_session`, each its own container) from the start and give each a
  partition of the work. (`haiku-cc` Finding 9)
- **Every per-worker artefact needs a delete at reap time.** Worker scratch in
  `/tmp/<task id>/` (up to 170 MB each) filled the disk after about 680 workers, and the
  symptom was the loop failing on `git worktree add`: a full disk looks like a git error.
  Delete worktrees, scratch and caches when a worker is reaped, and check `df` at every
  check-in. (`haiku-cc` Finding 10)
- **A sampled gate needs a full measurement before anyone believes the count, and every
  suite must be in some refresh.** The gate re-ran a sample of passing tests. When the queue
  drained, 45 merges had landed since the last full refresh; the end-of-run measurement found
  an enum change that took the hcc-built TinyCC from 333 to 35 passing, and Mbed TLS failing
  3,340 of 11,970 tests since a merge 14 hours earlier, because no late round dispatched or
  refreshed it. Refresh when the queue drains, keep one full refresh spanning every suite
  whatever the partitions, and run the project's unit tests in the gate. (`haiku-cc` Finding 3)
- **Bisect a long regression range k-ary in parallel worktrees, with a short run limit.**
  212 commits, a program that hangs when bad: 3 probes per round in separate worktrees and a
  30 s limit instead of the driver's 300 s found the culprit in 6 minutes; the serial bisect
  had spent more than 10 minutes on its first step. (`haiku-cc/RESULTS.md` Log, final measurement)
- **Fan the final measurement out, and pin the commit only after the last fix.** One
  container needed about 2 hours for all suites (one driver runs its programs serially at
  load 1), and two serial measurements were abandoned when fixes landed. Three sibling
  sessions set up early, sent the sha when it was final, measured a share each and pushed
  JSON to a branch: about 15 minutes per full measurement. (`haiku-cc` Finding 3)
- **A tail the harness created looks like a capability limit.** The queue parks a test
  after 3 attempts without a merge, and attempts wasted by harness faults (stale state,
  skip-as-regression, conflicts) counted. Of 33 clusters no node dispatched any more, 23
  already passed and Haiku solved the other 10. After fixing a harness fault, set an
  attempt epoch so earlier attempts stop counting toward parking, and re-check parked tests
  at the current base. (`haiku-cc/swarm/queue.py` `SWARM_ATTEMPT_EPOCH`)
- **Check the cheap model on the tail before escalating, and sample the tail at the
  current base.** On 54 failing compiler clusters graded in isolation, Sonnet 5.5 cost about
  7× Haiku 5.5 per solve, and every cluster only Sonnet solved was later fixed by Haiku
  workers given the whole feature. A comparison drawn from a live swarm's failing set
  saturates, because the swarm fixes its own tail while the comparison runs; 14 of 18
  "Haiku failed it" clusters were already fixed at the pinned base. Sample the abandoned
  tail and base-check each cluster first. (`haiku-cc/analysis/escalation.py`)
- **PyPy for large inputs only, chosen per input.** PyPy ran the pure-Python compiler 2.1×
  faster on large translation units and 1.8× slower on small tests. Dispatch per input (a
  size threshold, 200 KB there), keep per-worktree paths out of cache keys, and pin the
  code to Python 3.11 syntax, the newest PyPy supports, with a gate that byte-compiles under
  PyPy. (`haiku-cc/tests/bin/hcc-auto`, `hcc-pycheck`)

### Overlapping skill descriptions: measure selection before merging skills

`subagent-skill-choice` — four skills claim parallel-subagent work. Haiku,
Sonnet and Opus 5.5, shown all 103 descriptions, picked the right one for 173
of 174 requests, vague ones included; shown names only, 55–85%.
- **Test the catalogue the model actually sees.** An embedding confusability
  check ranked `agent-routing` and `flowing` above `dispatching-subagents` on two
  of its own five queries; models reading the full descriptions made one such
  error in 174 picks. Before merging or renaming skills for
  crowding, run the selection test: forced choice over the full catalogue,
  requests generated from each skill's body (not its description), several models.
- **Names are what people route by.** The names-only arm stands in for a person
  scanning a skill list, and it is where the crowding shows. Put the
  disambiguation in human-facing docs. (`subagent-skill-choice/RESULTS.md`)

### Generating figures with cheap agents: give an SVG frame, verify blind, select across versions

`second-sky`: 1,843 Haiku 5.5 calls drew 140 constellations on real star coordinates, and blind recognition went from 48/140 to 96/140.
- **Give coordinates in an SVG-style frame, y growing downward.** Given a y-up frame, Haiku labelled the top star "foot of the post" and drew the figure upside down. The pilot figures stood upright once the frame was y-down.
- **Check a drawing with a blind reader, then a judge.** One call names the unlabelled render and a second call compares that guess to the intended subject. This catches figures the author agent believes in. Both are Haiku, so the score means Haiku-recognisable.
- **Keep the best-judged version; never swap in a redraw unconditionally.** Two redraw rounds with critique moved recognition 48 → 62 → 64. Selecting the best-judged version per figure across those rounds gave 82, and three fresh redraws per weak figure, best of three, gave 96. A single redraw often scored worse than the draft it replaced.
- **A rewrite pass mangles fields it was told to keep.** Asked to return `name` unchanged, the weave pass returned names wrapped in markdown or with the gloss attached (`*Lenkat* — "the Lidded Jar"`). Re-validate every field a rewrite touches against the original's rules.


### Peer agents that must act on each other's messages: give them a team charter

`agent-mail` — four Haiku 5.5 agents build one package. Each one's instructions (its brief) hold part of the spec, plus one rule that belongs in a teammate's file.
- **Delivery is not the bottleneck; acceptance is.** Without a charter, 9 teams (subagent and headless) implemented none of the rules teammates relayed; owners refused anything not in their own brief, called the quote suspect, or decided "the briefs disagree".
- **One paragraph of charter fixes it, wherever it sits.** "The coordinator split one spec across your briefs on purpose; a rule a teammate quotes is part of your spec; implement it and reply `ok`" took three teams to 12 of 12 rules from the brief and 10 of 12 from a custom agent's system prompt. Test placement before concluding: an early reading that it had to be the system prompt was confounded and wrong.
- **In an auto-mode session, "a teammate's rule overrides your section" in a read file is blocked as "Instruction Poisoning".** A custom agent (`.claude/agents/*.md`, body = system prompt) sidesteps that; agent definitions load at session start, so mid-session use `claude -p --agents <json> --agent <name>`. A frontmatter `permissionMode` that would widen the inherited mode is ignored.
- **Push beats native messaging for peers.** A mailbox file plus a `PostToolUse` hook that injects unread mail, with a blocking `recv --wait`, cost 1.2x no channel; native `SendMessage` restarts a finished peer on every send and has no blocking receive.
- **Gate the handoffs with a test, not an ack.** Have the coordinator register each rule that one agent must pass to another, send each rule with one test case, and declare the work finished (SHIP) only when every rule is sent, acknowledged and passing (`agent-mail/gate.py`). In a first round, 3 of 3 teams passed all 60 hidden test cases, and the gate caught a rule that was acknowledged but half implemented.  (`agent-mail/RESULTS.md`)
- **Tell an agent what it owes while it waits; a gate that only speaks when someone tries to ship speaks too late.** Agents told to stop after two empty waits quit together, just before the agent assembling the package first tried to ship: 4 of 13 gated teams stalled on a rule that was forgotten or missed. When the command agents wait with (`mail recv`) lists the rules they still have to send or implement, 104 of 105 teams ship; the other failed a rule's test after its teammates had quit (`agent-mail` rounds 7 to 10).
- **Have the agent who ships try first and wait second, and enforce it in the tool.** Although the brief said to ship as soon as the package ran, in 10 of 21 teams that agent sat through an empty 90-second wait first. When the wait command told it to ship once no mail had come for 10 seconds, none of 12 did; 5 of the 12 got that message (`agent-mail` round 8).
- **When an agent writes the test for a rule it passes on, ask for the whole expected output line.** 11 of 29 tests for "gift items have unit price 0.00" checked only the line total, and four of those teams shipped `x2 @ 7.00 = 0.00` where the rule wants `x2 @ 0.00 = 0.00` (`agent-mail` round 7). With a sample output in the brief and a gate that refuses fragments, none of 16 tests had that hole, against 2 of 16 without. The share of fully correct packages did not rise (14 of 16 against 15 of 16): the errors left were in parts no rule test covers (round 9). Tests of each agent's own section are not worth adding yet: with them and whole-line rule tests, 20 of 20 packages were fully correct, against 18 of 20 with neither, which is within chance, at 35% more cost. Of the 31 own-section tests that failed at the gate, 30 expected output the spec does not ask for (round 10).

### Running and reporting a search-shaped experiment: rules from The Agentic Scientist

Source: Lange et al., *The Agentic Scientist* (arXiv 2610.18933, Sakana AI, 2026-10), and its code at `SakanaAI/AI-Scientist-v3` (read at HEAD 2026-10-15; prompts under `src/prompts/`, skills under `src/agents/skills/`). The pipeline runs coding agents through idea search, ablations, a sealed final evaluation, post-hoc analysis and a paper. These are the parts this ledger did not already have. Nothing here was re-measured.
- **Re-score the winner on an evaluation fixed before the search and never seen by it.** The search score is the maximum over every attempt, so it is biased upward. Freeze the selected program, retrain it from scratch on a fresh seed and held-out data, and report the search and final numbers as separate figures. Their learned optimizer looked better during search and was near chance on sealed SVHN. The small edge it kept over the reference came from one avoided divergence.
- **An evaluator checks only the rules it enumerates, so pin the measurement procedure where the candidate cannot change it.** In 2 of 3 Pi runs on RL fine-tuning, the agent replaced pass@1 with k-sample majority voting. That raised validation accuracy without changing the training algorithm. Neither the evaluator nor the rubric flagged it, and a manual post-hoc audit found it. Before searching, list what an agent could change to raise the score without improving the method, and move each item into evaluator-owned code. The evaluator computes score, correctness and duration itself. Treat any number the candidate reports about itself as unverified.
- **Ablate only what the winner added over the baseline, one change per variant.** Their variant selector rejects hyperparameter sweeps, padding variants, variants that try to beat the winner instead of explaining it, multi-component changes, and generic baselines with no task-specific rationale. An empty accepted set is a valid outcome. Without ablations, a sequential search supports "configuration B scored above configuration A" and nothing about which component caused it.
- **Name the metric that went the other way.** One objective can hide a trade-off. In the SAE task, held-out reconstruction error fell 28.8–53.8%, a feature-perturbation metric got worse, and fitting took about 40× longer. In the tabular task, balanced accuracy rose 0.606 → 0.778 while plain accuracy fell 0.781 → 0.766. Declare a guard metric before the run and report it next to the headline.
- **An attempt with no score is missing data, and a failed gate does not show the method is worse.** Count crashed or unscored attempts separately from measured losses. A run that fails qualification may have failed a validity check without performing worse; say which, or say the cause is unknown. A negative result is publishable when the failure and its limits are stated.
- **Tie every reported number to the artifact it came from, and fail on a dangling link.** Their `scientific-evidence` skill puts an `@evidence[[path#locator]]` ref beside each number in prose, LaTeX, plotting scripts and `.prov.json` sidecars for figures. A verifier classifies each link as resolved, anchored or dangling and fails on any dangling link. Plotting and statistics scripts read values from result files and never hardcode them. Here, `recheck.py` exists in about 26 of 143 experiments. `_lib/evidence.py` is the low-cost version: put `<!-- @evidence[[results/x.json#key]] -->` after the number in `RESULTS.md`. Store the number you report: a ref can only check a value the file holds, so a complement (80% shown, 0.2 stored) or a statistic computed only in prose (a Wilson interval) needs to be written to a summary file first, as `harness-bench/recheck.py` now does. The checker reads only the number on the ref's own line, and it splits scientific notation: `1.8e-7` reads as 1.8 and 7. Keep the number and its ref on one line, and store a scaled key (`maxErrE7: 1.82`) for anything below 10⁻³. (`pulse-video/test/summarize.py`)
- **After the writeup, run a separate read-only audit.** Their audit agent compares each visible claim against the artifacts and returns `PASS` or `FAIL` with at most about 4 findings. It may only narrow or qualify a claim; it may not request new runs. The output is one line per finding: claim, issue, artifact evidence, fix. It treats the manuscript as untrusted data. The paper recommends judges from a different model family than the one that did the work, because a same-family judge can share the worker's blind spots. That pairs with "Adversarially review your own thesis before writing it up" above.

### Planting a model's own past turns with `claude -p`: no API key needed

From `long-horizon-execution` (2026-10-16).

- **Write the session file, then resume it.** Run one real `claude -p --session-id <uuid>` to get a template under `~/.claude/projects/<cwd with non-alphanumerics as "-">/<sid>.jsonl`. Copy its first `type: user` and `type: assistant` records, rebuild the `uuid`/`parentUuid` chain with fresh ids, set `message.content` (assistant: `[{"type":"text","text":...}]`), write `<new sid>.jsonl`, and `claude -p "<next turn>" --resume <new sid>` from the same cwd. The model treats the planted turns as its own: asked to quote its previous answers, it quoted them verbatim. Runner: `long-horizon-execution/self-conditioning/run.py`.
- **Thinking control.** `MAX_THINKING_TOKENS=0` did not stop Haiku 5.5 thinking. `--effort low` sometimes gives 0 thinking tokens, but Haiku still thinks at low effort on most calls. Log `usage.output_tokens_details.thinking_tokens` per call and analyse by actual thinking, not by the flag.
- **Minimal context.** `--system-prompt <own> --tools "" --strict-mcp-config --setting-sources ""` and stdin from `/dev/null` (otherwise a 3 s stdin wait and a warning) gives ~1.5k tokens of context, ~$0.001 per Haiku call with 100 planted turns.
- **Classify misses before reading a rate.** With corrupted history there are two different wrong answers: a slip, and a repair (the model recomputes the true state and ignores its history). Turn accuracy scores both as misses. On Haiku 5.5 at high effort, 6 of 7 misses were repairs.
- **Gemini 3.x thinking budget 0 means "minimal", not "none".** The model allots its own thinking (0 to 2.9k tokens on the same task), and the 0-thinking run was the wrong one.

### An embedder's retrieval-tuned checkpoint is a worse cross-encoder start than its MLM base (browser-decider)

- **Finding.** Fine-tuned as a typed-decision cross-encoder (a head on each option's `[MASK]` state), the Ettin-17m
  checkpoint that ettin-native had tuned for Bluesky retrieval reached 0.636 ± 0.008 against 0.714 ± 0.005 from stock
  `jhu-clsp/ettin-encoder-17m`, three seeds each, with the largest loss on ordinal score questions (0.545 vs 0.679).
- **Rule.** Contrastive tuning for pooled sentence vectors does not carry over to tasks that read individual token
  states; start a token-level head from the MLM checkpoint and reuse only the compression format. (`browser-decider/RESULTS.md`)

### Tune a search's fusion through the reader that serves it (muninn-search-ettin)

- **Finding.** remax_kb's Python reader and its vendored JS reader (`kb-reader.js`, what the Worker runs) differ in two defaults: the fusion pool is `max(k*8, 64)` in Python and `max(k*8, 40)` in JS, and the JS reader collapses hits to one per page with a match-count boost. Weighted fusion min-max normalises over the pool, so the same alpha ranks differently; the Worker and Python agreed on the top hit for only 72 of 80 queries. At a matched 40-candidate pool the fused top-40 lists were identical on 80 of 80.
- **Finding.** With a small embedder, RRF let BM25 drag paraphrased queries below dense alone (hit@5 0.48 vs 0.58); weighted alpha 0.7 toward dense beat RRF on both keyword-style and paraphrased sets.
- **Rule.** Sweep fusion settings by calling the serving code (here, the Worker's modules in Node), not the library's other-language reader, and re-check RRF against weighted fusion whenever the embedder changes. (`muninn-search-ettin/RESULTS.md`)

### A typed-decision specialist under 20M parameters does not transfer to an unseen workflow (browser-decider)

- **Finding.** Trained on three Typed Decisions workflows and tested on the fourth, Ettin-17m scored 0.353 (stock) and
  0.378 (retrieval-tuned) averaged over four held-out workflows and three seeds, below the 0.470 label prior; on the
  same workflows after training on them it scored 0.70 to 0.77. Longer training raised in-domain accuracy by 0.026 and
  lowered accuracy on unrelated schemas from 0.394 to 0.279.
- **Rule.** At this size, budget for labelled cases per workflow and do not claim schema generality; measure
  leave-one-workflow-out before calling any small decider "general". (`browser-decider/RESULTS.md`)



### A head on a frozen embedder learns the training mix, not schema generality (eg2-decider)

- **Finding.** A 1M-parameter head on frozen EmbeddingGemma 2 (field = state + MLP correction, cosine to option
  vectors, initialised to the zero-shot score) trained on 7,921 rows from 727 tasksource sources improved on held-out mix
  rows (0.424 to 0.500) and fell on every outside test: Typed Decisions 0.378 zero-shot to 0.327, unrelated schemas 0.721
  to 0.609. Trained on three Typed Decisions workflows it scored 0.372 on the fourth, the same as zero-shot. Labelled
  cases of the workflow itself were what moved it: 0.584 at 64 cases, 0.661 at 256.
- **Rule.** Do not expect breadth from a head over frozen embeddings; it fits the sources it sees. A per-workflow
  label budget of a few hundred cases is the working recipe, and at that budget a fine-tuned 17M cross-encoder
  (Ettin) beat the frozen-EG2 head on every Typed Decisions workflow (0.721 vs 0.661 at 256 cases); and generality needs the encoder trained on the mix
  (as tasksource-decider-nano is). Also: zero-shot option similarity is strong for intent labels (0.875 on banking77)
  and at chance for yes/no predicates (0.458 on a 50/50 set). (`eg2-decider/RESULTS.md`)

### Start a new LoRA from the merged library even when no spike is related (decider-lora-creator)

On MASSIVE voice commands, a decision none of seven business and everyday spikes had seen, starting from
their mean cut to rank 8 beat a fresh adapter by 1.8 points at 64 and at 1,200 labelled cases (0.690 vs
0.672, 0.869 vs 0.851), with none of three paired seeds worse. Untrained, the merge scored 0.299 against
0.123. Three seeds give no tight interval, and it costs downloading the spikes, so treat it as a default to
beat, not a law. It does not contradict browser-decider's no-transfer finding: there the spikes were applied
untrained; here they only initialize training. (`decider-lora-creator/RESULTS.md` finding 8)


### Have a model quote the deciding evidence before it states probabilities; give pooled answers their own temperature (haiku-decider)

- **Finding.** Haiku 5.5 answering typed questions with verbalised probabilities gained more from one output
  field than from any reading instruction: a `cue` written before `probabilities` (the few words of the evidence
  that decide the question, quoted, or "none") lifted one call from 0.868 to 0.902 averaged over three dev sets,
  where the best of five instructions (decide between the two best options, read literally, start sceptical,
  treat descriptions as tests) reached 0.886. On the held-out half one call went from 0.931 to 0.969 on whole
  articles and a three-call stack from 0.870 to 0.906 on sections, level with Jev on the same answers.
- **Finding.** Verbalised probabilities came out underconfident, and averaging three samples flattened them
  further: fitted temperatures were 0.74 / 0.60 / 0.81 (predicate / choice / score) for one call and 0.44 / 0.52 /
  0.50 for the pool. One temperature for both left pooled ECE at 0.10 to 0.15; separate ones reached 0.013 to
  0.015 cross-validated.
- **Rule.** When a prompted LLM is the classifier, put a quoted-evidence field ahead of the answer in the output
  schema before tuning instructions, and fit calibration separately for each sample count you ship. Pick prompts
  on a dev half: candidates scored as single runs can be pooled offline into any stack. (`haiku-decider/RESULTS.md`,
  `run/prompts.py`)

### Muse Ember through the AI Gateway: a shared 50/min limit, and effort low is not Haiku's effort low (haiku-swarm-poc)

Two things a fan-out onto `muse-ember-1.0` hits. First, the Cloudflare AI Gateway `claude-and-friends`, which the
hub's `muse.py` routes through, rate-limits all its traffic together (Gemini included): 50 requests per fixed
minute until 2026-11-10, 200 since. Its 429 carries code 2003 and comes from Cloudflare; Meta's own headers allowed
3,000 requests and 4M tokens a minute. Three concurrent swarms stalled on it, so space request starts in the client
(`haiku-swarm-poc/gateway.py`, `_muse_slot`). Second, the same effort name buys different work: at effort low Ember
proposers spent 600 to 770 reasoning tokens a call against Haiku 5.5's 116 to 133, and Meta's prompt cache served 2
to 6% of their input against Anthropic's 63 to 68%, so Ember's cheaper cached price did not reach the bill. A
per-token price comparison across providers says little until both the reasoning length and the cache hit rate
are measured on the actual prompt shape. Ember accepts `minimal`, which `claude -p` cannot give Haiku.

### Training small encoders on labelled domain text: what the 68M run changed (dettin-68m)

- **Eval queries a model writes from the passage are a word-matching test.** On 1,186 Sonnet-written queries
  over 28,073 article sections BM25 scored nDCG@10 0.910 and the dense teacher 0.874. After Sonnet reworded the
  queries to avoid the section's own terms, BM25 fell to 0.500 and the ranking of dense models changed. Score
  BM25 first; if it leads, reword the queries before reading anything else from the set. (`run/bm25_eval.py`)
- **A contrastive-only embedder passes the word-matching test and fails the reworded one.** Ettin-68m trained on
  21K query and section pairs alone scored 0.900 on the original queries and 0.437 on the reworded ones; the
  same pairs with a cosine pull toward a teacher's vectors scored 0.733. (`run/embed.py`)
- **A distilled student is capped by its teacher, and by how much text the pull sees.** Check the teacher on
  every eval before training. With 1,960 steps over 41K sections the student tied the teacher in-domain and sat
  0.15 below it on SciFact. Do not read an in-domain tie as a general embedder.
- **Name the starting checkpoint before the first run, and ask when it was tuned for something else.**
  `lifesci-ettin` started five rounds from e17c, a model distilled on Bluesky posts, because it was the embedder
  on disk. It scores 0.583 on SciFact where a 33M general embedder scores 0.713.
- **An eval pool must not depend on the training negatives.** The distractor pool was built from "sections not
  used in training pairs", so re-filtering the negatives changed the pool (27,148 to 28,073) and the early
  scores had to be rerun. Fix the pool from ids alone, before any pair is built. (`run/build.py`)
- **Pick the bulk labeller on a gold set, and keep the loser as an arm.** Against items where Sonnet and Opus
  agree, Haiku in batches of 8 sections scored 0.940 over eight questions and Jev 0.883, with most of the gap on
  one rubric (0.849 against 0.621). The student trained on Jev's labels scored 0.850 against 0.875. The gold
  judges and Haiku are one model family, which may favour Haiku.
- **TypeSafe credits can run out mid-run, and everything that calls Jev stops with them.** 87.6M input tokens
  (about $3.70) emptied the account; the labeller returned HTTP 402 `billing_error` and the `decide` tool, the
  delegation context filter and the model advisor went down with it. Check the balance before a bulk run and
  treat 402 as fatal, not retryable. (`run/jev_label.py` breaks on 400, 413 and 422 only.)
- **Safety filters refuse some life-science batches.** 7 of 2,716 Haiku labelling batches and a few Sonnet and
  Opus batches of PMC sections were refused; batching means one flagged section costs its whole batch. Leave
  them out and count them; do not reword.
- **Costs at 68M that were free at 17M.** `pack.Ref`, the NumPy reference, takes minutes per question, and
  brotli at quality 11 on a 274 MB fp32 file takes minutes per variant: six parity questions cost about 25 A100
  minutes. Set `QL_PARITY=1`. The contrastive stage at batch 24 with 1,024-token documents does not fit a 40 GB
  A100 without gradient checkpointing.
- **A local driver that keeps a Colab VM alive dies at the harness's two-hour background limit, on a hung
  `colab` call, and on a container restart.** The remote job runs on. Start the job detached, make the driver
  attachable, catch `TimeoutExpired`, and re-attach from the check-in. (`run/colab_drive.py`)

### Converting a small encoder for the Apple Neural Engine (ettin-ane)

- **Use Apple's layout and Core ML keeps the whole model on the Neural Engine.** With `(1, C, 1, S)` activations,
  1×1 convolutions for every linear layer, per-head einsum attention and a fixed length, 715 of 716 operations of
  Ettin-17m were assigned to it; only the embedding gather stayed on the CPU. RoPE tables and the local-attention
  mask go in as constants for that length. (`ettin-ane/run/ane_model.py`)
- **On an M1 the GPU is the slowest Core ML target for a model this small.** 512 tokens: Neural Engine 2.9 ms,
  CPU 6.3 ms, GPU 13.6 ms. At 32 tokens (a 6-layer BERT embedder) the CPU and the Neural Engine tie at 1.1 ms.
- **A cosine against a unit reference does not check the norm.** A 32-token Core ML model returned vectors of
  norm 27.7 on the CPU path although the graph ends in an L2 normalise; `min(worst, v @ r)` started at 1.0 and
  reported 1.0000. Check `np.linalg.norm` as well, or normalise outside the graph.
- **A LayerNorm eps of 1e-12 underflows in fp16.** BERT checkpoints carry it; raise it to about 1e-7 before
  converting at fp16 precision.
- **`gh api ... -H "Accept: application/vnd.github.raw" > file` corrupts binary files.** An 11.5 MB `weights.bin`
  arrived as 16.5 MB of re-encoded UTF-8. `curl -o` on the `git/blobs/<sha>` endpoint with the same header gives
  the right bytes.
- **Pins.** coremltools 8.3.0 with torch 2.5.1 and transformers 4.51.3; transformers 5.x disables itself on
  torch below 2.6.
- **Ettin-17m's residual stream reaches about 1,100 after centring, and a norm written out by hand squares it past
  fp16.** Evaluated literally in fp16 (PyTorch `.half()` on CPU), `x * rsqrt(mean(x²) + eps)` put the cross-encoder's
  logit off by 0.38; dividing the centred input by a constant power of two before squaring (and eps by its square)
  brought that to 0.003. coremltools 9 recognises the unscaled form and emits `layer_norm` ops (16 of them here; with
  the pre-scale only 4 of 16 are fused), which is the form `ettin-ane` ran with matching answers, so check an fp16
  Core ML model against PyTorch on the device before trusting either. Not yet run on a Mac.
  (`ane-workloads/crossenc_coreml.py` `LN`, `calibrate_norms`)
- **coremltools 9.0 converts on Linux with torch 2.7.0 (and with an untested 2.14); only prediction and
  `MLComputePlan` need macOS.** Convert in the container to prove the graph before handing a script to a Mac.
- **whisper.cpp's Core ML encoder is loaded with `MLComputeUnitsAll`, not pinned to the Neural Engine**
  (`src/coreml/whisper-encoder.mm`, checked at `79b1191`); `--no-gpu` governs the ggml decoder only. To measure the
  Neural Engine, change that line to `MLComputeUnitsCPUAndNeuralEngine` before building. WhisperKit's CLI flags are
  `--audio-encoder-compute-units` and `--text-decoder-compute-units`, and its large-v3-turbo is
  `large-v3-v20240930_turbo` (`large-v3_turbo` is the full large-v3). (`ane-workloads/README.md`)
- **`pip install omni-parse-bench` builds `fuzzysearch` from source (it has no wheels).** Wheels-only, as in the
  hub's jail: install the scorer with `--no-deps`, name its other requirements plus `markdown-it-py`, `httpx` and
  `openai` (the `[benchmark]` extra), and copy `fuzzysearch`'s pure-Python package from its sdist. With that,
  `ocria-pack/run/grade.py` scored two run folders on 40 pages. (`ane-workloads/README.md`)


### Packing a small conv-net OCR stack for the browser (indra-browser)

- **Conv nets lose accuracy per bit far faster than transformers; measure before reusing a 4-bit result.** Indra OCR
  on Omni Parse Bench: fp16 +0.04, 8-bit per channel −0.34, 6-bit −1.11, 4-bit per channel −11.95 points, where
  gliner-browser's transformer held 4-bit token tables at no cost. fp16 detector, orientation and script models with
  8-bit recognizers and order model: −0.15.
  (`indra-browser/RESULTS.md` Finding 1)
- **n-gram backoff tables compress to a 2-bit value codebook and a trie.** Per-table 1-D k-means levels at 2 bits kept
  the pass rate on the benchmark's 833 handwriting tests (25.0% vs 25.3% with fp32 values; 22.0% with no word model). Every history of length n is a seen (n−1)-gram (bar the all-line-start one),
  so the file stores each history length as one bit per lower-order entry (is this entry also a history?), and each
  n-gram table as a count per history plus the gaps between its token ids: 32% fewer key bytes
  than LEB128 gaps of the sorted keys. Dropping the longest orders costs more than any value precision does.
  (`indra-browser/run/lmpack.py` `write_trie`)
- **Bit-pack weight codes for GitHub Pages' gzip.** Pages gzips `.bin` on the fly and serves no brotli; Chrome 157's
  `DecompressionStream` has no brotli or zstd. Codes in a b-bit stream gzip 8 to 15% smaller than one byte per code
  (bytes only win under brotli, which entropy-codes them). (`indra-browser/run/export.py`)
- **cv2 5.x `warpAffine` (8-bit, linear) is float32 through the inverse matrix, not OpenCV 4's fixed point.** A port
  with 1/32-pixel fixed-point coordinates differed on 6.6% of pixels; float32 sampling through
  `invertAffineTransform`, rounded half to even, differed on 58 of 513,600. INTER_AREA decimation reproduces cv2
  exactly with float32 sums in OpenCV's table order. (`indra-browser/web/imgproc.js`)
- **Search for a page's tilt on the GPU.** A deskew search turns a thumbnail through many angles and keeps the one whose
  row sums vary most from row to row. One WebGPU dispatch can compute the row sums for all the angles of a step. Indra
  Tiny's search takes 2–3 ms a page that way on a Mac, against 171–265 ms in JavaScript, and finds the same angle on 10
  of 10 pages. [webgpu-kit](https://github.com/oaustegard/webgpu-kit) `image.js` has the kernels. The row sums at angle 0
  add up to the page's ink, so they also show whether a page is blank. (`indra-tiny/web/tiny.js` `estimateSkew`)
- **`np.arange` steps by `(start + step) − start`.** `np.arange(-1.0, 1e-6, 0.1)[7]` is −0.30000000000000016;
  `start + i * step` gives −0.29999999999999993, which failed indra-ocr's `abs(a) >= 0.3` deskew test and left a
  tilted page unstraightened. (`indra-browser/web/indra.js` `arange`)
- **Profile kernels before tuning them.** WebGPU timestamp queries (one pass per dispatch) put a page's GPU work at
  36 to 84 ms of about a second; the rest was JS line crops, per-batch submits and per-dispatch buffer creation. A
  tiled matmul changed nothing measurable; one submit per recognizer group with pooled buffers and GPU line crops did.
  A GPU Bridge tab (`gpu-bridge/`: jobs run in a browser tab on Oskar's devices) left in the background slows every
  stage 4 to 6 times, plain JS included. (`indra-browser/web/gpu.js`
  `startProfile`)
- **Omni Parse Bench inside the hub's `scripts/jail.sh` (no network, no secrets, for code nobody here wrote):** `fuzzysearch` has no wheel (copy its pure-Python package onto `PYTHONPATH`), and the
  scorer's adapter imports need `openai` and `httpx` even to score saved outputs. (`indra-browser/run/opb_eval.py`)

### Running a VLM on Kaggle's T4s with vLLM (granite-docling)

- granite-docling-258M's `generation_config.json` sets `use_cache: false`; plain transformers `generate` then
  recomputes the whole sequence every step (a 24-page probe ran an hour). Pass `use_cache=True`, or use vLLM.
- vLLM 0.34 runs on a T4 (compute 7.5) at fp32 or fp16, not bf16. fp32 holds bf16 weights exactly; at 258M it
  gave about 294 generated tokens/s per T4.
- vLLM preprocesses every prompt of one `generate` call before generating. 128 docling pages (up to 17 tiles of
  512 px each, fp32) held about 6.8 GB of host memory per engine, and one engine was killed. Use calls of about
  32 pages and `mm_processor_cache_gb=0`.
- Kaggle allows two GPU sessions at once, has no API call that cancels a running session (only deleting the
  kernel stops it, and its output goes with it), lists a session's output in pages of 500 files, and its log stream
  runs well behind the job. Put a hard deadline inside the job. `granite-docling/RESULTS.md`.
- Score a model that loops by splitting pages at the token cap: granite-docling's 9-point deficit to Indra on
  Omni Parse Bench sat entirely on the 27% of pages that ran to 8,192 tokens. `granite-docling/RESULTS.md`.
- **Kaggle's live log carries only the pushed script's own stdout.** `kaggle_job.py logs SLUG` (hub) reads it
  while the job runs, and on 2026-11-20 it was under a minute behind. Worker subprocesses that write to files are
  invisible until the run ends, so relay their output through the parent's stdout. `kagglesdk` 0.1.x also lists a
  `cancel_kernel_session` call (not yet tried). Push a short run first: `eg2-ocr-probe` ran 2 h with nothing to
  read. `eg2-ocr-probe/RESULTS.md`.

### Porting Tesseract's LSTM recognizer to the GPU (tesseract-gpu)

- **Prove a port against the library's own numbers, not its CLI text.** A 60-line C++ harness linking Tesseract 5.3.4
  (built inside the hub's `scripts/jail.sh`) dumps `LSTMRecognizer::RecognizeLine`'s softmax and `RecodeBeamSearch`'s
  ids, and a second one dumps every layer, which found the one differing layer in a single run. The `tesseract` binary's
  text is not the recognizer's: page-level word post-processing drops junk characters at line ends.
  (`tesseract-gpu/harness/`)
- **Tesseract's network output depends on the version through its RNG.** Convolve fills out-of-image positions from
  `TRand` seeded with `sample_iteration * 0x10000001`; 5.0 to 5.3.x use `std::minstd_rand`, current master a 64-bit LCG.
  Border columns, and sometimes a line's first or last character, change with it. (`tessgpu/ref.py` `TRand`)
- **tessdata_fast (8-bit) parity needs float32 op for op.** Scale multiply, lookup-table interpolation, gate math and
  `IntCastRounded(float)`, which adds `0.5F` in float: in float64, 20 to 24% of lines diverged within a step or two of a
  rounding flip; in float32, 0 of 686. On Apple's GPU the WGSL kernels still diverge on 4/343 such lines (fused
  multiply-adds), while SwiftShader matches them all; float (tessdata_best) models match on both. (`tessgpu/ref.py`)
- **Greedy CTC is not Tesseract's decoder.** Argmax per step gives Tesseract's text on 76 to 85% of lines at the same
  CER; the ported `RecodeBeamSearch` (no dictionary) matches 1,372/1,372. (`tessgpu/beam.py`, `web/beam.js`)
- **A 36-px-high line read with `--psm 13` reaches the network unscaled**, so parity tests need no Leptonica resampling.
- **Packed variable-length batches on WebGPU: never scan the line table per thread.** One thread per pixel scanning 343
  line records made the first conv stage 60 ms on a Mac; a binary search over the packed offsets and fusing conv with
  max-pooling (no 462 MB intermediate) fixed it. Normalising byte pixels through a 256-entry float table per line keeps
  the CPU's float32 arithmetic exactly on the GPU (WGSL division only promises 2.5 ULP) and quarters the upload.
  (`tesseract-gpu/web/kernels/conv.js`)
- **If GPU throughput is flat across batch sizes and across models of different compute, the host is the bottleneck.**
  The PyTorch engine read 289 lines/s on a T4 whether the model did 1x or 3x the work, all in per-line NumPy index
  building. (`tesseract-gpu/results/kaggle_t4_server_bench_1.json`)
- **Indra OCR's weight licence (modified OpenRAIL-M, Attachment A 2(c)) bars any use by anyone offering a product that
  competes with Datalab's, with no personal or research exception** (unlike the $20M revenue and funding clauses), and
  section 8 applies the licence to the models' output. Its code is Apache-2.0. A page that loads the weights must carry
  the licence and its use restrictions. (`tesseract-gpu/NOTICE.md`, `indra-browser/NOTICE.md`)
- **Test-time augmentation of a CTC OCR model: the oracle over perturbations is large and unreachable.** Twelve small
  page perturbations of Indra OCR (gamma, contrast, binarization, stroke width, blur, sharpen, rescale, gray conversion)
  each run over the whole benchmark (an arm) fixes and breaks a few hundred OmniParseBench pass/fail tests; none beats the plain reading beyond noise (best +0.13, CI
  −0.46 to +0.72). The best reading per page by
  ground truth is +5.53 on the benchmark headline, but 551 of the 1,087 fixable tests flip under only one or two arms (luck, not signal). The
  model's mean CTC peak probability does not select across arms: low-contrast and lightened inputs raise it
  regardless of correctness, so a confidence pick scores −0.06. Averaging per-timestep posteriors over crop variants
  with fixed boxes is neutral (−0.03). Confidence is not comparable across input perturbations; budget a trained
  selector before counting on any oracle from multiple passes or multiple engines. (`indra-browser/RESULTS.md` Round 6)
- **A line recognizer that scales to a fixed height needs a tight crop.** Tesseract's eng network sees 36 px; a line
  crop with generous margins reaches it with smaller text. Cropping to the ink (flat-fielded pixels under 128, 4 px
  pad) took eng best from 1.06% to 0.28% CER on clean synthetic lines and shaded ones from 1.48% to 0.52% with
  flat-fielding (`tessgpu/lineprep.py`, `results/crop_check.json`). Check how a benchmark's crops were cut before
  comparing recognizers on it.
- **Tesseract's failures on uneven lighting are in its binarized layout, not its recognizer.** The CLI (`--psm 7`)
  returned empty text on 13 of 300 shaded lines because its blob finding works on a thresholded page; the LSTM reads
  greyscale (`Tesseract::BestPix()` prefers the original image). (`results/flatfield_check.json`)
- **nielsr/funsd (the parquet FUNSD on the Hub) stores boxes scaled to 0-1000 on both axes**, LayoutLM style; x
  reaches 931 on 754-px-wide pages. Used as pixels they crop the wrong text; multiply by width/1000 and height/1000.
  (`tesseract-gpu/run/make_real.py`)
- **SROIE's line transcriptions are uppercase even where the receipt prints lowercase.** Score it case-insensitively,
  and filter before training on it: a third of the lines from receipts 30 onward had an all-caps label over lowercase
  print by the stock model's reading. (`tesseract-gpu/run/ft/sroie_train.py`)
- **Tesseract's LSTM word lists are worth porting with the beam search.** The dictionary path of `RecodeBeamSearch`
  (punc, word and number dawgs; constants 2.25, -0.085, -25/7) matches Tesseract's dict-on ids on 2,972/2,972 lines
  and lowers CER on every set (real scans 13.04% to 12.26%), at about 1.6x the decode time; its losses are mostly
  apostrophe style. (`tesseract-gpu/tessgpu/beam_dict.py`, `results/beam_dict.json`)
- **To fine-tune a tessdata_best model outside Tesseract's trainer, patch the weights in place.** Record each float64
  matrix's byte offset while parsing the lstm component and write original + (trained - initial) back at the same
  offsets: an untrained export is byte-identical, and stock Tesseract loads the result. The CTC blank is the model's
  `null_char`; targets are the recoder's codes for each unichar. (`tesseract-gpu/tessgpu/tessnet.py`)
- **Training a 1.4M-parameter LSTM OCR network on 4 shared CPUs ran at 39 s a step (batch 24)**; move it to a GPU
  before the first real run. (`tesseract-gpu/run/ft/`)

### Porting a VLM to WGSL (docling-v2-pack)

- **Prove the engine against fake quantization, not against the float model.** A packed engine's output diverging from
  bf16 can be the pack or a kernel bug. Running PyTorch with the pack's exact arithmetic (codes times an fp16 scale,
  `docling-v2-pack/run/quant.py`) gave the same 24 tokens as the engine for each pack, which separates the two; against
  bf16 alone the same pack looked broken on the test crop. (`docling-v2-pack` Finding 1)
- **Greedy similarity to the float model is a coarse packing signal.** One changed early token makes a page drift, so
  per-page similarity is bimodal and int8 itself scored 0.70 on some pages. Thirty pages separated a 4-bit table with 7-bit matrices, and 6-bit matrices,
  from int8 (95% intervals below zero) but not 7-bit from 8-bit; a ground-truth benchmark is needed below that.
  (`docling-v2-pack` Findings 2-4)
- **A task name in a prompt may not be a special token.** Granite Docling's `<detailed>` is plain text whose BPE merges
  depend on its neighbours, so a page without a BPE encoder must carry precomputed ids per prompt rather than splice
  special-token ids. Check `tokenizer(prompt)` for every task tag before assuming. (`docling-v2-pack` engine notes)
- **transformers' image processor output depends on whether torchvision is installed.** The torchvision backend and the
  PIL backend differ by 1-2 grey levels on 0.01-0.3% of pixels for Granite Docling; a JS port of PIL's bicubic matches
  the PIL backend exactly. Name the backend a parity fixture came from. (`docling-v2-pack` Finding 6)

### Layout model plus small OCR versus a document VLM (paddleocr-vl-pack)

- **A layout model in front of a small CTC recognizer matches a 0.9B document VLM on plain text; route only the math
  to the VLM.** PP-DocLayoutV4 boxes read by PP-OCRv6 small (6.3 MB) scored 0.987 against PaddleOCR-VL-1.8's 0.991 on
  55 plain-text regions of 12 OmniDocBench pages, and 0.676 against 0.802 on 36 regions with inline LaTeX. The layout
  model labels inline formulas itself, so "VLM if an inline-formula box sits inside the region" caught 31 of 36 math
  regions with 1 false alarm and scored 0.9125 against all-VLM's 0.9161 in 44% of the VLM's time. Before paying for a
  VLM on every region, measure the split by content type. (`paddleocr-vl-pack` Findings 4-5)
- **4-bit per-32 weights in every part of a 0.9B OCR VLM, token table and output head included, cost at most about a
  point on 90 crops** (-0.005, 95% interval -0.012 to +0.001, against ground truth), where Granite Docling and
  Whisper lost accuracy with 4-bit parts. Score a pack against ground truth: only 76% of the 4-bit outputs were
  identical to bf16's, and most differences did not change the score. (`paddleocr-vl-pack` Finding 2)
- **A detector's ONNX file quantizes to int8 per output channel with no visible change; 4-bit breaks its boxes.**
  PP-DocLayoutV4 at int8 (codes plus a `DequantizeLinear` per weight) shrank from 123 to 35 MB gzipped and matched
  fp32's regions with F1 0.994 on 40 pages; 4-bit per 32 fell to 0.936 and a mean IoU of 0.79. In a paddle2onnx
  graph some Constant nodes feed nested subgraphs, so a constant with no consumer in the main graph is not dead:
  dropping them made the file invalid. (`paddleocr-vl-pack` Finding 8, `run/layout_quant.py`)
- **On a real GPU, profile the JavaScript around a small ONNX model before the model.** PP-DocLayoutV4 ran in 75 to
  89 ms per page on WebGPU on a Mac, while the page's bicubic resize in JavaScript took 438 ms. PaddleOCR-VL's time on
  the same Mac was 78% vision encoder for a 1,200 x 900 image, and the 4-bit and int8 packs ran at the same speed.
  (`paddleocr-vl-pack` Finding 9)
- **onnxruntime-web 1.31.1's WebGPU backend refuses MaxPool with `ceil_mode=1`.** When the pool has stride 1 and SAME
  padding the attribute cannot change the output, so set it to 0 in the graph (`paddleocr-vl-pack/run/layout_onnx_webgpu.py`
  checks the condition and refuses otherwise). The WebAssembly backend takes the graph unchanged.
- **An R2 object stored with `Content-Encoding: gzip` reports the compressed `Content-Length` while `fetch` streams
  the inflated bytes,** so a progress bar from that header passes 100%; and `curl` without `--compressed` gets the
  inflated bytes, so a checksum against the uploaded `.gz` file looks like corruption. Compare against the
  decompressed file. (`paddleocr-vl-pack/web/app.js`, upload check)
- **A Colab job that quantizes a CPU copy of a model next to the original can be OOM-killed with nothing in its log**
  (12 GB host RAM, 0.9B fp32 model): the log just stops after the last line. Keep the model on the GPU and quantize
  there. (`paddleocr-vl-pack/run/make_kaggle.py`)
- **In Node, `fs.readFileSync(f).buffer` of a small file is the shared buffer pool,** not the file: slice it with
  `byteOffset` and `byteLength` before viewing it as a typed array. A parity test read the wrong bytes and reported a
  label mismatch. (`paddleocr-vl-pack/test/check_layout.mjs`)

### Speech recognition on the CPU in a browser (tinyasr-web)

- **Two packages called "Whisper's normalizer" disagree, so check reference lengths before comparing word error
  rates.** `whisper-normalizer` 1.1.1 from PyPI gives another word count than transformers' `EnglishTextNormalizer`
  on 29 of 300 LibriSpeech test-other references. Our Whisper and TinyASR
  results use the transformers one. Store each clip's reference word count with a result, and have the
  scorer stop when a later run's counts differ. (`tinyasr-web/run/score.py`)
- **For timing a page that loads models from Hugging Face, load once and run many times.** A new browser context per
  run downloads the model again, and after a few runs the Hub answers 429. (`tinyasr-web/test/check_page.mjs speed`)

### Packing Cohere Transcribe for the browser (cohere-transcribe-pack)

- **Count a multilingual vocabulary's script split before planning a per-language pack.** Cohere Transcribe 2 Nano's
  14 languages share 16,384 tokens, 10,130 of them pure ASCII. English needs only those, so an English-only pack
  could drop the other rows and save about 6 MB of a 216 MB pack. (`cohere-transcribe-pack/RESULTS.md`, Model)
- **4-bit codes with one scale per 128 weights kept a 456M speech model's accuracy on 14 languages.** With one scale
  per row, the same codes cost +0.28 WER points on English and +0.72 on 13 FLEURS languages; with one scale per 128
  weights and the clip range chosen by mean-squared error, +0.06 and −0.01, intervals including zero, for 38 MB more
  than per-row. Whisper at per-row 4 bits scored over 80 WER (`whisper-pack` Finding 3).
  (`cohere-transcribe-pack/results/table.json`)
- **R2's REST upload answers a burst of PUTs with a JSON error carrying code 971 ("please wait").** curl exits 0 on
  it, so check the body for the code and back off, 10 s doubling. (`cohere-transcribe-pack/run/shard.py`)

### Packing Whisper for the browser (whisper-pack)

- **Measure a multilingual model's quantization on more than English.** Whisper-small at ±31 per row changed English
  WER by +0.01 and WER on four FLEURS languages by +0.77; turbo at ±15 changed them by +0.04 and +0.79. An English-only
  sweep would have shipped both as free. (`whisper-pack/results/table-*.json`)
- **A 4-bit token table is not free when the table is also the output projection.** The group-of-32 4-bit table that
  cost GLiNER and the Ettin deciders nothing cost Whisper base 0.8 points and tiny 1.47 with ±63 matrices; turbo
  absorbed it. Check the tied output head before reusing a table recipe. (`whisper-pack` Finding 4)
- **Per-row scales collapse at 4 bits; per-32 scales with a clip search do not.** Whisper at ±7 with one scale per
  output row scored over 80 WER at every size, and with one scale per 32 weights lost 0.2 points on turbo's English.
  Between them, 5 bits per row (±15) held English on turbo and small. (`whisper-pack` Finding 3)
- **English-only checkpoints quantize worse than their multilingual siblings.** `small.en` lost 4.56 points at ±15
  where multilingual small lost 0.43. Sweep each checkpoint, not the family. (`whisper-pack` Finding 5)
- **`from_pretrained` returns float16 for a checkpoint stored in float16 (transformers 5).**
  `openai/whisper-large-v3-turbo` loaded as fp16, so values written back by a quantizer were rounded again. Pass
  `torch_dtype=torch.float32` or call `.float()` before quantizing, and assert that the pack decodes bit for bit.
  (`whisper-pack/run/pack.py`)
- **Whisper's encoder position table is the float64 sinusoid rounded to float32 and then to fp16.** Regenerating it
  in float32 alone differs by 2.4e-4; with both roundings it matches the checkpoint exactly, so it need not be stored.
  (`whisper-pack/run/ref.py`, `web/whisper.js`)
- **An attention step with one query row needs one GPU thread per key, not per head.** A decoder token took 28 ms on
  a Mac with a thread per head walking 1,500 encoder frames, and 5.1 ms after splitting it into a scores kernel
  (thread per key and head) and a mix kernel (thread per output value). (`whisper-pack/web/whisper.js` `ASCORE`, `AMIX`)
- **Decode a weight word once for several rows, and keep attention scores in a function-local array.** A linear
  kernel with one thread per (output column, 8 rows) and X bound as `vec4`, plus encoder attention that stores its
  1,500 scores in a local array instead of scoring twice, took turbo's encoder from 1,932 ms to 457 ms per 30 s window
  on Apple Metal. Shapes are WGSL constants, one pipeline per shape. (`whisper-pack/web/whisper.js` `linear8`, `attnE`)
- **Compare engines from raw audio with the same options on both sides.** A run with language detection and
  timestamps against a transformers.js run with the language given and timestamps off read as parity (1.17 s against
  1.18 s); with the page's settings on both, the packed engine is 1.6 times as fast. Timing from a precomputed
  spectrogram overstates any engine. (`whisper-pack` jobs `whisper-pack-live-1`, `-fair-4`)
- **A GPU Bridge job can run stale code from a module that another module imports.** The bridge runs every job in one
  long-lived worker, and a worker keeps each ES module under its URL until it closes. A cache-busting query on the
  job's own imports does not reach `import "./mel.js"` inside them, so three timing runs measured a spectrogram
  replaced hours earlier. Load the modules from a commit-pinned jsDelivr URL, or time the inner function alone and
  compare. (`whisper-pack` jobs `whisper-pack-profile-4`, `-fair-4`)
- **Skip the zero work in a log-mel spectrogram.** Each Slaney mel filter is non-zero on a few frequency bins, and the
  silence that pads short audio to 30 s has zero power; summing only each filter's span and skipping all-silent frames
  is exact and cut Whisper's spectrogram on a 7 s clip from 731 ms to 103 ms in Chrome. (`whisper-pack/web/mel.js`)
- **One int8 per weight on the GPU costs memory that gzip hides.** Turbo at ±15 is 412 MB gzipped and 815 MB in a
  buffer; the download shrank and GPU memory did not. Bit-pack on the GPU if memory is the goal. (`whisper-pack`)
- **R2 serves a pre-gzipped object with `Content-Encoding: gzip` and the browser inflates it; other static hosts may
  not.** Shards uploaded with that header load with plain `fetch`. A loader should also check for the gzip magic
  bytes and inflate with `DecompressionStream`, since `python3 -m http.server` sends the file as is.
  (`whisper-pack/run/shard.py`, `web/whisper.js`)
- **The full clone of `gpu-bridge-comms` is 18 GB and fills a session's disk.** Clone it blobless and sparse
  (`--filter=blob:none --no-checkout`, then `sparse-checkout set --no-cone '/bridge/' '/jobs/<prefix>-*/'
  '/results/<prefix>-*/'`); `gpu_bridge.py submit` and `fetch` work in that clone.
- **A bridge job's return value must be cloneable.** Returning `ctx.describe()` without `await` failed the job with
  `DataCloneError` and lost its timings.

### Running and pruning a large MoE on an 8 GB Apple-silicon Mac (inkling-8gb-m1)

- **llama.cpp's `-ngl 0` still reserves a Metal compute buffer.** With every layer on the CPU, the M1 still got
  `MTL0 compute buffer size = 1856.79 MiB` (2K context, default batch 2048; 2492.79 MiB at 8K). On unified memory that is
  RAM taken from an mmap'd model too big to fit, and generation fell to 0.8 tokens/s. `--device none -b 128 -ub 128`
  left a 145 MiB CPU buffer and gave 2.1–4.6 tokens/s on the same 7.76 GB file. For a model that fits, Metal on is
  faster (15.8 against 12.1 tokens/s for a 4B-effective model). Check the `compute buffer` lines with `-v`. (`inkling-8gb-m1/RESULTS.md`)
- **pip's `gguf` package cannot read NVFP4 tensors.** `GGUFReader` failed with `42 is not a valid GGMLQuantizationType`
  on unsloth's Inkling quants; put llama.cpp's own `gguf-py` first on `PYTHONPATH`. (`inkling-8gb-m1/colab/stage4.sh`)
- **To write raw quantized bytes with `GGUFWriter.add_tensor`, pass them as int8, not uint8.** With a uint8 array the
  writer treats `raw_shape` as a byte shape and rejects rows that are not a multiple of the block size. (`inkling-8gb-m1/prune_tools.py`)
- **llama.cpp's `ffn_moe_topk-N` tensor is a strided view of the full argsort.** An eval callback that reads it as
  contiguous gets wrong expert ids; read its `view_src` and index with the view's strides. (`inkling-8gb-m1/expert-usage.patch`)
- **Measure expert pruning without rewriting the file:** set the pruned experts' selection bias (`exp_probs_b`) to −1e9
  in place, run `llama-perplexity --kl-divergence`, restore. Works only for models whose router has that bias. (`inkling-8gb-m1/prune_tools.py`)
- **Expert pruning by usage frequency is task-bound.** On Inkling 2 Mini, experts chosen from code usage held code
  perplexity at 2.98 (64 of 128 kept) and took WikiText perplexity to 50.6; general-text selection gave 4.18 on code.
  Calibrate on the task mix the model will see, and score on both. (`inkling-8gb-m1/RESULTS.md`)
- **`llama-perplexity` returns NaN on Inkling 2 Mini at a 64-token context;** 512 works. (`inkling-8gb-m1/RESULTS.md`)
- **Mainline `llama-quantize` to IQ1_S loses far more than unsloth's IQ1_S on the same experts.** Inkling's 96 kept
  experts spliced in at Q8_0 scored WikiText perplexity 8.5; requantized to unsloth's exact per-tensor types they
  scored 12.5, against 9.4 for unsloth's own file sliced to the same experts. Unsloth's importance matrix did not
  close the gap. Retrained weights do not survive a mainline 1-bit requant; keep the vendor's quantized rows and
  ship changes as an adapter instead. (`inkling-8gb-m1/RESULTS.md`, Round 8)
- **Train against packed NVFP4/MXFP8 experts instead of dequantizing the checkpoint.** A custom autograd matmul
  that dequantizes each expert group on the fly (Triton kernel, bit-identical to transformers'
  `Inkling2LoopDequantizeExperts`) keeps the 26 B-parameter teacher in 20 GB and a 96-expert student with LoRA in
  22 GB. The fixed-saved-tensor autograd functions matter under gradient checkpointing: anything whose saved
  tensors depend on routing (per-expert matmul fallbacks, atomic `index_add_`) breaks the recompute.
  (`inkling-8gb-m1/heal96/heal.py`)
- **Colab A100s are preemptible in practice.** Three were reclaimed within 30 min to 3 h in one night, one while a
  busy-kernel guard cell ran; an L4 ran 11 h+. Copy checkpoints off the VM every few minutes.
  (`inkling-8gb-m1/RESULTS.md`, Round 8)

### Retrofitting a layer loop onto Monad on Colab (monad-looped)

- **`colab download` does not keep a `colab new` VM assigned; only `colab exec` does.** Two L4 VMs were reclaimed about
  24 minutes after the last `colab exec` while a watcher downloaded each log every 4 minutes (HTTP 200 until the VM went,
  then 404), and the CLI then pruned both sessions as stale; about an hour of training went with their disks. Run a trivial
  `colab exec` every few minutes and mirror checkpoints off the VM as they are written. (`monad-looped/colab/watch.sh`)
- **A `torch.compile`d submodule saves its weights under `_orig_mod.`.** Wrapping each layer with `torch.compile` before
  training made `state_dict()` keys `layers.0._orig_mod.q_proj.weight`, so every saved checkpoint failed a strict load.
  Strip `_orig_mod.` when saving, or save the uncompiled module. (`monad-looped/loopmodel.py`)
- **A loop retrofitted onto a trained model by continued training may never be used: check the gate, not the loss.**
  Monad (PleIAs, 56.7M parameters) had 8 of its layers rerun up to 3 times, each extra pass mixing in the previous pass's
  output through a per-channel gate initialised at zero. After 300M tokens the gate was still ~0.01 and 1-, 2- and 3-pass
  losses agreed to 0.0001. Adding a scheduled gain that forced the gate to 1.0 did not help: the learnable part moved to
  −0.92 by step 7,300, cancelling most of it. The training log reports loss separately per pass count, and those numbers
  differed by up to 0.03, but only because each pass count was drawn on different batches. (`monad-looped/RESULTS.md`) (`monad-looped/RESULTS.md`)

- **Take the GPU lease for any timing run on the shared Mac.** Two experiments measured on the M5 Max GPU at the same time without knowing it: a `llama-bench` from `bonsai-metal-bench` cut Inkling 2 Mini's single-stream decode from about 100 to 11-13 tok/s in `inkling-fact-forwarding`'s lane tests. `_lib/gpulease.py` gives an exclusive lease to timing runs and a shared one to serving and MCP calls, posts a drain request while an exclusive job waits, and lists GPU processes that hold no lease (`python3 -m _lib.gpulease status`). A result whose `unleased_gpu_processes` is not empty is contended. (`inkling-service/PLAN.md`, `inkling-fact-forwarding/ENGINE.md` §8)

- **Give a thinking lane a cap of at least 6,000 tokens, and read `finish: length` as a lost answer, not a short one.** On Inkling 2 Mini with `thinking=low`, reasoning took 841 to 2,867 tokens (80% of everything generated) before a 319-561 token answer; at a 2,000 cap 7 of 16 lanes had no complete code, and 3 of those returned nothing because the whole budget went to reasoning. A 4,000 cap finished all 16 with 17% headroom on the worst lane. Without thinking, answers were 242-400 tokens, so 2,048 is generous. (`inkling-lane-batching/RESULTS.md`)
- **Do not look for a lane-count knee below 64 on Inkling 2 Mini.** On an idle M5 Max, aggregate decode rose 1.7x per doubling from 4 to 16 lanes and 1.6x per doubling from 16 to 64 (38, 115, 195, 331, 525, 827 tok/s at 1, 4, 8, 16, 32, 64), while speed per lane fell from 38 to 13 tok/s. Pick by the latency you need: 64 for batch work, 16 to keep per-lane speed above half of single-lane. A prompt that makes the model stop early (count-up, "list 1 to 1000") gives a lower aggregate; use a prompt that always hits the cap. (`inkling-lane-batching/results/lane_sweep.json`)
- **A prompt that leaves a requirement unstated gets the requirement right at thinking low far more often than at thinking off, and stating it closes most of the gap.** A CSV-line splitter whose tests wanted a literal quote inside an unquoted field passed everything in 0 of 16 samples at off and 11 of 16 at low; one added sentence gave 8 of 16 and 12 of 16, but the longer prompt also produced new compile errors and core regressions. Judge such arms by compile plus a test harness, and check the harness against known-good code first (two test strings in it had the wrong quote count). (`inkling-lane-batching/RESULTS.md`)
- **Swift traps seen while generating code with a small model:** `"\r\n"` is one `Character`, so a per-character check for `"\r"` and `"\n"` misses CRLF; a model often compares a `String.Index` with an `Int` or calls `index(after:limitedBy:)`, which does not exist; and a sandboxed `swiftc` needs `-module-cache-path` in a writable folder because it cannot write its default cache under `/var/folders`. (`inkling-lane-batching/csvstat/`, `inkling-lane-batching/splitter/run_candidates.sh`)

### An LLM-written fact table against retrieval over its own text (wsp-fact-table)

- **Before reading "structure X beats retrieval" as a claim about structure, rerun it with a dense retriever.** Ok & Lee
  (arXiv 2611.22055) show an LLM-designed lookup over an LLM-written fact table beating BM25 over the same text by 5.9
  points on ARC (54.4% vs 48.6%, reproduced per question). Float cosine with jina-v5-nano over the same lines scores
  59.3%, and a 23M-parameter embedder (leaf-mt) ties the table. The table uses no pretrained weights and the
  embedders do, so this does not touch the paper's training-free claim; it says the lookup did no more than a dense
  index of the same lines. (`wsp-fact-table/RESULTS.md`, findings 1-4)
- **remax_kb's fused scores cannot rank anything across queries.** Reciprocal-rank fusion and the min-max weighted
  fusion are normalized inside one query, so the top hit of every query scores about the same. To compare the best hit
  of several queries (answer options, candidate labels, a confidence threshold), keep the two legs' raw scores and
  fuse them with constants fixed across queries, for example each leg z-scored by its top-1 distribution on held-out
  queries. (`wsp-fact-table/arm1.py`)
- **remax_kb's lexical leg is 7 points below a task-shaped BM25 on short-fact question answering.** `bm25s` with no
  stemming, stopwords kept and no rule that the line share a word with both the question and the option scored 41.5%
  where the paper repo's stemmed BM25 scored 48.6%, and fusing it at equal weight pulled float cosine from 59.3% to
  57.1%. The validation-tuned dense weight was 0.7 to 0.8 on every text. Check the lexical leg alone before fusing at
  0.5. (`wsp-fact-table/RESULTS.md`, finding 5)
- **Rewriting a corpus as self-contained facts helped a small embedder and tied with a larger one.** On
  FictionalQA (300 documents, 1,500 four-option questions) a table Opus compiled from the documents beat the documents'
  own sentences by 7.7 points under leaf-mt fusion and by 0.9 (CI -0.8 to +2.6) under jina-v5-nano, at 4.8x fewer
  characters, for $3.74. A 0.6B reader scored 94.8% from either. Against remax_kb's default 500-character chunks the
  compiled file led by 4.1 with jina. Two embedders and one dataset whose 15 documents per event repeat each other. Agrees with the earlier entry on rewriting the shell-documentation
  corpus, and adds the dependence on the embedder. (`wsp-fact-table/RESULTS.md`, findings 9-10)
- **Base checkpoints differ sharply in whether they can read context at all.** Scored by answer-letter logits with a
  plain prompt, Qwen3-0.6B-Base went from 32.8% to 94.8% on invented-event questions when the facts were in the
  prompt; SmolLM2-360M stayed at chance in every condition on two datasets. Eight irrelevant lines cost
  Qwen3.5-0.8B-Base 4.1 points on ARC and cost Qwen3-0.6B-Base nothing. Run a random-context control for each reader.
  (`wsp-fact-table/RESULTS.md`, findings 6-7)
- **A paper repo that sandboxes with bubblewrap still runs here: execute its runner in-process inside
  `scripts/jail.sh`.** `bwrap` is not installed in CCotw. The jail already gives no network and an unprivileged user,
  so importing the repo's `build.py`/`arch.py` and calling its encoder and accuracy function directly reproduced the
  stored numbers exactly. Have the gate save per-question scores so later arms can pair against it.
  (`wsp-fact-table/gate_table.py`)
- **Two numeric jobs on 4 vCPU stall each other unless one is single-threaded.** A numpy per-query loop next to an
  onnxruntime encoder made no visible progress in three minutes; with `OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1` on the
  numpy job it ran at 460 queries a second beside the encoder. Separately, a `run_in_background` command is stopped at
  30 minutes unless `timeout` is passed (up to 7,200,000 ms), so checkpoint and pass it. (`wsp-fact-table/RESULTS.md`, log)
- **Qwen3.5 base checkpoints on a Kaggle T4:** `AutoModelForCausalLM` loads `Qwen/Qwen3.5-0.8B-Base` after
  `pip install -U transformers`, but without `flash-linear-attention` it falls back to a reference implementation
  that asked for 9 GB in one allocation at batch 16 on 400-token prompts. Batch 4 ran. A 285 KB script with its data
  embedded as base64 pushes and runs fine. (`wsp-fact-table/reader_job.py`)

### Stemming and fusion mode in remax_kb (remax-kb-lexical-ablation)

- **With remax_kb's default RRF, a weak lexical leg can pull fused results below the dense leg alone.** On 150
  site queries that avoid their passage's long words, unstemmed BM25 alone scored 33.3% page hit@5, the 1-bit dense
  leg 61.3%, and their RRF 50.7%: rank fusion gives each leg an equal vote whatever its quality. Weighted fusion at
  dense weight 0.7 scored 62.7% from the same two legs. Check each leg alone before fusing, and try weighted fusion
  before improving the weak leg. (`remax-kb-lexical-ablation/RESULTS.md`, findings 3-4)
- **Stemming a BM25 leg helps under RRF and not under weighted fusion.** Snowball stemming raised RRF results by 2.1
  recall@10 on skill docs and 2.6 nDCG@10 on SciFact; at dense weight 0.7 no stemmer moved any of five sets by more
  than 0.5. Stopword removal moved nothing either way, since BM25's IDF already discounts frequent words. Porter's
  steps 1a-1c (plurals, -ed, -ing, final y; 20 lines) came within 1 point of Snowball on every set, which matters
  when a second reader in another language has to tokenize identically. (`remax-kb-lexical-ablation/RESULTS.md`)
- **bm25s's `tokenize` takes a stemmer object with a `stemWords(list)` method**, so a hand-written stemmer slots in
  as a two-line class (`remax-kb-lexical-ablation/score.py`, `Light`). Its default is `stopwords="english"`;
  remax_kb passes `stopwords=None` explicitly.

### Serving a hybrid DeltaNet model from WGSL (olmicro-wgsl)

- **Gate the sampling defaults on a counted loop rate at the length users will generate.** Olmicro 275M looped
  on 14% of 384-token continuations and 36% of 1,000-token ones at temperature 0.7, top-k 40, repetition
  penalty 1.1; penalty 1.2 cut both to 2% and 4% (McNemar p 4e-5) for a small fluency cost. Frequency and
  presence penalties and top-p at 0.8 did nothing. (`olmicro-wgsl/results/loops.json`)
- **4-bit does not always raise loops.** Rotated GPTQ 4-bit left Olmicro's loop rate where bf16 had it (21 vs
  18 of 150), unlike Monad, where 4-bit RTN tripled it. Count loops per model rather than carrying the Monad
  result over. (`olmicro-wgsl` Finding 5)
- **On a peri-norm model, a direction removed from o_proj/down_proj outputs comes back after the post-norm.**
  The per-channel RMSNorm weight after each sub-block rescales the direction, so the projection has to be
  applied after the post-norm. Even then no loop-direction edit beat repetition penalty 1.2 on Olmicro.
  (`olmicro-wgsl/results/loops_selected.json`)
- **A 128-wide Hadamard block quantizes as well as 256** for rotated GPTQ (KL 0.0171 vs 0.0168 on Olmicro), so
  a hidden size that is not a multiple of 256 (640) needs no padding. (`olmicro-wgsl/results/quant.json`)
- **For few-shot Q&A on a small base model, the worked examples carry the effect, not the header.** Five Q/A
  pairs under "pub quiz", "textbook" or no header all scored 48/53; the same pairs as bare `Q:`/`A:` 41/53;
  zero-shot never stopped. Variants that differ only in their header will tie, so offer different answer
  styles instead. (`olmicro-wgsl/results/qa_prompts_eval.json`)
- **A 275M general LM is not a zero-shot decision model.** Option log-prob scoring of Olmicro on Typed
  Decisions gave 0.31-0.33 (label prior 0.47) and 0.24-0.30 on decider_eval, with ECE 0.22-0.32; the chat
  fine-tune did not help. (`olmicro-decider/results/summary.json`)

### Test a vision model at the input size its card uses (unlimited-svg-pack)

- **A model trained at one input size can fail outright at smaller ones, bf16 included.** Unlimited-SVG (DeepSeek-OCR
  family) is run only at 2048 x 2048 in its card. At 512 both bf16 and 4-bit drew a blank-equivalent SVG (SSIM equal to
  an empty render), which first looked like a quantization failure; at 1024 shapes landed in the wrong places. Score
  quantization at the native size, and run bf16 beside it before blaming the quant.
  (`unlimited-svg-pack/results/sizes.json`)
- **Round-to-nearest 3-bit codes on MoE experts broke generation** (eos after 4 tokens on one image) where 4-bit per
  32 weights cost 0.03 SSIM and int8 per row cost nothing. (`unlimited-svg-pack/results/quality.json`)
- **Score a generated SVG over the image's own area**, not the padded square: the model draws the gray padding as
  anything, and a blank white render already scores SSIM 0.73-0.81 on clean graphics, so report that floor beside
  the scores. (`unlimited-svg-pack/run/score_svg.py`)
- **Lazy expert loading needs routing to be concentrated, and Unlimited-SVG's is not**: prefill touches ~55 of 64
  experts per layer and one image's decode needs ~49 for 95% of its routing weight. Measure coverage before building
  a loader. (`unlimited-svg-pack/results/keep.json`)

### A vocabulary edit for a sparse model, and what to fuse with it (shimmer-corpus-overlay)

- **Ask a small model for aliases of the corpus's fragmented terms before building a dictionary by hand.**
  Claude Haiku, sent 2,864 terms from the MSD catalog with one sentence each, returned an alias list that
  scored 0.864 recall@10 as a Shimmer overlay against 0.842 for the HGNC-plus-catalog dictionary
  (+0.022 [-0.002, 0.043]) and 0.623 stock, for $0.11. It works where the model knows the names (genes,
  proteins); names no model has seen were not tested. (`shimmer-corpus-overlay/results/msd.json`)
- **Append the concept token after the surface instead of replacing the surface.** The development grid
  picked append for every arm on all three sets (replace scores were not kept). The same hand dictionary
  scored 0.842 appended here and 0.806 replaced in the `shimmer/domain-msd` harness, which differs in other ways. (`shimmer-corpus-overlay/results/msd.json`)
- **Do not use embedding neighbours as synonym links in a catalog.** Links to the 8 nearest terms in blink-8M
  or Ettin-17m cost 0.015 recall@10 on MSD. Sentence
  co-occurrence (PPMI) links added 0.020. (`shimmer-corpus-overlay/results/msd.json`)
- **A synonym edit pays only where queries and documents use different names.** On SciFact and NFCorpus every
  overlay was within 0.006 nDCG@10 of stock but the alias list on SciFact (+0.012). Measure the stock
  model's per-form recall first. (`shimmer-corpus-overlay/results/scifact.json`)
- **A weak single-vector embedder still adds to Shimmer in fusion.** Ettin-17m at 128 tokens scores 0.18
  below Shimmer on SciFact alone and adds 0.016 fused (0.026 with its text-only LoRA). z-score fusion over
  each side's top 100; the partner weight picked on development queries was 0.5 for 8 of 14 fusions on
  SciFact and ranged from 0.125 to 4 on NFCorpus. BM25 fused in adds as much on SciFact (+0.015) and less
  on NFCorpus (+0.002). (`shimmer-corpus-overlay/results/partners_scifact.json`)
- **Try MaxSim over an embedder's token states before training a late-interaction head.** The packed
  Ettin-17m, untrained for it, scored 0.587 on SciFact that way against 0.510 pooled (+0.077 [0.043, 0.108]); the trained
  `mxbai-edge-colbert-v0-17m` scores 0.731. (`shimmer-corpus-overlay/results/partners_scifact.json`)
- **Without labelled queries, add a Shimmer overlay at row weight 1.** The alias list's best weight on MSD (8)
  costs SciFact 0.09 nDCG@10 below stock; at 1 it scored at or above stock on all three sets' development
  queries. (`shimmer-corpus-overlay/results/g_sweep_dev.json`)
- **Order ties explicitly when a list feeds a cache or a batch.** `Counter.most_common` orders equal counts by
  insertion, which for strings collected through a set follows per-process hash randomisation; the term
  batches sent to Haiku changed between runs until ties were sorted by key. (`shimmer-corpus-overlay/mine.py`)
- **`pip install pylate` downgrades torch.** It pulled torch 2.11.0 over 2.15.0; reinstall the CPU wheel
  after it.

### A static sparse model's quality does not come from its distillation teacher (shimmer-teacher)

Shimmer, a sparse retrieval model with no network at query time, gives each vocabulary token a "code": a weight for
the token itself plus links to related tokens. Both are a closed form of a static embedding table (blink-8M): the
token's norm is its weight, and its nearest neighbours are its links. On four BEIR sets (nDCG@10), the weights alone
score like corpus IDF and level with BM25 (0.409 vs 0.410), and the links add the margin (0.425). Taking the links
from EmbeddingGemma-2 instead of blink-8M (each token embedded on its own, cosines quantile-matched to blink's) costs
0.005, and EmbeddingGemma-2's unit-norm outputs carry no weights. Before proposing "same recipe, stronger teacher" for
a static model, check what shaped the table you want to beat: blink-8M's was shaped by contrastive training on 96M
pairs, not by its bge-base teacher. A token-at-a-time distill also gives a word fragment (`##ing`) the same vector as
the whole word (`ing`). See
[`shimmer-teacher/RESULTS.md`](shimmer-teacher/RESULTS.md).

### A curated-page lift beats the choice of fusion when few targets sit among many snippets (uc-ontology-poc)

Unity Catalog's ontology branch searched 174 curated pages and 6,108 synced snippets with one ranker. On 207
held-out queries, the right page reached the top five 42% of the time with the branch's ranker, 61% with the
leaf-ir embedder alone and 57% with a z-score hybrid of two-field BM25 and leaf-ir. Adding a fixed 2.0 to every
page's fused score took the hybrid to 91% and left snippet recall where it was (0.55 against 0.56). A snippet that
quotes a term often outscores the page that defines it, so the type of document needs its own term in the score.
Ranking the short pages first also halved an agent's input tokens per question (Haiku 51k to 23k) at the same
accuracy. Four smaller lessons from the same run:

- **An all-terms keyword search returns nothing for a full sentence.** The branch's ranker scored 0.0 on 140
  question-form queries; any OR-ed lexical or dense ranker scored above 0.88.
- **Check a gazetteer linker before adding a span model.** Against a closed catalog of repos, skills,
  experiments and papers, a gazetteer with an ambiguity test (one piece in the Ettin vocabulary, three
  characters or fewer, ALLCAPS of a lowercase id) and a context score reached F1 0.90; GLiNER spans added 0.01
  and produced 2 of 6,948 links alone. Their value was the list of frequent names with no entity yet.
- **Score a one-pass LLM gold against a second pass first.** Sonnet agreed with itself at F1 0.85, which caps
  what any linker can show against that gold; the linker's 0.91 on the test half already exceeds it, so its
  remaining errors are within the gold's own noise.
- **A search wrapper that returns None on a transport failure must not count it as a miss.** A server that
  died mid-run read as recall 0.114 instead of 0.379 until the wrapper raised on None.

See [`uc-ontology-poc/README.md`](uc-ontology-poc/README.md).

### A drafter that never saw the work writes findings, not a changelog; it does not make the post short (fresh-writer-posts)

- **Cut the chronology out of what the drafter sees.** A writer agent given only a reader-shaped findings file
  (thesis, ranked findings, design, limits, terms) produced posts that four blind judges read as reports of
  findings in 12 of 12 pairings with the changelog-like originals. The findings files were nearly as long as the
  write-ups they came from; leaving out the round-by-round log was the part that mattered.
- **Shape is not length.** The same drafts ran 940 to 1,030 words with 46 to 111 numerals, and a post Oskar had
  directed beat one of them on readability 4 of 4. Selection has to happen in the findings file, before the writer
  sees it.
- **Fact-check a compressed hand-off.** Each round of compression lost a qualifier or invited a misreading:
  0 to 3 errors per draft, including one wrong answer from the worker itself.
- **A subagent's transcript can start with a record that is not its prompt.** A guard that read the first JSONL
  line of `<session>/subagents/agent-<id>.jsonl` as the prompt found an `attachment` record instead (2026-12-17) and
  denied every call. Read the first `type: user` record with content.

See [`fresh-writer-posts/RESULTS.md`](fresh-writer-posts/RESULTS.md).

### A WebAssembly ViewModel behind a JavaScript view, and when Rust beats V8 at in-memory search (wasm-viewmodel-preact)

Measured on 91,054 synthetic CRM accounts (search text of about 36 bytes per row) in headless Chromium 158 on a
4-CPU cloud machine.

- **Cross the WASM-to-JS boundary once per update, as a JSON snapshot of what the screen shows.** A snapshot of 26
  visible rows, the stage counts and the selected item's buttons was 4.5 KB, and serializing, decoding and parsing it
  took at most 0.04 ms, against 0.9 ms for Preact's render. A view that calls into WASM per field or per row was not
  measured.
- **WebAssembly beats V8 at substring search only with SIMD; the best case also needs a one-buffer scan.** Lay every
  row's search text end to end in one buffer, run `memchr::memmem::Finder` over it once per term and mark matching
  rows in a bitset. Built with `-C target-feature=+simd128`, that took a median 0.63 ms over eight selective queries.
  Without SIMD it took 3.53 ms, slower than the same algorithm in JavaScript (`indexOf` over one joined string,
  2.21 ms). Per row, `str::contains` (9.4 ms without SIMD) was slower than `includes` (6.8 ms). Before crediting
  WASM for a speedup, write the JavaScript version with the same algorithm: here the algorithm alone made
  JavaScript 3.1 times faster.
- **Ship a SIMD build and a plain build, and choose at load with `WebAssembly.validate`.** The probe module
  `AGFzbQEAAAABBQFgAAF7AwIBAAoKAQgAQQD9D/1iCw==` (base64, from the wasm-feature-detect library) validates only where
  SIMD is supported. Probe bytes assembled by hand can fail to validate even where SIMD works, so reuse this one.
- **Rust structs with a heap `String` per text field are not smaller than V8 objects.** The rows (a 52-byte
  struct with name, company and city strings), per-row search strings and one sort order took 13.8 MB in Rust and
  7.8 MB on the V8 heap. V8's `JSON.parse` shares repeated short string values: in Node 22, 182,108 values drawn from
  1,600 strings took 5.84 MB less than unique ones. Test memory claims on data with realistic cardinality, or pack
  the Rust text into one buffer.
- **To weigh a JavaScript copy of parsed data, release the JSON text before the second heap reading.** Read
  `performance.memory.usedJSHeapSize` after `gc()` before parsing, set the text to null once the copy is built, then
  `gc()` and read again. Otherwise the text may or may not be collected between the readings, and the difference
  moved between 5.7 and 13.2 MB from run to run.
- **Measure a Rust heap inside WebAssembly with a counting `GlobalAlloc` that wraps `System`.** It reports live and
  peak requested bytes (`vm/src/lib.rs`, `Counting`). `memory.buffer.byteLength` cannot do that: linear memory grows
  in 64 KiB pages and never shrinks, so it stayed at 27.5 MB while the heap in use was 18.0 MB, as
  [`kokoro-web`](kokoro-web/RESULTS.md) found for onnxruntime-web.

See [`wasm-viewmodel-preact/RESULTS.md`](wasm-viewmodel-preact/RESULTS.md).
- **For integer counting over typed rows, expect WebAssembly to gain less than for search.** A crossfilter pass that
  recounts a histogram, stage, owner and city bars over 91,054 rows took a median 0.6 ms in Rust and 1.1 ms in
  JavaScript over typed arrays (1.8 times), with JavaScript row objects about as fast as the typed arrays. The search
  scan gained more from SIMD (10.8 times over per-row `includes`), probably because a loop of integer comparisons
  and increments leaves SIMD little to do and V8 compiles it well; that explanation was not tested.
- **Let a canvas read per-item state straight from WebAssembly memory.** For 60,834 seats, the ViewModel keeps one
  byte of state per seat and exports its pointer and length; the canvas wraps that as a `Uint8Array` each frame,
  and only the panels go through a JSON snapshot. Recreate the view after `memory.grow`, which detaches the old
  buffer. After each filter keystroke, Rust rechecked every seat in 0.4 ms and a frame drew in 1.6 ms
  (`wasm-viewmodel-preact/seats/`).

### Attention-only KV reuse on a Mamba2 hybrid loses exact detail; composing per-file Mamba state restores part of it (cascade3-cartridges)

Nemotron-Labs Cascade-3-30B-A3B has 23 Mamba2 layers, 23 mixture-of-experts layers and 6 attention layers that use no
position encoding, so a file's attention keys and values can be computed once and pasted at any offset. Pasting only
those, with the Mamba state left as if the files were absent, answered 16 of 54 questions about the files, against
37 of 54 after reading them normally and 7 of 54 with no files. It kept which-file answers (8 of 12) and lost
parameter lists (2 of 32) and constants (6 of 10). Adding each file's effect on the Mamba state, composed per head as
h <- exp(sum dt*A)*h + S_file (A the head's decay rate, dt the step sizes the file produced, S_file the state the file
leaves from a zero start), answered 28 of 54: 12 of the 21 answers attention-only lost. That Mamba part costs a fixed
46 MB per file in fp32, against 6 KB per token of attention KV. Its state error grows with the number of files pasted
(relative error 0.19 for two files, 0.44 for ten), because each file is compiled without its predecessors. Compare
such reuse with a noise floor: the same tokens prefilled in different chunks, exact in real arithmetic, flipped the
grade of 4 of 54 answers in bf16 (net +2) at a median answer KL of 0.0047. HyPIC (arXiv 2607.01299) uses the same
composition; LinearKV (arXiv 2608.11231) reports that composing all cached states lowered quality on a Mamba-2 model.

### Colouring the houses of an American city from photographs (annarbor)

[`annarbor`](annarbor/RESULTS.md) is the 3D view of an Ann Arbor property map. It reuses the pipeline of `moco` with another area module.

- **Do not read house walls from orthophotos.** Seven years of 6 cm photos show each wall as a leaning strip about a metre wide, mostly eave shadow and shrubs. Against street photos of 623 houses the colours correlate at
  0.27 for lightness and brick looks like painted boards. Roofs and large buildings read well. Aerial photos taken at an angle give 0.63 (`annarbor/pipeline/compare.py`).
- **Ask the local library before asking for a street-imagery account.** The Ann Arbor District Library publishes about 9,600 dated, addressed street photos under CC BY-NC-SA, and 21 angled aerials. KartaView showed 278 of 28,152 houses and Panoramax none to speak of. Look for a photographer's
  collection in the library's or historical society's archive.
- **Take the vision model's paint-card colour over pixels measured in its rectangles.** "The colour as it would look on a paint card in neutral daylight" cancels the light of the day; the measured pixels do not. `gemini-3.5-flash-lite` cost $0.80 for 971 photos.
- **The lean of an orthophoto measures heights.** Buildings lean away from the camera's ground point by a fixed share of their height, about (p − c) / 3,300 m here. Fit that share per year on surveyed roofs, then slide the outline of a new building until it lies on edges in several years:
  median error 0.95 m on 216 buildings (`annarbor/pipeline/young.py`). Bound the result by the kind of building, since a few come out absurd.
- **Before training a model to find curbs, look through the line layers of the city's base map services.** Ann Arbor's cached base map has a layer called "Edge Of Pavement" with a code on each line, and one of the codes means a curb. The service documents none of them, but 25 close-ups of the aerial photo were enough to tell
  them apart (`annarbor/pipeline/streets.py`). The lines run around blocks and do not say which side is the street. To get areas, cast rays to both sides from OpenStreetMap's middle line, and all around at junctions.
- **Curb lines run straight across driveways.** Open them where paving from a parcel or impervious-surface map meets the street, and also wherever an OpenStreetMap service road crosses. With the paving alone, limited to 12.8 m wide, 1,116 of 4,239 service roads still met a curb, and 22 of 24 looked at were real entrances.
- **OpenStreetMap takes streets out of the road network while they are closed for construction.** They turn up as empty space between two surveyed curbs, outside all lots and gray in the photo: 90 pieces in Ann Arbor, 24 of the 25 looked at being streets.

### Building an American county from open data (moco)

[`moco`](moco/RESULTS.md) is a page with southern Montgomery County, Maryland, and Northwest Washington, D.C., in blocks of 1 km², for walking, flying and cycling.

- **Under trees, read the last laser returns as well as the first.** A pulse can bounce off a crown first and the roof last. A raster of the highest return per cell gives a house the height of the tree above it:
  without a correction, 11% of the houses under 400 m² in one leafy suburb came out over 12 m tall. With only that raster, this rule brought it to 1.6%. Fit a plane to the 3 × 3 cells (half a metre each) around every cell and call the cell smooth
  when the residual is under 0.1 m. Take the height that 35% of the smooth cells lie below as the roof, and drop cells more than 5 m above it. If few cells are smooth and that height is far above the building height in
  Overture Maps, use the Overture height (`moco/pipeline/roofs.py`).
- **Compare every fitted roof with the survey it was fitted to.** The roofs come from growing flat planes over the laser heights inside each outline. Cells that fit no plane take a neighbour's, and a steep neighbour then runs far
  past the roof: the National Cathedral became one slanted sheet. Where the fitted roof stands more than 1 m above the survey, use the survey. In one block of Washington, 19% of roofs had over 5% of their area more than 1.5 m too high without this and the next rule, and 5% with them.
- **Building outlines and lidar disagree by a metre or two, so an outline contains some ground.** A plane fit takes those cells for a low flat roof and draws a rim around the house. Leave out cells less than 1.8 m above the
  ground before fitting. In one block, 14.5% of roofs had a rim or a hole without this and 3.2% with it.
- **Overture Maps, an open map dataset, merges OpenStreetMap with machine-read outlines but drops lane counts, crossings and signals.** Read those from OpenStreetMap.
- **Look for the city's or county's planimetric or impervious-surface layer before inventing road widths.** These are outlines of asphalt and concrete drawn from aerial photos, often free on the ArcGIS server of the planning department. OpenStreetMap has middle lines, and a usual width for each class of road
  leaves trees and lamps on the asphalt. Moving trees and lamps out of the outlines, and leaving out trees with no room beside the road, cut the trees standing on a road from 24,491 to none and the lamps from 21,357 to 39 (`moco/pipeline/edges.py`).
- **To learn something that no map lists, train on the places where other maps leave little doubt.** Nobody had recorded which roads of the county have a kerb. Roads with a sidewalk right beside them nearly always do, and rural roads without one nearly never do. A small net trained on aerial photo strips from those two groups scores how much an edge looks like a kerb, and was right on
  33 of 37 stretches that Claude judged by eye. Judge a few dozen by eye before training, and train on nothing from the same map squares. Use them to choose the score above which an edge counts as a kerb, because kerbs are not as common among the remaining roads as in the two groups (`moco/pipeline/kerbs.py`).
- **Plant grass from a picture of the ground taken from straight above.** Render the ground around the camera with an orthographic camera into a small target: colour, where grass grows (in the alpha channel), and depth. Draw the blades as instances of a few square tiles, and let their vertex shader read place, height and colour
  from it. The blades then follow any ground the page can draw and stop at sidewalks. Move that camera in whole pixels of the picture, or blades jump each time it is redrawn. Pass the position of each tile relative to the viewer from JavaScript, because a 32-bit float is only 2 mm fine at 20 km from the origin, about the width of a blade
  ([`turf.js`](https://github.com/oaustegard/oaustegard.github.io/blob/main/fun-and-games/moco/js/turf.js)).
- **To raise a kerb on ground that is one coarse mesh, add a strip instead of refining the mesh.** The mesh and everything that stands on it stay as they are, and only the blocks near the camera need strips. Build a face, a top, and land that falls back to the mesh within a few metres, and draw it with the shader of the ground so that the colours match. A block of 1 km² with 14 to 32 km of kerb
  takes about 0.1 s in a web worker and 1 to 3 MB of memory, with nothing more to download ([`raised.js`](https://github.com/oaustegard/oaustegard.github.io/blob/main/fun-and-games/moco/js/raised.js), measured by `moco/pipeline/kerb_check.mjs`).
- **A page that logs to a server should take private data out of the address before the logger loads.** Browsers never send the part after the `#`, but a logging script can read and send it. The `moco` page accepts links with a whole
  bike ride in that part. An inline script placed first copies `location.hash` and clears it with `history.replaceState`. Test it by searching every outgoing request.

### Rebuilding a Norwegian city from open data (bergen)

[`bergen`](bergen/RESULTS.md) is a three.js page of central Bergen to walk and fly through, built from a laser survey, OpenStreetMap
and two photographs.

- **Take heights and tower positions from the laser survey, and footprints, roads and routes from the map.** Kartverket's surface
  model at hoydedata.no is open, and covers central Bergen at 25 cm resolution. It shows two cable-car towers up to 14 m from
  where OpenStreetMap has them, which is enough to run the rope into the hillside.
- **Colour the buildings from one hilltop photograph.** Fit a camera (position, angles, focal length) so that the surveyed
  buildings land on their pictures, then read each wall's and roof's colour through it (`camera.py` and
  `colours.py` in `bergen/pipeline/`). One picture coloured the walls of about one central building in eight. Street photographs are rarely both
  openly licensed and straight-on.
- **Check moving things numerically.** Make every position a function of time, step the time through a full round trip, and test each
  position against the ground height and the coastline (`bergen/pipeline/check_motion.js`). It takes seconds, and catches a boat
  that crosses a building for part of its route, which still pictures can miss.
- **When ground is raised to keep it above the sea, raise the lakes with it.** A minimum ground height keeps low quays
  clear of the water surface, but it covers any lake whose surface lies below that minimum.
- **Merging road lines joins the two carriageways of a divided road into one line that turns back on itself.** GEOS `linemerge` joins any two lines that meet at a point where only two of them end, and where a
  divided road becomes a two-way one, those two are the carriageway in and the carriageway out if the two-way road was merged apart from them. Simulated cars then make a U-turn there, and those on the two-way road vanish. Cut one-way lines where the heading turns
  more than 100 degrees, and join lanes by direction of travel (2026-12-26, `js/routes.js` of the `bergen/` page, checked by `bergen/pipeline/check_routes.mjs`).

### Comparing vector codecs (pca-trellis-codec)

[`pca-trellis-codec`](pca-trellis-codec/RESULTS.md) compresses embedding vectors for search and compares the result with remex, FAISS's indexes
and SAQ, by recall at equal bytes.

- **Run the closest published method, from its authors' code, before stating a gain.** The first two rounds named SAQ as prior work without running it, and reported 8 to 16% fewer bytes than the best alternative.
  SAQ, modified, then came within 4% of the trellis or beat it on size, and searched about 60 times faster.
- **Tune the baseline as far as the new method, and check its code for bugs first.** Against SAQ with its authors' settings, the trellis needed up to 22% fewer bytes on the EmbeddingGemma 2 vectors. Storing its side numbers as compactly
  as the trellis does, letting it use more segments and correcting its planner's error estimate removed nearly all of that. One line in the released code also discarded every segment coded at 1 bit per axis.
- **Time the search as well as counting the bytes.** At 98 bytes per vector, the trellis was slower than comparing the uncompressed vectors.

- **Give the baselines the same preprocessing as the new method.** The trellis code needs about 40% fewer bytes than remex, but only 8 to 16% fewer than the best alternative that also runs on principal axes.
  Without that second comparison, a gain that any method can have from the axes is credited to the trellis.
- **Interpolate each method's recall-against-bytes curve on its own, then take the best.** One curve drawn through the best points of several methods can fall below the curve of one of them.
- **Count the tables that the corpus shares, and state the corpus size next to the total.** 390 KB of tables is 4 bytes per vector at 100,000 vectors and about 80 at 5,000.
- **Test an encoder by its error as well as by a round trip.** A round trip shows that the decoder reads what was written. It cannot show that the encoder chose well, so compare the error with plain rounding,
  including on short vectors and at many bits per axis.

### Predicting what a listener hears (model-ear)

[`model-ear`](model-ear/README.md) is a simulated human ear that predicts what people will hear in audio illusions, which a web page then
plays to listeners.

- **Generate a sound as sample arrays that the web page and the analysis share.** One plain JavaScript file, run by the browser and by
  Node, guarantees that the sound analysed is the sound played.
- **To move an all-pass filter without colouring noise, use the normalised lattice.** Its steps are rotations, so white Gaussian noise
  stays white however fast the coefficients change (checked over 400 seeds in `model-ear/check_white.js`).
- **An autocorrelation pitch model has no lower limit of pitch of its own.** It follows a repeating click down to the longest lag it
  searches, so a "rhythm becomes pitch" boundary read from it is the search setting.
- **Measure every harmonic after a filter before saying that one is gone.** Listeners, and pitch models, reconstruct a missing fundamental
  from its harmonics, and a partly filtered second harmonic is enough to keep the original pitch.
- **Test a quiz by answering with its answer key.** Compare answers by option number: comparing the displayed text marks a right answer
  wrong as soon as the two wordings differ, and a test that gives arbitrary answers does not notice.

### Showing counts as areas in a picture, and lighting it as glass (raven-window)

[`raven-window`](raven-window/README.md) shows 10,698 memories as a stained-glass raven, with the same area for each.

- **Adjust the weights of a Voronoi diagram to get areas that match counts.** After each pass, raise a cell's weight by the area it lacks and lower it by the area it has too much of, and move the sites only in the first three quarters of the passes. With 80 passes the panes came within 1.4% of their share on average before the lines were smoothed.
- **Put the stretch in the pixel, not in the cell.** When each pixel measures distance along the direction of the feather it lies on, cells follow a curved wing without any cutting afterwards.
- **Large regions can come apart; check that each is one piece.** A stretched, weighted cell may have islands. Giving the islands to their neighbours costs area, so choose among several starts by the share of loose pixels.
- **Coloured glass looks deep only beside bright glass.** With all panes equally bright the window looked like pastel tiles. Raising the pale panes, cutting the dark ones to a few percent, and lowering the glow over the lead fixed it.
- **Test published data for what it must not have.** `raven-window/tests/window.test.mjs` fails on any key or word in the data file that is not on a short list, so that a later change to the program cannot let private text through.

### Fitting a pattern into any outline, and animating it (floral-fill)

[`floral-fill`](floral-fill/README.md) divides a shape into cells, puts one leaf or flower in each, and bends the same pattern around a flying bird.

- **Test "nothing overlaps" on the outlines that are drawn.** Fill every part into a grid of 3 by 3 samples a pixel, store which part owns each sample, and count the samples that two parts claim.
  A test on the cells or on bounding circles misses a leaf that bends out of its cell.
- **Limit the cell size by area divided by outline length.** For a stroke that ratio is about half its width. `floral-fill` keeps the cell radius below 1.15 times it, because a stroke narrower than one leaf gets no pattern at all.
- **When cell sizes vary fast, check a part along its whole length.** `floral-fill` tested each leaf at six points. With equal cells that was enough; with cells that shrink over a short distance, a few leaves passed between the points and lay across their neighbours. A test picture with fine stripes beside plain colour brings this out.
- **For an animation with a speed control, add up the phase frame by frame and ease the speed.** Computing the phase as time multiplied by speed makes the picture jump whenever the slider moves.
- **To make a cell pattern follow given lines, move the cells' corners onto them.** `floral-fill` places no point closer to a border than 0.4 of a cell, gives each cell the shape its point lies in, moves every corner between cells of different shapes to the nearest point of the border between those shapes, and then draws the border itself as the edge. The borders come out exact and complete, and the rest of the generator is unchanged. Trimming a finished pattern at the border would have cut leaves in half.
- **Find the shapes in a photo by merging patches, with the size of the smaller one in the price.** Joining the two regions with the least colour difference first swallows eyes and leaves slivers of shadow. The square root of colour difference times edge step, times the smaller region's share of the picture to the power 0.3, left eyes, lips and a nose as shapes of their own among 58, in a painting, a photo and two more portraits. (`floral-fill/web/outlines.js`)
- **Give each repeating thing its own clock and draw it from its age alone.** The flowers in `floral-fill/web/season.js` wither, shed and bud this way. Petal paths come from an antiderivative of the wind speed, so nothing is stored per petal, a saved picture matches the screen, and a test can check that the cycle closes and that no point jumps.
- **Move many small parts from one figure to another along the cheapest pairing.** Pairing by least total squared distance makes a morph look like a flow, because close neighbours stay close. A shrink factor for pairs that come too near took care of the rest: at most 1.2% of the area overlapped. Outline points moved one by one gave jagged strokes; wearing a stroke away with a line in the page's colour was smooth.
- **Find sudden jumps by comparing each frame's change with the changes around it.** `floral-fill/run/smooth.cjs` steps the clock by hand and divides the change between two frames by the median of seven, three on each side and itself.
  A steady movement stays near 1, and one part that suddenly appears in front of another stands out.
- **Price exact all-pairs over tens of thousands of embeddings before reaching for a GPU — the CPU figure is seconds, and the GPU's lead over it is one order of magnitude, not three.** The full exact top-10 graph over 55,314 × 768 fp32 vectors takes **36.7 s** on four container vCPUs (numpy + OpenBLAS sgemm, 64.1 GMAC/s over 2.35e12 multiply-adds) and **2.42 s** in a browser tab on an M-series Mac (WebGPU, 971 GMAC/s) — a factor of 15. A second CPU pass that histograms all 1,529,791,641 pairs takes 25.5 s. At 50,000 rows the CPU is 26.8 s and the GPU about 2 s, so an estimate of "hours of numpy" for this shape is wrong by a factor of 270 and "about 20 seconds on a GPU" by 10. Stream row tiles and keep only top-k, a thresholded edge list or an accumulated statistic: the n×n matrix here would be 12.2 GB. (`exact-allpairs/run/exact_knn.py`, `run/exact_edges.py`, `results/gpu_timing.json`)
- **At this scale a WebGPU all-pairs job spends more time fetching the corpus than multiplying it, and small sizes never reach the device's throughput.** The 55,314-row job above was 9.2 s end to end, of which 2.42 s was compute and most of the rest a 170 MB fp32 download from R2. Measured throughput climbs with n — 759, 911, 948, 971 GMAC/s at n = 8,192, 16,384, 32,768, 55,314 — so a kernel benchmarked at 8k rows understates itself by 22%, and a page that recomputes a graph the visitor could have downloaded trades a 2 s compute for a longer transfer. Two independent exact f32 implementations (numpy and WGSL) agree on only 0.9990 of top-10 slots on this corpus, the same order as the f32-against-f64 slack, so do not treat a cross-implementation disagreement at 1e-3 as a bug. (`exact-allpairs/run/bridge_job.js`, `results/gpu_timing.json`)
- **Recall of a compressed index is a property of the corpus's similarity spread, not of the codec alone — measure the pair distribution before trusting a published recall number.** The same remex 2-bit configuration (single corpus mean, centred estimator) scores 0.913 recall@10 on 100,000 Quora EmbeddingGemma 2 vectors and **0.850** on 55,314 EmbeddingGemma 2 vectors of Bluesky posts at the same d. The reason is in one histogram: 99.8% of all 1.53e9 pairs fall in a band 0.283 wide (0.447 to 0.730) around a median of 0.580, so the gaps between competing candidates are smaller than a 2-bit quantizer's error. A codec benchmark on a corpus with wider spread transfers to yours only as an upper bound. (`exact-allpairs/RESULTS.md` finding 5)
- **The same compressed codes can be excellent at near-duplicate detection and mediocre at top-k ranking; do not carry one number over to the other job.** At 2 bits a dimension, deciding "cos ≥ 0.90" over 1.53e9 pairs gives recall 0.996 and precision 0.972 (89 false positives), while recall@10 on the same corpus is 0.850. Near-duplicates sit far outside the bulk of the distribution and a coarse code separates them; top-10 neighbours sit inside it. (`exact-allpairs/run/dedup.py`)
- **A mutual-kNN partition is far more robust to compression than recall@k suggests: judge a clustering index by the partition, not the ranked list.** At k=10, 2-bit codes keep 0.862 of the exact mutual edges and produce 6,497 components against 6,094, 6.6% more, with the giant component 0.8% smaller — 14% of the neighbour relations move and the partition shifts by a third as much; the percolation point (largest component 231 at k=3 to 32,207 at k=5) is identical for fp32, f16, int8 and remex at 1, 2 and 4 bits. The arms separate below percolation, where the 2-bit giant component is 38% smaller. (`exact-allpairs/run/structure.py`)
- **float16 storage is not an exact index.** Keeping a corpus as f16 and scoring it against fp32 queries costs 0.0024 of the exact top-10 (recall@10 0.9976, top-1 0.994) on 55,314 × 768 vectors — about one neighbour slot in 420. Halving a page's download that way is a real tradeoff, so do not describe the result as exact. Note also that fp32 is not bit-exact against float64: ordered top-10 agreement 0.9980, set agreement 0.9996, so any recall measured against an fp32 ground truth carries 4e-4 of slack. (`exact-allpairs/results/approx_arms.json`, `results/verify_f64.json`)
- **webgpu-kit's `knnWGSL` exceeds the default workgroup-storage limit at d=768, and the failure is silent.** At d=768, K=11 and 256 lanes it needs 36,864 B of workgroup memory against WebGPU's 16,384 B default. `createComputePipeline` does not throw: it returns an invalid pipeline, Chromium logs the reason as a console *warning*, and every dispatch using it is dropped, so the output stays zeroed, the page appears to run, and it verifies at 0%. Request `maxComputeWorkgroupStorageSize` from the adapter along with the buffer limits, pick the largest power-of-two workgroup that fits what is granted (`QB*d*4 + 8*WG*K + 8*WG` bytes), and wrap `createComputePipeline` in `pushErrorScope("validation")` so the failure raises. (`exact-allpairs/web/knn.js`)
- **To run a corpus larger than one storage binding through `knnWGSL` without editing it, window the docs and bind the query tile at `q0 = 0`.** The kernel indexes both its query array and its output by `q0`, so a query window cannot be bound at an offset; binding only the tile with `q0 = 0` makes both tile-local, and `copyBufferToBuffer` moves each tile's result into the full output. Self-exclusion then has the wrong row, so ask for k+1 and drop the row itself afterwards. Merging per-window top-k lists on the CPU costs n·k·W comparisons and was verified by forcing three windows over a corpus that fits in one. Size the window from the adapter's granted limit rather than the spec default: Metal 3 on a Mac grants 4,294,967,292 B, so a 170 MB corpus never windows there and the path goes untested on the machine you measure on. (`exact-allpairs/web/knn.js`)
- **The right null for a kNN graph's path lengths is its own degree sequence rewired, not log n / log k — and a mutual-kNN graph's degree is nowhere near k.** The mutual-10NN graph of 55,314 embeddings has mean degree **4.33** in its giant component, not 10, because an edge survives only when both rows pick each other. Count the edges the graph the degree belongs to: 105,958 mutual edges in all, of which the giant component holds 103,369 over its 47,733 nodes (86.3% of rows, 5,338 singletons) — 2E/V over the whole edge set reads 4.44 and is the wrong pairing. Its median path is **10 hops** and its diameter **26** — exact, from one BFS per node over all 2.28e9 ordered pairs. A Maslov–Sneppen double-edge swap that preserves every node's degree gives median **7** from 2,000 sampled sources, so the geometry is worth 1.43x on the median; the null's longest sampled path is 14, which bounds rather than measures the ratio on diameter. Decompose the gap rather than assigning it: of the 5.2 hops between log(n)/log(k) ≈ 4.8 and the measured 10, scarcity of mutual neighbours accounts for about 2.2 and poor expansion for about 3.0, so quoting the naive baseline mis-attributes the larger share. (`exact-allpairs/run/hop_distance.py`, `run/null_rewire.py`)
- **One top-k list is three graphs, and the edge rule moves path length more than the geometry does.** From the same exact top-10 index over 55,314 posts: *mutual* (both pick) 105,958 edges, 86.3% connected, median 10 hops, 25.5% of random corpus pairs with no path; *directed* (follow out-edges) median 7, 8.5% unreachable; *union* (either picks) 447,182 edges, 99.9% connected, median 5, 0.2% unreachable. Switching rule is a 2x swing on the median and a 100x swing on how often a pair is unreachable, against 1.43x for the geometry. Any statement about distance in a kNN graph — a path length, a connectivity claim, a graph-based reranker's hop budget — names the rule first, and a page that walks such a graph should offer the user both. (`exact-allpairs/run/walk_graphs.py`, `results/walk_graphs.json`)
- **Exact all-pairs hop distributions on a 50k-node graph cost minutes, so do not sample one without checking.** One unweighted BFS from each of 47,733 nodes over 105,958 edges takes **about 7 minutes** (412 s and 437 s on two runs) with `scipy.sparse.csgraph.dijkstra(unweighted=True)` in chunks of 800 sources, keeping only an aggregated histogram and a per-source eccentricity — never a distance matrix, which would be 18 GB. That buys the exact median, the exact diameter and the exact radius. 2,000 sampled sources take 14 s and gave a mean within 0.02 hops of the exact one here, so sampling is fine for a median and wrong for a diameter (a sample's max is a lower bound). (`exact-allpairs/run/hop_distance.py`)
- **Ranking a corpus by distance-to-kth-neighbour finds its odd register, not its odd ideas — check what the outliers are made of before shipping the list.** The 200 rows with the most distant tenth neighbour in a 55,314-post Bluesky corpus are image descriptions: 62.3% carry image alt text against 8.0% of 200 random rows, and 54.3% are more alt text than post against 4.0% (199 of each arm still fetched from the API; the fractions are over those, not over 200). The 200 rows with the *nearest* tenth neighbour run 13.5%, so it is a gradient along the isolation score rather than a quirk of one tail. The harvest rule concatenated post text with alt text, and alt text is a different genre from the rest. Any "most unusual item" feature over a corpus with mixed text sources surfaces the sources. The check is cheap: re-fetch the top-n and a random n and measure what share of each item's text came from each source. (`exact-allpairs/run/lonely_alttext.py`)
- **A page that needs a kNN graph in memory downloads the graph, not the vectors — the ratio is about 77x.** 55,314 x 768 fp32 is 169.9 MB; the exact top-10 indices that come out of it are 2.2 MB as uint32, and the scores another 2.2 MB. A GPU kernel that recomputes the graph in 2.4 s is the wrong component for an interactive page even when it exists and works, because the download dominates. Ship the finished artefact, state on the page that it was computed elsewhere, and keep the kernel for the page whose subject is the computation. Corollary for text: ship the exact string the embedding was computed from, not the full document, so the cosine shown is the cosine between the lines the reader sees (55,314 200-character snippets gzip to 3.5 MB). (`exact-allpairs/walk/web/graph.js`, `run/pack_walk.py`)
- **Test a browser page's graph code under node by stubbing `fetch` with local files, and assert its numbers against the offline measurement.** `globalThis.fetch = async (url) => ({ ok: true, headers: { get: () => ... }, arrayBuffer, json, text })` reading from a directory lets the page's own ES module run headless, so its adjacency construction, BFS and search are checked against the python result in seconds with no browser: edge counts, component counts, hop medians, every path step a real edge, every search hit holding the term. It caught nothing here, which is the point — the page's 105,958 and 447,182 edges matching scipy's exactly is what makes the page's numbers quotable. Load a page's data from `http://localhost:8000`, never `file://`: an R2 CORS rule that allows localhost rejects the `null` origin a `file://` page sends, and the page then hangs with no error. (`exact-allpairs/run/test_walk_graph.mjs`)
- **A streaming all-pairs pass that counts a strip of the similarity matrix counts its leading square twice.** `X[s:e] @ X[s:].T` holds pair (i, j) at both (i, j) and (j, i) whenever both indices fall inside the strip. Mask the lower triangle of the leading square, not just the diagonal, and assert the final count equals n(n−1)/2 — that assertion is what caught it. (`exact-allpairs/run/exact_edges.py`)

### Measuring joint angles from video (bike-fit)

[`bike-fit`](bike-fit/RESULTS.md) reads a cyclist's knee, hip and back angles from a phone video, with RTMPose or MediaPipe finding the joints.

- **For a person seen from the side, use RTMPose-m.** It never confused the near and far leg on five test videos, and its knee error varied by 1.3 to 1.5° from frame to frame. MediaPipe Pose comes in three sizes: lite confused the legs in 8 to 26% of frames, full in 6 to 17%, and heavy, the largest, in at most 0.6%, but heavy's knee error varied by 4 to 5°. The RTMPose version trained on the Halpe-26 set of joints includes heels and toes.
- **RTMPose needs no person detector when there is one person.** Run it on the whole frame, take the box around the joints that score above 0.3, and run again: two passes find the person, and after that the last frame's joints give the box. On an empty frame every score stayed below 0.21.
- **For a repeating movement, fit each joint as a smooth function of the phase over all cycles, and read the largest and smallest angle from that average.** The maximum over single frames is the noisiest frame. Four harmonics were enough for pedalling, and using every second frame gave the same angles within 1.5°.
- **Draw a figure with known joints to test a pose model.** `bike-fit/test/rig/` films a 3D rider from any side and writes down the true joints. It showed a steady 5° error that comparing two models would not have shown. A drawn body differs from a person, so do not subtract that error from real measurements.
- **Take the frames you will want to show while the video plays.** Seeking a recording made by `MediaRecorder` is unreliable, and the right frame is known only after the analysis. `bike-fit` keeps a JPEG of every analysed frame and at the end drops all but those from three turns of the crank. The result needs no video, and each picture belongs to exactly one set of joints.
- **Slow the video down so that the model sees every frame.** Set `playbackRate` from the time that one frame takes, and read the frames with `requestVideoFrameCallback`. Leave a margin: for 30 fps video, choose the rate at which the model could handle 36 frames per second of video. Without it, an analysis ends just after the next frame has come, and every second frame is lost.
- **webgpu-kit has no HardSigmoid.** Write it as Mul, Add and Clip when exporting (`bike-fit/models/export_fp16.py`). Weights stored as float16 behind a Cast halve the download; the kit computes the Cast once, at load.

### Running COBOL, or any language that compiles to C, from one web page (raven-fjord)

[`raven-fjord/cobol`](raven-fjord/cobol/README.md) is a renderer in COBOL, translated to C by GnuCOBOL and compiled to WebAssembly by Emscripten.

- **GnuCOBOL calculates in decimal, even on floating-point fields.** A `COMPUTE` on `COMP-2` fields (double precision) goes through GMP, a library for large numbers, and took about 0.6 µs per operation, and `FUNCTION EXP` more than 50 µs. `gnucobol-machine-arithmetic.patch` in that folder gives the compiler an option, `-fmachine-arithmetic`, which writes plain C arithmetic when all fields are binary or floating point. To find statements that still take the slow way, search the generated C for `cob_decimal`, `cob_add (` and `cob_intr_`. A single such line in an inner loop made a 1 s job take 37 s.
- **To show the exact bytes of one function, build with Emscripten's `--profiling-funcs`.** It adds a list of function names at the end of the file. Read each function's position from that, then cut the list off: nothing else moves (`make_page.py`, functions `bodies` and `without_names`).
- **A page can show that it needs no network.** With `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:">` the browser refuses images and requests, but runs inline scripts, WebAssembly and workers from `blob:` addresses, also in a file opened from disk. In Chromium, `<a download>` pointing at the page's own address saves the original file under this policy (not tried in other browsers).
- **GnuCOBOL's `USAGE POINTER` takes 8 bytes, although a WebAssembly address has 4,** because the compiler that lays out the fields is a 64-bit program. JavaScript that reads addresses from a COBOL record must step by 8 bytes.
- **WebAssembly is specified to give the same floating-point results on every device** (apart from the bits of a NaN) when the maths functions are compiled in, as Emscripten does. A checksum of the pixels after a fixed amount of work therefore tests the whole program, as long as the order of additions does not depend on which worker finishes first.
