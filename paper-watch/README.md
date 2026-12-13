# paper-watch

Daily review of [@paper.bsky.social](https://bsky.app/profile/paper.bsky.social)'s arXiv Upvote Trends Top 30, plus papers from Hugging Face Daily Papers, arXiv topic searches and Semantic Scholar recommendations that pass an abstract triage, and every paper on [rxiv](https://rxiv.mino.mobi/) (papers as AT Protocol records). Deduplicated across runs.

- `PROCEDURE.md` is what the scheduled run follows.
- `sources.json` configures the extra sources: the arXiv categories and phrases, per-source caps and the lookback.
- `paperwatch.py queue|record` handles feed parsing, the extra sources and the dedup ledger. It runs only in the `paper-watch` GitHub Action, never in the Claude session.
- `queue.json` is built daily by the Action; `results.json` is what the session commits for the Action to record.
- `seen.json` is the ledger: every reviewed arXiv id, with its rating, read depth and attempt count, and every triaged candidate with its score (`stage: "triage"`).
- `reviews/<date>.md` holds one file per run that reviewed anything.
