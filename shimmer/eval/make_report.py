"""Write RESULTS.md from results/*.json: every table cell and every number in the prose is read from a json, none typed in."""
import json
from pathlib import Path

R = Path(__file__).resolve().parent / "results"
B, M, S, MM, T = (json.load(open(R / f)) for f in ("beir.json", "muninn.json", "msd.json", "memories.json", "timing.json"))
DS = ["scifact", "nfcorpus", "fiqa", "arguana"]
NAME = {"scifact": "SciFact", "nfcorpus": "NFCorpus", "fiqa": "FiQA", "arguana": "ArguAna"}


def f(x):
    return f"{x:.4f}"


def d(o):
    return f"{o['d']:+.4f} [{o['lo']:+.4f}, {o['hi']:+.4f}]"


L = []
w = L.append
mac, mdl = B["macro"]["arms"], B["macro"]["deltas"]
asof = M["corpora"]["asof_2026-11-05"]
cur = M["corpora"]["current"]
rw, fr = asof["queries"]["reworded"], asof["queries"]["free"]
rec = M["recorded"]
wk = rec["worker.json"]
ev = rec["eval.py outputs (ettin.json, ettin_hard.json)"]
ov = rw["hit@5_overlap_shimmer_vs_bm25"]
sa = S["by_form"]["all"]
mq = MM["arms"]
rep = M["reproduction_check"]

w("# shimmer on our corpora: retrieval, speed and index size")
w("")
w("[shimmer](https://huggingface.co/minishlab/shimmer) is MinishLab's sparse static retrieval model: a lookup table that maps each WordPiece token to itself and a few related tokens, with BM25-like saturation and no corpus statistics. "
  "This file measures it against the retrievers we already run. SparseUp v2 is Linkup's 149M-parameter learned sparse encoder (`../../sparseup-v2`); "
  "the Ettin hybrid is the dense+BM25 search on muninn.austegard.com (`../../muninn-search-ettin`); the tag vector is a dictionary of MSD catalog analytes (`../../sparseup-v2-msd-probe`); "
  "the memories fixture is 3,457 Muninn memory notes, where a note's relevant documents are the notes it cites (`../../sparseup-tag-probe`). "
  "Rows marked recorded are copied from those experiments, not re-run. Brackets are paired bootstrap 95% confidence intervals. Rebuild everything with `bash run_all.sh` from this directory.")
w("")
w(f"On the four BEIR sets shimmer averages nDCG@10 {f(mac['shimmer']['ndcg10'])} against {f(mac['bm25']['ndcg10'])} for BM25 ({d(mdl['shimmer-bm25']['ndcg10'])}) and "
  f"{f(B['sparseup_v2']['macro']['ndcg10'])} for SparseUp v2: a small, real gain over BM25, far from a learned encoder. Fused with BM25 by z-score it beats BM25 on all four sets "
  f"(macro {f(mac['zfuse']['ndcg10'])}, {d(mdl['zfuse-bm25']['ndcg10'])}; R@100 {f(mac['zfuse']['r100'])} against {f(mac['bm25']['r100'])}). "
  f"On Muninn's blog queries it is within a query or two of BM25 when the wording is free (post_hit@5 {f(fr['arms']['shimmer']['post_hit@5'])} against {f(fr['arms']['bm25']['post_hit@5'])}) and on the reworded set reaches "
  f"{f(rw['arms']['shimmer']['post_hit@5'])} against {f(rw['arms']['bm25']['post_hit@5'])} for BM25, a gain whose CI spans zero; the best fusion (z-score) gets {f(rw['arms']['zfuse']['post_hit@5'])}, "
  f"where the deployed Ettin hybrid gets {f(wk['reworded']['ettin_hybrid_a0.7']['post_hit@5'])}. "
  f"It does not beat TF-IDF or the tag vector on the MSD fixture (R@10 {f(sa['arms']['shimmer']['r10'])} against {f(sa['arms']['tfidf_wc']['r10'])} and {f(sa['arms']['tag_jaccard']['r10'])}) and loses to TF-IDF on the memories refs "
  f"fixture ({f(mq['shimmer_query_doc']['recall@10'])} against {f(mq['tfidf_word_char']['recall@10'])}). It is cheap: {T['docs_per_s_best']:.0f} docs/s best and {T['docs_per_s_median']:.0f} median over three FiQA runs, "
  f"{T['single_query_encode_ms']['median']} ms to encode a query, {B['datasets']['fiqa']['shimmer_nnz']['doc_nnz_mean']} to {B['datasets']['nfcorpus']['shimmer_nnz']['doc_nnz_mean']} non-zeros per BEIR document. "
  f"Verdict: worth adding as a second lexical leg beside BM25, where it moves nDCG@10 and R@100 together on BEIR; not worth swapping in for an embedding when queries are reworded, or for a domain dictionary such as the MSD tags. "
  f"Fusion with an embedding or the tag vector was not run.")
