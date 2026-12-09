# Prompt given to Claude Haiku for description_queries.jsonl

Write literature-search queries that DESCRIBE a protein/analyte without naming it.

Input: /home/user/experiments/shimmer/domain-msd/dense/queries/concepts_for_queries.tsv (tab-separated; columns idx, split, mesh, catalog, symbol). Each row is one analyte: `catalog` is its immunoassay catalog name, `symbol` its HGNC gene symbol (may be empty), `mesh` its MeSH heading (may be empty).

For EVERY row (130 rows), write 2 different queries a biomedical researcher might type into a paper search engine when looking for papers about that analyte, phrased by what it is and does: its function, cell source, receptor or binding partner, pathway, disease association, or clinical use as a biomarker. 8 to 25 words each, plain English, one sentence or phrase.

Hard rules:
- Never use the analyte's catalog name, gene symbol, MeSH heading, any of their parts that identify it (e.g. for "IL-17A" no "IL-17", "interleukin 17", "IL17"), any synonym, alias, abbreviation, or numbered family designation (no "MMP-3", "stromelysin-1", "CD44", "TIMP-1", "galectin-3", "factor VIII-related", etc.). Generic class words are fine ("a matrix metalloproteinase", "a cytokine", "a tissue inhibitor of metalloproteinases").
- Each query must be specific enough that an expert could identify the one analyte (e.g. "cytokine made by Th17 cells that recruits neutrophils in psoriasis" for IL-17A), but without the name.
- The two queries for one analyte should use different angles (e.g. biology vs. disease/biomarker use).
- Naming OTHER molecules (receptors, partners) is allowed.

Output: write /home/user/experiments/shimmer/domain-msd/dense/queries/description_queries.jsonl, one JSON object per input row: {"idx": <int idx>, "queries": ["...", "..."]}. Exactly 130 lines, idx values as in the input. Check the line count and that the file parses as JSONL before finishing. Report only the line count.
