# Fact-check: post-draft/draft.md

Sources: README.md, RESULTS.md (this folder), /tmp/postcheck/unity-catalog-ontology.md, /tmp/postcheck/figs/.

## Wrong or unsupported claims

1. Title, line 3 "but only when search returned those pages ahead of the raw text", and line 5 "but only if search returns the page first".
   Wrong. With the branch's own weak search (setup A3), Haiku already scores 97%. The hybrid ranker that puts pages first scores the same 97% (Sonnet 99% against 98%). It halves the input tokens per run (Haiku about 23k against 51k). Ranking pages first changes cost, not accuracy. The agents make up for weak search by searching again with other words (published post). Sources: RESULTS.md findings 1 and 4; README.md "Hybrid search". The error came from the brief's thesis, which is now corrected. Fix: the pages raise accuracy, and ranking them first halves what the agent reads to reach the same answer.
2. Line 9 "The store holds three kinds of thing: SQL tables for facts, curated pages ..., and snippets".
   Wrong. The knowledge store holds pages and snippets. The SQL tables sit in the catalog beside it ("adds a knowledge store beside the tables"). Source: README.md, first paragraph and "Ecosystem".
3. Line 11 "Each question went to a fresh agent in one of five setups".
   Misleading. Every question went to all five setups, with a fresh agent per question per run. Source: README.md "Ecosystem".
4. Line 21 "Across all 31 questions, run three times per setup".
   Wrong for Sonnet. Haiku ran each question three times per setup and Sonnet twice. Source: RESULTS.md finding 1; uc-fig-2 caption.
5. Line 21 "the ontology plus SQL scored highest for both Haiku and Sonnet".
   Imprecise. Two ontology setups exist: the branch's search plus SQL, and the hybrid plus SQL. For Sonnet the hybrid setup is highest (99% against 98%); for Haiku they tie at 97%. Source: RESULTS.md finding 1.

## Misleading omissions

6. The draft never says that the branch's search, weak as it is, still gives 97%. Without that, the search sections read as a cause of the answer-rate gain. That is the error in item 1. Source: RESULTS.md finding 1 (A3 96.8%).
7. Length: the draft is about 1,070 words with links, above the 600 to 800 target.

## Figure placement

- uc-fig-1 (line 13): it fits the setups paragraph, but the figure shows four setups (no tools, raw files, SQL only, ontology plus SQL) while the text says five. The hybrid setup is missing from the figure. Either say the figure shows the first four, or mention that the fifth swaps in the hybrid ranker.
- uc-fig-3 (line 19): supported. It shows the "Blog author" page beside the blog-author example.
- uc-fig-2 (line 23): supported. It shows per-setup scores for Haiku and Sonnet, including no tools (6% and 10%) and SQL only below raw files (80% against 84%). It has no hybrid bar.
- uc-fig-4 (line 27): supported. It shows that on the outside agent's 8 questions raw files tie the ontology (100% against 98%). Its left panel, unwritten rules (raw files 50%, ontology 92%), also backs line 17's "about half the time".
- uc-fig-5 (line 37): supported for the 42% and 91% claims. It also shows Sonnet's keyword and full-sentence sets (0% against 99%), which back line 31's "none of the full-sentence questions". It does not show the 57% and 61% ablation in the paragraph just above it.