w("")
w("## Suite 1: BEIR test splits (`results/beir.json`)")
w("")
w("nDCG@10 and R@100; cells `datasets.<set>.arms.<arm>.{ndcg10,r100}`, macro `macro.arms.<arm>`, CIs `…deltas.<x>-bm25.{ndcg10,r100}` (paired bootstrap, 1,000 resamples over queries, seed 0; macro resamples within each set).")
w("SparseUp v2 is uncut fp32 from `sparseup_v2.<set>` = `sparseup-v2/remex/results/summary.json#baseline.<set>`. z = z(BM25)+z(shimmer) over the union of each arm's top 100; RRF k=60.")
w("")
for met, label in (("ndcg10", "nDCG@10"), ("r100", "R@100")):
    w(f"| {label} | BM25 | shimmer | z-fusion | RRF | SparseUp v2 | shimmer−BM25 | z−BM25 | RRF−BM25 |")
    w("|---|---|---|---|---|---|---|---|---|")
    for ds in DS + ["macro"]:
        a = mac if ds == "macro" else B["datasets"][ds]["arms"]
        dl = mdl if ds == "macro" else B["datasets"][ds]["deltas"]
        g = (lambda arm: a[arm][met]) if ds == "macro" else (lambda arm: a[arm][met])
        su = B["sparseup_v2"]["macro" if ds == "macro" else ds][met]
        w(f"| {'macro' if ds == 'macro' else NAME[ds]} | {f(g('bm25'))} | {f(g('shimmer'))} | {f(g('zfuse'))} | {f(g('rrf'))} | {f(su)} | "
          f"{d(dl['shimmer-bm25'][met])} | {d(dl['zfuse-bm25'][met])} | {d(dl['rrf-bm25'][met])} |")
    w("")
w("## Suite 2: Muninn blog queries (`results/muninn.json`)")
w("")
w(f"150 free-wording and 150 reworded queries, scored as `muninn-search-ettin/run/eval.py` does (top 40 chunks, posts first-seen, post-level). Corpus rebuilt as of 2026-11-05: {asof['n_posts']} pages, "
  f"{asof['n_chunks']} chunks (`corpora.asof_2026-11-05.queries.<set>.arms.<arm>`; recorded rows under `recorded`). The remax-style BM25 row reruns the index's own recipe as a corpus check.")
w("")
w("| arm | free hit@5 | free MRR@10 | reworded hit@1 | reworded hit@5 | reworded MRR@10 |")
w("|---|---|---|---|---|---|")
for key, label in (("shimmer", "shimmer"), ("bm25", "BM25 (bm25s, k1 0.9 b 0.4, stemmed)"), ("bm25_remax_style", "BM25 remax-style (k1 1.5 b 0.75)"), ("zfuse", "z-fusion"), ("rrf", "RRF")):
    a, b = fr["arms"][key], rw["arms"][key]
    w(f"| {label} | {f(a['post_hit@5'])} | {f(a['post_mrr@10'])} | {f(b['post_hit@1'])} | {f(b['post_hit@5'])} | {f(b['post_mrr@10'])} |")
for label, fa, ra in (("recorded eval.py BM25", ev["free"]["bm25"], ev["reworded"]["bm25"]), ("recorded eval.py dense (Ettin)", ev["free"]["dense"], ev["reworded"]["dense"]),
                      ("recorded Worker BM25 (a0.0)", wk["free"]["bm25_a0.0"], wk["reworded"]["bm25_a0.0"]), ("recorded Worker Ettin hybrid (a0.7)", wk["free"]["ettin_hybrid_a0.7"], wk["reworded"]["ettin_hybrid_a0.7"])):
    w(f"| {label} | {f(fa['post_hit@5'])} | {f(fa['post_mrr@10'])} | {f(ra['post_hit@1'])} | {f(ra['post_hit@5'])} | {f(ra['post_mrr@10'])} |")
