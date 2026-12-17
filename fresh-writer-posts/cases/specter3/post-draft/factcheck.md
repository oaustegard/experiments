# Fact-check: specter3 draft

Checked against `source-RESULTS.md`: every number, name, date and claim.

## Errors

none

## Misleading omissions

- "Every storage format was scored two ways. ... Retrieval asks what share of the relevant documents land in the top 100 of the whole corpus (Recall@100)." (§ The comparison uses Ai2's own benchmark). Read after "29 of the 54 test sets", this implies retrieval is scored on all 29. It is not. Ranking (nDCG@10) uses all 29 sets. Recall@100 and Recall@1000 use 26: every set except ADHTEB, LitSearch and MIR, the ones where some query ranks 1,000 documents or fewer. Every Recall figure in the draft therefore comes from 26 sets. Write-up: Setup → Settings, Retrieval.

## Count

0 errors, 1 misleading omission.
