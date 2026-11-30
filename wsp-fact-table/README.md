# wsp-fact-table

Ok & Lee, *Weight-Space Programming Doesn't Need Transformers*
([arXiv 2611.22055](https://arxiv.org/abs/2611.22055)), had LLMs write models by hand with no
training. For ARC (AI2 Reasoning Challenge) science questions the LLMs wrote a table: a text file
of facts, one per line, plus a fixed scoring program that finds the lines matching the question
and each answer option, applies some hand-written rules and picks an option. The paper shows the
table beating BM25 over the same text, and compares it with no other retriever.

This experiment compares the table with [remax_kb](https://github.com/oaustegard/remax_kb), Oskar
Austegard's single-file hybrid index (a dense leg on 1-bit codes plus a BM25 leg), over the text
that Claude Opus 5.5 wrote. It then lets small language models read the retrieved facts, and
repeats the exercise on a corpus whose facts no model can know in advance. Issue:
[#117](https://github.com/oaustegard/experiments/issues/117).

The experiment has two reproduction gates and three arms:

- **Gates.** Rebuild the four table models the paper's repo released and rerun its BM25 baseline,
  and stop unless both match the numbers stored in that repo.
- **Arm 1.** Index each released text with remax_kb and answer the 3,530 ARC test questions by
  retrieval alone: each option takes the score of its best-matching line.
- **Arm 2.** Put the retrieved facts in the prompt of a small language model (three sub-1B base
  models, and Haiku 5.5 on a sample) and compare with the same model given no facts or random ones.
- **Arm 3.** Have Opus compile fact files from FictionalQA, a set of documents about 100 invented
  events with four-option questions, and compare the compiled files with the documents themselves
  under the same retrievers and readers.

**Result.** With the Jina embedder (remax_kb's default), the table trails or ties every retriever
tried over its own text. On the paper's best table (54.4%), remax_kb's two legs fused score 55.5%,
a tie, and cosine similarity alone scores 59.3%. With the smaller leaf-mt embedder the same two
comparisons are ties (53.3% and 54.6%). Both retrievers use a pretrained embedder, and the table uses no pretrained weights. Small models that already
score above the table gain 2 to 4 points from its facts. On invented events, a 0.6B model scores
32.8% with no facts and 94.8% from either the compiled file or the documents' sentences, and the
compiled file is 4.8 times smaller. Details and limits are in `RESULTS.md`.

Further reading:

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
| `arm2_build.py`, `reader_job.py`, `reader_score.py` | pick the facts for each prompt condition, write the Kaggle job script `arm2_job_rendered.py` (the template `reader_job.py` with those facts filled in), run small base models on a Kaggle T4, score |
| `haiku_arm.py` | Haiku on 500 questions, with no facts and with retrieved facts |
| `arm3_prep.py`, `arm3.py` | sample 20 FictionalQA events, have Opus compile one fact table per event, score the tables against the raw documents |
| `explore.py` | post hoc analyses for arm 1: which questions the table and a retriever each get right, and score sums |
| `summarize.py` | collects every arm into `results/summary.json`, which holds every number quoted in `RESULTS.md` |
| `arm3/tables/` | the 20 compiled fact tables |
| `results/gate/` | gate outputs: per-question option scores of the four released table models and of the repo's BM25 |

## Reproducing

Paths below are relative to this directory. `<hub>` is a checkout of `oaustegard/claude-workspace`, a private repo; from it only `scripts/jail.sh` (a no-network sandbox) and `scripts/kaggle_job.py` (push, poll and pull a Kaggle script) are used, and any equivalent works. Needed: a Kaggle account with GPU quota for arm 2, and Claude Code access to Opus and Haiku for arm 3's writer and the Haiku run. The headline numbers use `--embedder jina-onnx` (about 45 minutes of CPU embedding); `leaf-mt` is the secondary embedder (about 9 minutes). The gates need root for the `chown`. Whole run: about 100 minutes of Kaggle T4 time, $3.74 of Opus and $0.06 of Haiku.

The paper's run names map to the names in `RESULTS.md` as follows: `free-arc` is the LLM-designed table at generation 1, `free5-arc` the same at generation 5, `mem_assoc2-arc` and `mem_assoc2_g5-arc` the associative-memory table at generations 1 and 5; `r0` and `r1` are replicates.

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
git clone https://github.com/oaustegard/remax_kb && git -C remax_kb checkout 1f93767
pip install bm25s onnxruntime tokenizers && pip install -e remax_kb
python3 embed.py --embedder jina-onnx && OMP_NUM_THREADS=1 python3 arm1.py --embedder jina-onnx
python3 explore.py --embedder jina-onnx
# repeat the three commands above with --embedder leaf-mt for the secondary embedder

# arm 2: build prompts, push to Kaggle, pull, score
python3 arm2_build.py --embedder jina-onnx
python3 <hub>/scripts/kaggle_job.py push wsp-fact-table-arm2 arm2_job_rendered.py --accel gpu --internet
# wait for `kaggle_job.py status wsp-fact-table-arm2` to report COMPLETE (about an hour), then:
python3 <hub>/scripts/kaggle_job.py pull wsp-fact-table-arm2 pulled/arm2 && python3 reader_score.py --arm 2 --dir pulled/arm2

# arm 3: from HF dataset jwkirchenbauer/fictionalqa (revision 131cb74f), save the train parquet of the
# configs `fictions` and `gend_mcq_w_grades_03-01-26` as data/fictionalqa/<config>.parquet
python3 arm3_prep.py     # writes arm3/tasks.jsonl; run each task through `claude -p --model opus` (command in its docstring)
python3 arm3.py texts && python3 embed.py --embedder jina-onnx --set arm3 && python3 arm3.py score --embedder jina-onnx
# readers: commit arm3/reader_payload_jina-onnx.json.gz, set PAYLOAD_URL in a copy of reader_job.py to its
# raw URL, push that copy as above, pull to pulled/arm3, then:
python3 reader_score.py --arm 3 --dir pulled/arm3 --embedder jina-onnx

# Haiku, then the summary
python3 haiku_arm.py build    # then the run in its docstring, then: python3 haiku_arm.py score
python3 summarize.py
```

`data/`, `cache/`, `kb/` and `pulled/` are regenerable and gitignored. The ARC questions are
CC BY-SA 4.0, the paper's repo and FictionalQA are MIT.
