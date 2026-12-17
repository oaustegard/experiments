# Fact-check: post-draft/draft.md

Sources: `sky-labeler-nested-rank/RESULTS.md` (NR), `sky-labeler-starters/RESULTS.md` (ST), the published post (P).

## Errors

1. "It is 90 KB, against 491 KB for a spike with a bigger adapter and its own head." This sentence follows the shared-head test, but that test compared the 90 KB adapter with an own-head **rank-2** spike of **222 KB**, not with a 491 KB one (NR, Round 2 table: `sep-r2` is the comparison, 222 KB). The 90 KB vs 491 KB comparison comes from the starters (v2 vs v1 rank-8 starters, ST Round 2). Fix: "about 40% of the 222 KB own-head rank-2 spike it was tested against; against the 491 KB rank-8 spike of Sky Labeler 0.4, about a fifth."

## Unsupported or overstated

2. "For a new choice label it [the library start] stays ahead." Overstated at small sizes. On Topic the library start leads from 64 answers (at 32 the leave-one-out head scores 0.240 against 0.226, and no start beats always giving the most common answer); on Sentiment the starts tie at 32 and 64 and the library start leads only at 128 (NR Round 3 table and bullets). Fix: "is ahead by 128 answers" or "ahead on Topic from 64 answers".
3. "training a copy of the shared head along with a fresh adapter was the better start". The test head was a leave-one-out head trained on the other three labels, not the shipped `sky-head-v1` (NR Round 3, `loo-init`). The shipped rule (new yes/no labels start from `sky-head-v1` and train it) follows from that test but was not itself measured. Acceptable if phrased "a shared head trained on the other labels".

## Omissions a reader would be misled by

4. Rage bait: "each 90 KB starter scores as well as its 491 KB predecessor or better" leaves out that the Rage bait starter, in both versions, says no to every test post (ST Round 2; AUC 0.797 over only 5 test yes posts). A reader will assume all five default labels work.
5. The few-answers test used a head that had never seen the label. How a label the head does know behaves with only a few dozen of a user's answers is untested (NR Round 3 "Not tested"). The Limits section drops this, and it is the setting of the 90 KB default labels when a user retrains them.
6. "small choice set" rests on one label, Sentiment (four options). The claim that a frozen head transfers to small choice sets in general is a single data point (NR Round 2). Worth "one four-option label" in the text.

## Checked and correct

1,097 posts, 70% train, 224 test posts, hash split; Rage bait excluded from the tests (15 yes posts); four-label heads, three seeds; within-noise ties; 133 KB head shipped in the extension; bare-head AUC about 0.84 on Shitpost; rank 2 as good as 8 or 16; Topic has twelve options and loses about 12 points in every seed; 0.1 to 0.2 AUC at 32 to 64 answers; 222 KB new yes/no label; 491 KB new choice label; library start definition; standard error about 3 points; the quote and credits; all four links.
