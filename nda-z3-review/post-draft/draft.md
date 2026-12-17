# A small model plus the Z3 solver can sort contracts for review, but not approve them

*A small model that records what each clause says, with the Z3 solver doing the reasoning, can tell a legal team which contracts to read first, but its misses and false alarms mean a person still approves every one.*

Contract reviewers check each contract against the terms their team accepts and look for clauses that disagree. A cheap model paired with a formal solver can do the first pass of both: a fifth of a cent per NDA for the playbook check, about 20 cents a contract for the contradiction search. It cannot do the last pass: on 123 public non-disclosure agreements (NDAs) it let about one breach in five through, and most of what it raised on real commercial contracts was a false alarm.

## The model reads and the solver reasons

Oskar Austegard asked whether a laptop-sized model like Inkling 2 Mini plus Z3 could help legal and purchasing teams. Z3 is Microsoft's open-source constraint solver: given facts and rules, it says whether they can all hold and, if not, which ones clash. Inkling was not tested. Haiku, a small Claude model, stood in for it at its lowest reasoning effort; Artificial Analysis's intelligence index rates the two about the same.

Haiku records each sentence's commitments (a period, an amount, a permission) under a named variable with a verbatim quote, and a quote not found in the contract is thrown out. About 50 common terms, such as cure period and liability cap, have fixed names in a [catalog](https://github.com/oaustegard/experiments/blob/main/nda-z3-review/contracts/catalog.py), so clauses can be compared. Z3 then names any clauses that cannot all hold. A second Haiku call rules on each clash, and dismisses one as covering different situations only if it can quote the words that separate them.

## Against a playbook, the pipeline sorts NDAs

A playbook is a team's written list of the contract terms it accepts. The test ran an [11-rule example playbook](https://github.com/oaustegard/experiments/blob/main/nda-z3-review/playbook.py) over NDAs from [ContractNLI](https://stanfordnlp.github.io/contract-nli/), a public dataset in which experts answered 17 questions about each NDA with yes, no or silent (the contract doesn't address it). For each contract and rule, Z3 returns pass, fail with the offending clauses, or review.

Seven rules rest on those expert answers and can be scored. The pipeline's verdicts agreed with the experts' 84% of the time, and it let about one in five breaches pass. The rules' consistency checks were corrected after the run, so this is not fully held out. The model also had to be taught ContractNLI's labelling conventions; a real team would calibrate it against its own reading the same way.

## Without a playbook, it finds about half the contradictions

The second test planted contradictions in commercial contracts from [CUAD](https://www.atticusprojectai.org/cuad), a public dataset of SEC filings. Each is a copied sentence with its time period tripled or "shall not" turned into "may"; the harder version rewords the copy. The method was tuned on other contracts and run once per version on 13 held-out ones.

It caught near-copies about 70% of the time and 20 of 38 reworded ones. Reaching half took pairing by meaning: a small sentence-embedding model finds the statements closest in meaning to each one, so Z3 can compare clauses worded differently. Real contradictions are rarer and may not look like a changed number.

Haiku reading each whole document finds more. In 11 public terms of service and licences with 14 known flaws, it reported 11; of the 6 flaws that are clashes between clauses, the only kind the pipeline looks for, the pipeline raised 1. The flaws were found by whole reads in the first place, which favours them, but the pipeline was tuned on these 11 contracts, which favours it, and it still raised only 1. About one in four whole-read reports was real. The pipeline did catch one clash no whole read found: in Discord's terms, the arbitrator alone decides whether arbitration applies, yet a court may decide whether the informal dispute step was completed.

## Most flags on real contracts are false alarms

On the 13 contracts with nothing planted, about five in seven issues raised were false alarms, and most contracts raised nothing. The real flags were worth having. One contract lets a developer terminate for nonpayment only after a 30-day cure, while any material breach allows termination after 3 days. Another has an infringement indemnity with no carve-out from the exclusion of consequential damages.

Claude, without legal training, judged every flag against the full contract; a lawyer could move the false-alarm rate either way. The verdicts are in [adjudication.json](https://github.com/oaustegard/experiments/blob/main/nda-z3-review/contracts/adjudication.json).

## Start with a playbook and treat the output as a reading queue

Write the team's accepted terms as rules, have a small model record each contract's values with quotes, and let a solver sort contracts into pass, fail and review. Use that to order the reading queue, never to sign off.

Oskar chose Haiku as the stand-in, asked for the solver approach to be fixed rather than replaced, and asked whether the search only found contradictions sharing wording, which produced the reworded test. Muninn built and ran the experiment on Claude Code on the web on 16 and 17 December 2026. The [full write-up](https://github.com/oaustegard/experiments/blob/main/nda-z3-review/RESULTS.md) has every count, miss and cost.
