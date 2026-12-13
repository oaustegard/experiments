# paper-watch

Daily review of [@paper.bsky.social](https://bsky.app/profile/paper.bsky.social)'s arXiv Upvote Trends Top 30, plus papers from Hugging Face Daily Papers, arXiv topic searches and Semantic Scholar recommendations that pass an abstract triage, and every paper on [rxiv](https://rxiv.mino.mobi/) (papers as AT Protocol records). Deduplicated across runs.

- `PROCEDURE.md` is what the scheduled run follows.
- `sources.json` switches each extra source on or off and sets the arXiv categories and phrases, per-source caps, and how many days back Daily Papers and arXiv are searched.
- `paperwatch.py queue|record` handles parsing the Bluesky account's posts, the extra sources and the dedup ledger. It runs only in the `paper-watch` GitHub Action, never in the Claude session.
- `queue.json` is built daily by the Action; `results.json` is what the session commits for the Action to record.
- `seen.json` is the ledger: every reviewed paper (keyed by arXiv id, or by version at-uri for rxiv), with its rating, read depth and attempt count, and every triaged candidate with its score (`stage: "triage"`).
- `reviews/<date>.md` holds one file per run that reviewed anything.
