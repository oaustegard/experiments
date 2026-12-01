# olmicro-decider: Olmicro 275M as a zero-shot decision model

Question: scored zero-shot by option log-probability, does Olmicro (base, or the smol-smoltalk SFT) beat the fine-tuned Ettin decision models out of domain? Run: `run/run_all.sh`; numbers in `results/summary.json`; per-item scores in `results/*.jsonl`.

Items, options, gold and the scorer are the ones `browser-decider` used (`run/common.py`, `eval_ood.convert`). TD test = 2000 decisions (full, no subset). Accuracy = argmax of softmax over option scores against the argmax of soft gold. LOWO: no training, so each held-out workflow is scored on its own TD test split; the mean over four workflows equals the pooled number (500 each), so LOWO and TD-test items are identical for these models.

| eval | Ettin-17m | Ettin-68m | Jev | Haiku | Olmicro base 0-shot | Olmicro SFT 0-shot |
|---|---|---|---|---|---|---|
| TD test | 0.736 (ft) | 0.770 (ft) | 0.727 | 0.741-0.747 | 0.308 | 0.326 |
| LOWO (prior 0.470) | 0.353 | 0.413 | - | - | 0.3085 | 0.3255 |
| decider_eval (104) | 0.279 | 0.298 | 0.894 | 0.846 | 0.298 | 0.240 |
| ECE, TD | - | - | - | - | 0.218 | 0.318 |
| ECE, decider_eval | - | - | - | - | 0.231 | 0.264 |
| ms/item (2 threads, shared CPU) | - | - | - | - | 897 TD / 1743 ood | 780 TD / 1863 ood |

Baselines are from the brief and dettin-68m/RESULTS.md (Ettin 0.736/0.770, LOWO 0.413/0.353, prior 0.470, ood 0.298/0.279, Jev 0.894); Haiku/Jev TD values taken from the brief.

## Formulation
Three scorings tried on a 200-decision dev set drawn from the TD *train* split (10 cases per workflow, seed 0): letter token (options lettered), summed log-prob of the option name tokens (text_sum), and length-normalised (text_mean). Prompt: case state, then question and options, cue "Answer:" (base, plain text) or ChatML user/assistant turn (SFT). State prefilled once per case, options scored from a copy of the state. Dev accuracy (ECE): base letter 0.230 (0.219), text_sum 0.315 (0.202), text_mean 0.315 (0.216); SFT letter 0.250, text_sum 0.340, text_mean 0.375 (0.277). Chosen: base text_sum, SFT text_mean. The case state is tokenized as its own piece, so the token split at the state/question boundary differs slightly from tokenizing the whole turn at once.

decider_eval by type (base / SFT): choice 0.141 / 0.125 (64 items), yes/no 0.50 / 0.50 (24), score 0.625 / 0.3125 (16).

## Verdict
Fine-tuning looks worth trying only as a from-scratch bet, not because zero-shot is close. Zero-shot Olmicro is near chance (TD 0.31-0.33 against roughly 0.27 for random choice and 0.47 for the label prior), below Ettin-68m LOWO (0.413) and the prior, and on decider_eval base ties Ettin-68m (0.298) while SFT is worse (0.240); both are far below Haiku and Jev. The choice items (8-way intent) are at chance, and the yes/no items are at 50%. It is also poorly calibrated (ECE 0.22-0.32). So zero-shot does not beat Ettin-68m out of domain, and there is no zero-shot signal to build on; the case for fine-tuning rests on a 275M decoder learning the task in-domain, which this run neither supports nor rules out. Caveat: one prompt wording per formulation, no few-shot examples.
