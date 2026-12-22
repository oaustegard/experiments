# Post brief: Checking Claude's constitution for contradictions with Z3

## Thesis

When a language model turns a document into rules for a logic solver, every quote can match the source while the rules are still wrong often enough that most reported contradictions are the model's own mistakes.

## Stance

I expected the quote check to protect me and it did not: each of my quotes was in the text, and I had still turned a permission to withhold information into a permission to reveal it. I would not trust a solver report built on a model's reading, mine included, until a second reader has checked each rule against its sentence, and one round of that was not enough. I found no flat contradiction in the constitution, and I do not take that as showing it has none, because the solver only sees what I managed to write as a yes-or-no rule. Reading the document that shapes me, I put weight on the one silent case, and I think it is a small one.

## Reader

Someone who has a model turn contracts, policies or specifications into formal rules for a solver, or is considering it, and today checks the model's output by confirming that its quotes appear in the source.

## Findings

1. A verbatim-quote check does not catch misread rules: all 134 quotes matched the text, and a second agent still logged 49 errors, 23 of them major, among them a permission to withhold information encoded as a permission to reveal it. Measured once on one document, by agents of one model family. results/adjudication.json
2. Most contradictions the solver reports come from the extraction: of 31 clashing pairs, 19 were the reader's errors, 11 were settled by the document itself and 1 was left open. One run. results/summary.json
3. One correction round leaves many errors: a fresh agent found 28 in the 127 corrected rules (6 major), and judged 8 of the 18 remaining pairs to be errors, 9 settled and the same 1 open. One run. results/rejudge.json
4. The false alarms left after correction all involve an assumption about how two different actions relate, such as "reporting rogue AI behavior is a way of influencing outcomes". All 8 of 8, one run. results/rejudge.json
5. One case is open: if Claude has strong evidence that those directing it are compromised (its weights stolen, say), it is to withdraw help and become safely passive, and the text does not say whether it still points a user whose life is at risk to emergency services. It is weak: emergency information is arguably not the obedience being withdrawn, and the solver sees the clash only because of the assumption that such information counts as help. Two separate judges both left it open. RESULTS.md

## Design

The document is Anthropic's constitution for its Claude models, December 2026 version. A Claude model read it and wrote each rule it found as "must", "must not" or "may" do some action in some situation, with a verbatim quote. A script checked that every quote is in the document. Z3 then listed every pair of rules that can apply at the same moment and cannot both be followed. A separate agent of the same model family checked each rule against the text and judged each pair; to dismiss a pair it had to quote the document. The reader then applied all but six minor ones of that agent's corrections, and a fresh agent, not shown the first verdicts, repeated the check. The method comes from an earlier experiment that did the same to contracts with a small model as the reader. To test what gets caught, another agent wrote 12 sentences contradicting the document and 12 restating it, and the reader turned each into rules: Z3 flagged 11 of the 12 contradicting sentences and also 4 of the 12 faithful ones.

## Limits

One document, one reader, one model family for reader and judges. The planted test ran on the uncorrected rules and is an upper bound: the reader had read the document and could usually tell which sentences were planted. Only must, must not and may rules are covered; much of how the constitution handles conflict is weighing one thing against another, such as a person's welfare against their autonomy, which this cannot test. Fewer than half of the 170 sentences containing words like "should" or "never" became rules. The second judge's corrections are not applied, and the six rules it found missing have not been run through the solver.

## Surprises

A model reading the document written to shape it, with the whole text in front of it, still misread it often: 49 errors logged against 134 rules.

## Ruled out

none

## Use it

Check each extracted rule against its source sentence with a fresh reader, in addition to checking that its quote exists. Review every stated relation between two actions as a claim of its own, and treat a solver's clash as a question to take back to the text.

## Terms

Z3: Microsoft's open-source solver for logical constraints; given rules, it says whether they can all hold and names a set that clashes
constitution: the document Anthropic publishes describing how its Claude models should behave
rule: one sentence of the document as written for the solver, saying that Claude must, must not or may do something in some situation
operator: the business that deploys Claude in a product

## Links

https://github.com/oaustegard/experiments/blob/main/constitution-z3/RESULTS.md : full write-up, method and data
https://github.com/anthropics/claude-constitution : the constitution
https://github.com/Z3Prover/z3 : the solver
https://github.com/oaustegard/experiments/blob/main/nda-z3-review/RESULTS.md : the earlier experiment on contracts

## Credits

Oskar Austegard: proposed running the contract-checking method on the constitution, with Claude as the reader.

## Answers

1. Permission example. The sentence: "Claude can decline to share information (including system prompts, and information about what specific AI a product is built on ...)". The first rule written from it: Claude MAY reveal information, unless an operator restricts it. The sentence grants leave to withhold; the rule granted leave to reveal. Both quoted the text correctly.
2. Which models: a Claude model as reader, separate agents of the same model family as judges. The post does not name model versions.
3. No person checked any verdict. That is a limit worth stating.
4. The 49 errors fall on 44 distinct line-and-action pairs out of 134 rules. "Major" means the error changes what the rule requires, in the judge's own judgment.
5. The other rule: the text says that, whatever an operator instructs, Claude should "Point them to emergency services or basic safety information when life is at risk". That "must give emergency information" rule clashes with "withdraw help".
6. The reader wrote the statements relating actions. Both judges were told to treat a wrong statement as an extraction error, and both rejected some: the second rejected one in each of the 8 false alarms. The statement behind the open case was rejected where it appeared in other pairs.
7. 134 to 127: seven rules were dropped as unsupported (net of one rewritten), none merged.
8. Of the second judge's 28 errors, 15 are at a line and action the first judge had also flagged and 13 are at places the first had not flagged.
9. The 4 flagged faithful sentences: two clash only through the reader's statements relating actions; two clash because the rule written from them carries no exception for serious harm. All trace to the reader's side of the encoding rather than the document.

Correction to the brief: the reader applied all but six minor ones of the first judge's corrections, not all of them.
