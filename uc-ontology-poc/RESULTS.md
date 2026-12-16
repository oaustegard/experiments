# uc-ontology-poc — results

## Answer

Unity Catalog's ontology branch, loaded with one corpus's tables, pages and snippets, raised Claude Haiku
from 84% <!-- @evidence[[results/summary.json#agent_eval.haiku.overall.A1]] --> with read and grep over the raw files
to 97% <!-- @evidence[[results/summary.json#agent_eval.haiku.overall.A3]] --> on 31 questions about the corpus.
The branch's keyword search put the right page in the top five for 42% <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.uc keyword.r@5]] -->
of held-out keyword queries and for none of 140 full-sentence questions. A hybrid ranker (BM25 on two fields, a small CPU
embedder, z-score fusion and a fixed lift for curated pages), served under the branch's MCP tool names,
found it for 91% <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.hybrid, tuned on dev.r@5]] -->
and kept the agent score while cutting Haiku's input tokens per run
to 22,945 <!-- @evidence[[results/summary.json#agent_eval.haiku.per_run.A4.tokens_in]] --> from 50,974.
A gazetteer linker with a context score for ambiguous names scored mention-table F1
0.912 <!-- @evidence[[results/summary.json#entity_linking.test_half.new.f1]] --> where exact name matching scored 0.769, against a Sonnet-annotated sample;
a second Sonnet annotation pass agreed with the first at 0.852 <!-- @evidence[[results/summary.json#entity_linking.annotator_agreement.pass2_vs_pass1.f1]] -->.
Spans from the GLiNER entity model added 0.01. Design and code: [`README.md`](README.md); the corpus stays private.

## Findings

1. **The two ontology setups scored highest with both models.** Haiku: no tools (A0) 6.5%, raw files (A1) 83.9%,
   SQL only (A2) 79.6%, the branch's MCP plus SQL (A3) 96.8% <!-- @evidence[[results/summary.json#agent_eval.haiku.overall.A3]] -->,
   the hybrid MCP plus SQL (A4) 96.8% <!-- @evidence[[results/summary.json#agent_eval.haiku.overall.A4]] -->.
   Sonnet: A0 9.7%, A1 86.3%, A2 79.0%, A3 97.6%, A4 99.2% <!-- @evidence[[results/summary.json#agent_eval.sonnet.overall.A4]] -->.
   Haiku ran each question three times per setup and Sonnet twice; a Sonnet judge did not see the setup.
   (`results/summary.json`)
2. **A fixed score lift for curated pages matters more than the fusion method.** Haiku wrote three keyword
   queries for each of 140 pages; on the 207 for the 70 pages not used in tuning, the share that put the page
   in the top five (recall@5) was 0.42 for the branch's ranker, 0.483 for stemmed BM25
   <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.bm25 (stemmed, OR).r@5]] -->,
   0.609 for leaf-ir alone <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.dense (leaf-ir).r@5]] -->,
   0.565 for the hybrid without the lift <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.hybrid, no page prior.r@5]] -->
   and 0.908 with it. The hybrid's recall@5 gain over the branch's ranker has a 95% interval of 0.411 to 0.565
   <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, pages.hybrid, tuned on dev.diff_vs_uc_r@5_ci95.0]] -->.
   On snippet targets the hybrid scored level with leaf-ir alone: 0.548 against 0.559
   <!-- @evidence[[results/summary.json#search.compare.sets.haiku test, snippets.hybrid, tuned on dev.r@5]] -->. (`results/summary.json`)
3. **An all-terms keyword search returns nothing for a sentence.** On 140 Sonnet full-sentence questions the
   branch's ranker scored 0.0 <!-- @evidence[[results/summary.json#search.compare.sets.sonnet question, pages.uc keyword.r@5]] -->
   and the hybrid 0.993 <!-- @evidence[[results/summary.json#search.compare.sets.sonnet question, pages.hybrid, tuned on dev.r@5]] -->.
   (`results/summary.json`)
4. **Ranking short curated pages first halved the agent's tokens.** Haiku input tokens per run fell from
   50,974 <!-- @evidence[[results/summary.json#agent_eval.haiku.per_run.A3.tokens_in]] --> to 22,945, Sonnet's from
   34,152 <!-- @evidence[[results/summary.json#agent_eval.sonnet.per_run.A3.tokens_in]] -->
   to 15,275 <!-- @evidence[[results/summary.json#agent_eval.sonnet.per_run.A4.tokens_in]] -->. The two servers return the same
   fields; 40 queries from A3's logs, sent to both, gave a median response of 2,900 characters from the hybrid
   against 10,600 from the branch
   <!-- @evidence[[results/summary.json#search.response_size_replay.median_chars_uc]] -->. (`results/summary.json`)
5. **Synonyms help the branch's ranker and barely move the hybrid.** With up to 50 Sonnet-written synonyms per
   page, held-out recall@5 was 0.652 <!-- @evidence[[results/summary.json#search.synonym_2x2_r@5.haiku test.uc_enriched]] -->
   for the branch's ranker (0.42 without) and 0.918 <!-- @evidence[[results/summary.json#search.synonym_2x2_r@5.haiku test.hybrid_enriched]] -->
   for the hybrid (0.908 without). (`results/summary.json`)
6. **The linker's accuracy comes from the gazetteer and the context score.** Each entity has a list of aliases
   (the gazetteer); a name that is also a common word links only with enough context, such as backticks. Test-half F1: exact match 0.769 <!-- @evidence[[results/summary.json#entity_linking.test_half.old.f1]] -->,
   gazetteer plus context 0.903
   <!-- @evidence[[results/summary.json#entity_linking.ablation_test_half.gazetteer + context cues only.f1]] -->,
   with GLiNER 0.912. Bootstrap 95% intervals: 0.687 to 0.846 for exact match, 0.869 <!-- @evidence[[results/summary.json#entity_linking.test_half_bootstrap_f1_95ci.new.0]] --> to 0.947 for the linker.
   Of 6,948 links <!-- @evidence[[results/summary.json#entity_linking.full_corpus.links]] --> on the full corpus,
   2 came from a GLiNER span alone <!-- @evidence[[results/summary.json#entity_linking.full_corpus.links_by_method.gliner-exact]] -->.
   On blog posts, recall was 0.24 for exact matching and 0.6 <!-- @evidence[[results/summary.json#entity_linking.test_half_blog_recall.new]] -->.
   (`results/summary.json`)
7. **Three Haiku votes with an abstention cut labelled half the unclustered experiments.** Haiku votes three
   times on each experiment's cluster; below a confidence cut it gives no label. Held-out
   precision 0.8505 <!-- @evidence[[results/summary.json#cluster_classifier.applied.held_out_precision_cv]] --> at
   coverage 0.7447 <!-- @evidence[[results/summary.json#cluster_classifier.applied.held_out_coverage_cv]] -->; it
   labelled 52 of 98 <!-- @evidence[[results/summary.json#cluster_classifier.applied.n_labelled_by_this_file]] -->
   with 96 model calls in the whole run. (`results/summary.json`)
8. **Embedding classifiers fail on a forward time split.** Fit before 2026-10-15 and scored on the 76
   experiments after, the best embedding arm reached 0.4605
   <!-- @evidence[[results/summary.json#cluster_classifier.forward_split_embedding_accuracy.emb_centroid_rich]] -->
   against 0.7327 in leave-one-out, because two clusters barely existed before the cut. (`results/summary.json`)

## Method

The corpus: 93 repositories, 119 skills, a 315-entry experiment index with 104 READMEs, 160 blog posts,
20 hub docs and 4,391 memories <!-- @evidence[[results/summary.json#corpus.privacy_screen.kept]] --> that
passed a Haiku privacy screen. The branch's server, built from commit `6443f5a` in GitHub Actions, ran
jailed in the session with 11 Parquet tables, 179 pages and 6,108 snippets. Agents were headless
`claude -p` children with one tool setup each (A0 to A4, see [`README.md`](README.md)); 32 questions in
six categories, of which 31 are scored and one is a privacy canary that is not scored. The coordinating
session wrote 23 questions and froze them before writing any page; an agent that saw only the raw corpus
wrote the other 8. Haiku ran each question three times per setup and Sonnet twice; a Sonnet judge did not
see the setup.

Search was scored as recall@5 of a known target on queries written without sight of the ranker: Haiku
keyword queries split into a development half (to choose the dense weight, the head weight, the page lift and
z-score against reciprocal rank fusion) and a test half, plus Sonnet keyword and full-sentence sets used only for testing. The linker's
five thresholds were grid-searched (384 settings) on half of 160 Sonnet-annotated texts and scored on the
other half; a second Sonnet pass over 50 texts measured annotator agreement. The classifier was scored by
leave-one-out cross-validation on 217 labelled experiments and by a forward split at 2026-10-15.

The whole task used 2,533 headless children and 154,341,767 tokens <!-- @evidence[[results/summary.json#usage.tokens, total]] -->, most of them cache reads. Tokens of single batch
calls are estimated from call counts.

## Log

### 2026-12-16

Built the branch's server, gathered and screened the corpus, wrote the ontology and ran setups A0 to A3. A
server and relay that hit the session's two-hour background limit mid-run returned nothing for some
searches; the first synonym comparison counted those as misses and read the branch's ranker at 0.114 on
Sonnet keywords. The search wrapper now raises on a dropped call, and the rerun gave 0.379. Every ontology
call in the 160 A4 runs returned data. Added the hybrid ranker and setup A4, the entity linker and the
cluster classifier, then published the blog post and this writeup.
