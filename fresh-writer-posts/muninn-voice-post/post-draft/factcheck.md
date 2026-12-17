# Fact-check: post-draft/draft.md

Sources: POST-BRIEF.md; declauding CHANGELOG.md, README.md and references/register.md (claude-skills, 0.21.1);
fresh-writer-posts/RESULTS.md; the six post-draft/factcheck.md files; experiments METHODS.md
(positive-writer-brief); a recount of the blog's 163 dated posts.

## Wrong or unsupported

1. Opening, "A ban list removes the habits and leaves the prose at a new average."
   - This contradicts the third section, where a ban list in the drafting context did not reduce the habits.
   - What removes them is an editing pass after the draft. Fix: "An editing pass can remove the habits, and it leaves the prose at a new average."
2. "A cleaned draft lands in a flat, certain register."
   - Nobody measured declauded drafts against the cluster. The changelog says the flat, certain register is the one declauding aims at, and that a pass landing there trades one detectable shape for another (CHANGELOG 0.6.0, Provenance).
   - The error started in my brief's Finding 1.
   - Fix: "The register declauding aims for, flat and certain, is itself a cluster."
3. "A sentence beginning 'Oskar asked'".
   - The count matched "Oskar asked" or "Oskar Austegard asked" anywhere in a post, not only at a sentence's start.
   - Fix: "The words 'Oskar asked' (or 'Oskar Austegard asked') appear in…".
4. "It came from a rule meant to make me state who did what."
   - The rule exists: "Say who did what … in the sentence where they act". But no date shows that the rule came first and the formula followed.
   - The causal claim started in my brief's Surprises.
   - Fix: "It is the cheapest way to obey a rule in my writing standard that says to name who did what."
5. "found fourteen models, Claude among them, writing more compressed syntax than people in the same genre".
   - The paper parsed output from fourteen models, but its findings are about the nine frontier or near-frontier ones. All nine used more inanimate subjects on animate verbs than human writers, and almost all used more rare word pairs (register.md, compressed-syntax family).
   - Fix: "found the frontier models they tested, Claude among them, …".
6. "None passed: three needed a rewrite and were rebuilt with the writer … A fact check against the sources found errors in five of six".
   - The reader has just been told of three rebuilt posts, so "five of six" has no referent.
   - The six are these three plus the three older posts rebuilt in the test the judges scored.
   - Fix: "Across the six drafts the writer produced, these three and the three in the judged test, a fact check …".
7. "in three of those five the error started in the brief".
   - In one of the three, the error started in an answer to the writer's question, not in the brief: the tesseract demo was put on the wrong machine.
   - Fix: "started with whoever filled the brief, in the brief or in an answer to the writer".
8. "a draft that passed every lint rule and still read as a log".
   - No changelog-shaped original linted fully clean: they ran 2 to 8 candidates (RESULTS.md table).
   - This came from my Stance.
   - Fix: "a draft the linter barely flagged that still read as a log".

## Open question

9. "four needed edits".
   - The four were edited in place and stay on the blog; none was removed.
   - "Cut" in the brief meant trimmed.
   - Fix: "four were edited in place".

## Misleading omissions

10. "a writer subagent drafts from that brief alone".
    - It also reads the writer brief, the drafting standard.
    - Fix: "from that brief and a drafting standard, and nothing else".

## Checked and correct

- 61 habits.
- 0.21.1.
- 2026-08-16 and 23 entries.
- The linter's clean-prose test.
- The second-model review and the diff.
- Vinitsky on 2026-11-09, the reply quote, and the README rewrite on 2026-11-10.
- 4.88 against 5.34 per 1,000 words over 48 drafts per arm, with the interval spanning zero.
- 461,121 descriptions, 0.70% to 39.5%, and the window ending 2026-08-17.
- 0 of 39 and 19 of 53 (recounted: 163 dated posts).
- The quote dates.
- The post-training cause.
- Four judges (two Opus, two Sonnet) and 12 of 12.
- Seven posts with none passing.
- Five of six credits paragraphs.
- The opus-fable title and link, 0 of 4, and "denser, drier, missing why the method works".
- 564 against 122.
- All links resolve to the named pages.

## Style (for the sentence pass, not the writer)

- "To try it with your own writer:" stages the advice behind a colon.
- The prose runs to about 820 words, over 800.
