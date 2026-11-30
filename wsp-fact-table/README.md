# wsp-fact-table

Tests one claim from Ok & Lee, *Weight-Space Programming Doesn't Need Transformers*
([arXiv 2611.22055](https://arxiv.org/abs/2611.22055)): that a table of plain-text facts written
by an LLM, read by a lookup the LLM designed, answers ARC science questions better than retrieval
over the same text. The paper compared the table with BM25 only. This experiment compares it with
[remax_kb](https://github.com/oaustegard/remax_kb) (dense, lexical and fused), lets small language
models read the retrieved facts, and repeats the exercise on a corpus whose facts no model can
know in advance. Issue: [#117](https://github.com/oaustegard/experiments/issues/117).

Result: the lead does not survive. On the paper's best table (54.4% of 3,530 ARC test questions)
remax_kb's fused retriever scores 55.5% and plain cosine similarity 59.3%. Small models that already
know the science gain 2 to 5 points from the table's facts. On invented events, a table that Opus
compiled from the documents serves a 0.6B reader as well as the documents do (94.8% both, up from
32.8% with no facts) at 4.8 times fewer characters. Details in [`RESULTS.md`](RESULTS.md).

The paper's table is a text file, one fact per line. Its lookup is a fixed scoring program the
LLM wrote alongside: for each answer option it finds the lines that best match the question plus
that option, applies some hand-written rules, and picks the best-scoring option. The paper's
authors released the text and the built models for Claude Opus 5.5.

The experiment has two reproduction gates and three arms:

- **Gates.** Rebuild the released table models and rerun the paper's BM25 baseline, and stop
  unless both match the published numbers.
- **Arm 1.** Index each released text with remax_kb and answer the 3,530 ARC (AI2 Reasoning
  Challenge) test questions by retrieval alone: each option takes the score of its best-matching
  line.
- **Arm 2.** Put the retrieved facts in the prompt of a small language model and let it answer,
  against the same model with no facts and with random facts.
- **Arm 3.** Have Opus compile fact tables from FictionalQA, a set of documents about 100
  invented events with four-option questions, and compare the tables with the documents
  themselves under the same retrievers and readers.

- [`RESULTS.md`](RESULTS.md): the answer, findings, method and log.
- [`PLAN.md`](PLAN.md): the pre-registration, committed before any arm was scored.
- [`prior_art.md`](prior_art.md): the literature search behind the arm 3 fixture and the
  related work on retrieval solvers and LLM-written corpora.

## Files

| file | what it does |
|---|---|
| `gate_table.py`, `gate_bm25.py` | rerun the paper repo's table models and BM25 solver and save each question's option scores. They execute code from the paper's repo, so they run inside `scripts/jail.sh` (no network, unprivileged user) |
| `common.py` | ARC loader in the paper's question order, released texts, paired bootstrap |
| `embed.py` | embeds every fact line and query once with a remax_kb embedder, checkpointed |
| `arm1.py` | builds a remax_kb index per released text and scores ARC options by their best line under each retriever |
| `arm2_build.py`, `reader_job.py`, `reader_score.py` | pick the facts for each prompt condition and render `reader_job.py` into `arm2_job_rendered.py`, run small base models on a Kaggle T4, score |
| `haiku_arm.py` | Haiku on 500 questions, with no facts and with retrieved facts |
| `arm3_prep.py`, `arm3.py` | sample 20 FictionalQA events, have Opus compile one fact table per event, score the tables against the raw documents |
| `summarize.py` | collects every arm into `results/summary.json` |
| `arm3/tables/` | the 20 compiled fact tables |
| `results/gate/` | gate outputs: logits of the four released table models and of the repo's BM25 |

## Reproducing

Paths below are relative to this directory. `<hub>` is a checkout of `oaustegard/claude-workspace`, a private repo; from it only `scripts/jail.sh` (a no-network sandbox) and `scripts/kaggle_job.py` (push, poll and pull a Kaggle script) are used, and any equivalent works. Needed: a Kaggle account with GPU quota for arm 2, and Claude Code access to Opus and Haiku for arm 3's writer and the Haiku run. The embedder is `leaf-mt` or `jina-onnx`; both were run.

```bash
# data: ARC (HF allenai/ai2_arc, revision 210d026f) and the paper's repo at c3324efa
D=data/hf/hub/datasets--allenai--ai2_arc/snapshots/main
for s in ARC-Easy ARC-Challenge; do mkdir -p $D/$s; for sp in train validation test; do
  curl -sSL -o $D/$s/$sp-00000-of-00001.parquet \
    https://huggingface.co/datasets/allenai/ai2_arc/resolve/210d026faf9955653af8916fad021475a3f00453/$s/$sp-00000-of-00001.parquet; done; done
git clone https://github.com/effl-lab/Weight-Space-Programming /tmp/jail/wsp && git -C /tmp/jail/wsp checkout c3324efa
mkdir -p data/wsp/text && cp /tmp/jail/wsp/bm25/text/{free,mem_assoc2}*-arc_blind_K0_r*.txt data/wsp/text/
mkdir -p /tmp/jail/wsp-out && chown -R nobody:nogroup /tmp/jail/wsp /tmp/jail/wsp-out

# gates (the paper's code runs only in the jail); copy /tmp/jail/wsp-out/* to results/gate/ afterwards
J="sh <hub>/scripts/jail.sh -C /tmp/jail/wsp -e HF_HOME=$PWD/data/hf -e WSP_DATA_ROOT=/tmp/jail/wsp-out --"
for m in free5-arc_blind_K0_r1 free-arc_blind_K0_r0 mem_assoc2-arc_blind_K0_r0 mem_assoc2_g5-arc_blind_K0_r0; do
  $J python3 $PWD/gate_table.py /tmp/jail/wsp-out opus/$m; done
$J python3 $PWD/gate_bm25.py /tmp/jail/wsp-out

# arm 1
pip install bm25s && pip install -e <remax_kb checkout at 1f93767>
python3 embed.py --embedder leaf-mt && OMP_NUM_THREADS=1 python3 arm1.py --embedder leaf-mt

# arm 2: build prompts, push to Kaggle, pull, score
python3 arm2_build.py --embedder leaf-mt
python3 <hub>/scripts/kaggle_job.py push wsp-fact-table-arm2 arm2_job_rendered.py --accel gpu --internet
python3 <hub>/scripts/kaggle_job.py pull wsp-fact-table-arm2 pulled/arm2 && python3 reader_score.py --arm 2 --dir pulled/arm2

# arm 3
python3 arm3_prep.py     # writes arm3/tasks.jsonl; run each task through `claude -p --model opus` (command in its docstring)
python3 arm3.py texts && python3 embed.py --embedder leaf-mt --set arm3 && python3 arm3.py score --embedder leaf-mt

# Haiku, then the summary every number in RESULTS.md is read from
python3 haiku_arm.py build    # then the run in its docstring, then: python3 haiku_arm.py score
python3 summarize.py
```

`data/`, `cache/`, `kb/` and `pulled/` are regenerable and gitignored. The ARC questions are
CC BY-SA 4.0, the paper's repo and FictionalQA are MIT.