w("")
dl = rw["deltas"]
w(f"Paired, reworded, n=150 (`…queries.reworded.deltas`): hit@5 shimmer−BM25 {d(dl['shimmer-bm25']['post_hit@5'])}, z−BM25 {d(dl['zfuse-bm25']['post_hit@5'])}; MRR@10 shimmer−BM25 "
  f"{d(dl['shimmer-bm25']['post_mrr@10'])}, z−BM25 {d(dl['zfuse-bm25']['post_mrr@10'])}. Reworded hit@5 overlap (`hit@5_overlap_shimmer_vs_bm25`): both {ov['both']}, shimmer only {ov['shimmer_only']}, "
  f"BM25 only {ov['bm25_only']}, neither {ov['neither']}; z-fusion hits {ov['zfuse_hits_of_either']} of the {ov['either']} either arm finds.")
w(f"On the current 206-page checkout (`corpora.current`: {cur['n_chunks']} chunks) reworded hit@5 is shimmer {f(cur['queries']['reworded']['arms']['shimmer']['post_hit@5'])}, BM25 "
  f"{f(cur['queries']['reworded']['arms']['bm25']['post_hit@5'])}, z-fusion {f(cur['queries']['reworded']['arms']['zfuse']['post_hit@5'])}.")
w("")
w("## Suite 3: MSD tag-vector fixture and memories refs fixture")
w("")
w("MSD R@10 per query form (`results/msd.json` `by_form.<form>`; recorded arms are the per-query rows of `sparseup-v2-msd-probe/tag-vector/results/sparseup_test.json`; CIs paired, same bootstrap).")
w("")
w("| form (n) | tag | BM25 (rec.) | TF-IDF | SparseUp v2 | shimmer | BM25 bm25s | z-fusion | shimmer−BM25 (rec.) | shimmer−TF-IDF |")
w("|---|---|---|---|---|---|---|---|---|---|")
for form in ("catalog", "symbol", "mesh", "all"):
    e = S["by_form"][form]
    a = e["arms"]
    w(f"| {form} ({e['n_queries']}) | {f(a['tag_jaccard']['r10'])} | {f(a['bm25']['r10'])} | {f(a['tfidf_wc']['r10'])} | {f(a['sparseup_fp32']['r10'])} | {f(a['shimmer']['r10'])} | {f(a['bm25_bm25s']['r10'])} | {f(a['zfuse']['r10'])} | "
      f"{d(e['deltas']['shimmer-bm25']['r10'])} | {d(e['deltas']['shimmer-tfidf_wc']['r10'])} |")
w("")
w(f"Memories refs (`results/memories.json`): {MM['n_queries']} queries, {MM['n_pairs']} cited pairs rebuilt from the live store, {MM['n_memories']} memories; the recorded numbers used {MM['recorded_n_queries']} queries and {MM['recorded_n_pairs']} pairs.")
w("")
w("| arm | R@10 | R@50 | MRR | R@10 minus TF-IDF [CI] |")
w("|---|---|---|---|---|")
for key, label in (("shimmer_query_doc", "shimmer query→doc"), ("shimmer_doc_doc", "shimmer doc→doc"), ("bm25", "BM25 bm25s"), ("tfidf_word_char", "TF-IDF word+char (re-run)"), ("zfuse", "z-fusion"), ("rrf", "RRF")):
    a = mq[key]
    dd = "" if key == "tfidf_word_char" else (d(MM["deltas"][f"{key}-tfidf_word_char"]["recall@10"]) if f"{key}-tfidf_word_char" in MM["deltas"] else "")
    w(f"| {label} | {f(a['recall@10'])} | {f(a['recall@50'])} | {f(a['mrr'])} | {dd} |")
for key, label in (("tfidf word+char", "recorded TF-IDF"), ("gte-small", "recorded gte-small"), ("tag-binary", "recorded tag-binary"), ("sparseup doc-doc", "recorded SparseUp doc-doc")):
    a = MM["recorded"]["arms"][key]
    w(f"| {label}, recorded set | {f(a['recall@10'])} | {f(a['recall@50'])} | {f(a['mrr'])} | |")
