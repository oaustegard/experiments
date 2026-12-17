# Fact-check: post-draft/draft.md

I checked the draft against RESULTS.md. The rounded figures you asked about hold up:
- **Cost per NDA.** "a fifth of a cent per NDA" is $0.27 / 123 = 0.22 cents.
- **Contract cost.** "about 20 cents a contract" sits between $2.23 / 13 = 17 cents (copied-plant test, Round 8) and $2.81 / 13 = 22 cents (reworded test with pairing, Round 10).
- **Agreement.** 84% comes from 83.9% on the low-effort run. The default-effort run gives 84.3%, which also rounds to 84%.
- **Rules scored.** Seven of 11 rules are scored (R1 to R7).
- **Dates.** 16 and 17 December 2026 are right: Rounds 1 to 9 ran on 2026-12-16 and Round 10 on 2026-12-17.

The other figures also hold: one breach in five (19.8%), about 70% of near-copies caught (27/38), 20 of 38 reworded plants caught, 11 of the 14 known flaws reported by whole reads, 1 of the 6 clause clashes raised by the pipeline, one in four whole-read reports real (22.9%), and five of seven flags on unmodified contracts false (2 real of 7).

## Wrong or unsupported

1. **Line 29:** "about five in seven issues raised were clauses covering different situations"
   - The write-up calls these flags false alarms. It does not say they all cover different situations.
   - It describes the three base-run false alarms as follows (RESULTS.md, Finding 2; contracts/adjudication.json):
     - a clause and its own sunset in the same paragraph;
     - a duty the judge said some law might impose;
     - a termination right introduced with "Additionally" and read against the general one.
   - It does not describe the 2 extra false alarms from pairing by meaning.
   - Fix: "about five in seven issues raised were false alarms". This error starts in my brief: Finding 3 there says "clauses that cover different situations".
2. **Line 11:** "A second Haiku call dismisses a clash only if it can quote words showing the clauses apply to different situations"
   - The judge has three rulings: conflict, different situations, misreading.
   - Only a "different situations" ruling must quote the separating words. On the 13 unmodified test contracts, the judge dismissed 4 of Z3's 20 candidates as misreadings (RESULTS.md, Method, Judge step; Finding 2).
   - Fix: "dismisses a clash as covering different situations only if it can quote the words that separate them", or mention the misreading ruling.
3. **Line 15:** "experts answered 17 yes/no questions about each NDA"
   - Each answer is yes, no or silent, where silent means the contract does not address it (RESULTS.md, Method, NDA playbook check).
   - This is minor, and it starts in my brief's Terms.
4. **Line 21:** "run once on 13 held-out ones"
   - The held-out contracts were run once with copied plants (Round 8) and once with reworded plants (Round 10). Each arm ran once.
   - This is minor: "each version was run once" would be exact.

## Omissions that could mislead

5. **Line 5:** "can do the first pass of both, for a fifth of a cent per NDA"
   - The fifth of a cent covers only the playbook check.
   - The contradiction search costs about 20 cents a contract, roughly 100 times as much (RESULTS.md, Rounds 8 and 10).
   - As written, a reader takes the fifth of a cent as the price of both tasks.
6. **Line 25:** "of the 6 flaws that are clashes between clauses, ... the pipeline raised 1"
   - The 11 public terms belong to the eval set. The method was changed to fix eval's misses and then rerun, so these documents are not held out (RESULTS.md, Finding 4, Method).
   - This bias favours the pipeline, and it still raised only 1. The comparison's direction holds, but a reader may assume a clean test.
   - Optional fix: half a sentence.