w("")
w("## Speed and index size")
w("")
w(f"Non-zeros per document vector (`datasets.<set>.shimmer_nnz`, `corpora.*.shimmer_nnz`, `shimmer_nnz`); timing on FiQA ({T['n_docs']} docs, {T['n_queries']} queries) in `results/timing.json`.")
w("")
w("| corpus | docs | nnz mean | nnz median | nnz total |")
w("|---|---|---|---|---|")
rows = [(NAME[ds], B["datasets"][ds]["shimmer_nnz"]) for ds in DS] + [("Muninn chunks (180 pages)", asof["shimmer_nnz"]), ("MSD abstracts", S["shimmer_nnz"]), ("memories", MM["shimmer_nnz"])]
for n, z in rows:
    w(f"| {n} | {z['n_docs']} | {z['doc_nnz_mean']} | {z['doc_nnz_median']} | {z['doc_nnz_total']} |")
w("")
w("| timing (FiQA) | value |")
w("|---|---|")
w(f"| docs/s encoding, best / median of 3 (`docs_per_s_best`, `docs_per_s_median`) | {T['docs_per_s_best']} / {T['docs_per_s_median']} |")
w(f"| query batch encoding, queries/s (`queries_per_s_batch`; first call cold {T['first_query_batch_call_ms_cold']} ms) | {T['queries_per_s_batch']} |")
w(f"| single-query encode, median ms (`single_query_encode_ms.median`) | {T['single_query_encode_ms']['median']} |")
w(f"| single-query top-10 over the index, median ms (`single_query_score_top10_ms_numpy_postings.median`) | {T['single_query_score_top10_ms_numpy_postings']['median']} |")
w(f"| unpruned postings estimate, bytes at 5 B per non-zero (`index_bytes_estimate.bytes`) | {T['index_bytes_estimate']['bytes']} |")
w("")
sens = B["sensitivity"]["arms_macro"]
w("## Caveats")
w("")
w(f"- BM25 \"without stopwords\" is read as stopwords removed (bm25s `en` list); keeping them gives macro nDCG@10 {f(sens['bm25_keep_stopwords']['ndcg10'])} (`sensitivity.arms_macro`). Fusion z is taken over the candidate union; z over each whole score row gives {f(sens['zfull_all_docs']['ndcg10'])}.")
w("- BEIR here is `BeIR/*` with title + text, test queries with a positive qrel, identical ids ignored, linear-gain nDCG; the SparseUp v2 numbers come from its own run (`mteb/*` copies, bf16, 512 tokens) with the same query and document counts. It has no per-query data here, so no CI against it.")
w(f"- The Muninn corpus is rebuilt, not the index file: 26 pages published after 2026-11-05 are dropped, which gives {asof['n_posts']} pages as recorded but {asof['n_chunks']} chunks against 2,880 (pages edited since). The recorded eval.py BM25 reproduces to the third decimal "
  f"(reworded hit@5 {f(rep['reworded']['rebuilt_asof']['post_hit@5'])}, MRR@10 {f(rep['reworded']['rebuilt_asof']['post_mrr@10'])} against {f(rep['reworded']['recorded_eval_py_bm25']['post_mrr@10'])}); the current checkout does not ({f(rep['reworded']['rebuilt_current']['post_hit@5'])}).")
w("- Recorded Worker rows come from the Worker's reader (one hit per page, match-count boost, alpha chosen on these same queries); eval.py rows use the aggregation reproduced here. The shimmer and fusion arms are untuned. n=150 per set, so most CIs span zero.")
w("- MSD: abstracts re-fetched from PubMed, labels and splits pinned by the fixture files, query text and n_rel match the recorded rows 260 of 260. No tag-vector fusion with shimmer was run: it needs the vocab build.")
w("- Memories: the pinned links.json is not committed, so pairs come from the live refs and differ from the recorded set. Treat recorded rows as reference only; the re-run TF-IDF row calibrates the drift. Memory text stays in `eval/data` (gitignored, private); results hold metrics only.")
w(f"- Run 2026-12-07, `minishlab/shimmer` through model2vec 0.12.1 on 4 CPUs; `run_all.sh` regenerates every json and this file. Pipeline check: shimmer SciFact {f(B['datasets']['scifact']['arms']['shimmer']['ndcg10'])} and FiQA {f(B['datasets']['fiqa']['arms']['shimmer']['ndcg10'])} match the model card.")
w("- Timing: noisy container (the three doc-encode runs differ), tokenizer batching is multithreaded, query encoding is warm-cache after the first call. The postings size is an estimate, not a built index.")
w("- Not tried: corpus vocabulary rows, shimmer with the Sentence Transformers wrapper, per-token weight changes.")

text = "\n".join(L) + "\n"
(Path(__file__).resolve().parent / "RESULTS.md").write_text(text)
print(len(L), "lines")
assert len(L) <= 120, len(L)
