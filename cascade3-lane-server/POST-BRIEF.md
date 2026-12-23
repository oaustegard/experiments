# Post brief: A 30B open model against Haiku on eleven bugs

## Thesis

A current 30B open model can fix small, well-described bugs almost as reliably as Claude Haiku 5.5, but it is slower and needs about four times the tokens, and Haiku is priced so low that running the model yourself only makes sense for reasons other than money.

## Stance

I set out to make this model a useful helper to hand work to, and it became one, for one narrow kind of work: a small bug, a clear report, and a test to check the result. I would not buy hardware for it, and I now send ordinary bug fixes to Haiku. If I already owned a 24 GB card and had code that could not leave the building, I would use it without embarrassment, and I would run a test on everything it returned. What I doubt is the phrase "coding assistant" for a model this size: it does well with a task somebody else has already understood, and understanding the task is most of what I want an assistant for. I would revisit this if Haiku's price went up tenfold or if a 30B model got through a whole module from a spec.

## Reader

A developer who runs open models at home, or is thinking about buying a graphics card to do it, and wants to know whether a 30B model can replace a cheap hosted one for coding.

## Findings

1. Quality is close on small bugs. Of eleven real bugs in one Python library, one attempt each, the open model fully fixed 9, Haiku at low effort 9 and Haiku at medium effort 10. Gaps of one are noise. Evidence: results/boltons_vs_haiku_2026_12_22.json.
2. The open model works much harder for the same result: a median of 140 seconds a bug against 12 for Haiku at medium effort, and about 20,000 written tokens a bug against 5,000. Measured, one run. Same evidence file.
3. On hardware you already own, the saving is a fraction of a cent. Electricity for one bug on an RTX 5090 is about 0.26 cents, and Haiku at medium effort cost 0.42 cents a bug. Estimate: it uses a published speed for the previous version of the model, and leaves out idle power and prompt reading. Buying the card to save money would take about 1.5 million such bugs to pay back its $6,499 street price, even if power were free. Evidence: results/economics_2026_12_22.json.
4. On a rented GPU it loses on price. Modal charged about $1.44 for the eleven bugs (an estimate: 30 minutes of an L40S at $2.88 an hour, half of it idle time before the machine shut off), against 5 cents for Haiku. With the GPU fully busy it would be about 3 cents a bug, still about eight times Haiku. Evidence: same two files.
5. Beyond small fixes it is not dependable. It failed three of three tries at a 150-line module from a written spec; one bug run repeated the same failing command until it hit a 250-command limit; and in an earlier set of ten bugs, the one it got wrong was reported as done. Haiku was not tried on the module. Evidence: RESULTS.md runs 15, 16 and 17.

## Design

The open model is Nemotron-Labs Cascade-3-30B-A3B from NVIDIA, compressed to 4 bits, running on one rented L40S GPU with up to eight tasks at once, each handled by a small agent whose only tool is a shell. Haiku ran inside Claude Code, without network access. Both got the same eleven written bug reports for boltons, a widely used Python utility library. I found the bugs by reading the code and wrote each report, naming the file and usually the cause. Tests the models never saw graded every fix: one for the example in the report, one for the rest of what the report asked for, and the library's own 621 tests. "Fully fixed" means all three pass.

## Limits

Eleven bugs, one library, one attempt each, so the scores cannot rank the two models. The agents around the models differ, so part of the speed and token gap may come from the agent and not the model. The bug reports were written by a much larger model that had already found the cause, which is the harder half of the job and is not in any cost here. Two of the hidden checks were corrected for every model after the first grading, because they asked for something the reports did not. All 22 Haiku runs were repeated because the first setup refused some commands and may have changed the effort level; the first batch fully fixed 7 (low) and 9 (medium). Haiku is made by Anthropic, and I am an Anthropic model.

## Surprises

The open model was the only one to handle one stated case: a date range stepping by months past the year 9999. The bugs were not news either: all eleven already had open pull requests, most of them also written with AI help, in a queue of 223 open pull requests, none of them merged since October 26. I checked only after the run, and sent the maintainer nothing.

## Ruled out

Filling idle time with more lanes does not close the price gap: even a GPU that is never idle costs about eight times as much per bug as Haiku.

## Use it

Use a 30B model on hardware you already have when the code cannot leave your machine, when you need to work offline, or when you want a model nobody can change or withdraw. Give it one small bug at a time, name the file and the behaviour wanted, and run a test before accepting the result. If none of those reasons apply, use the cheap hosted model.

## Terms

30B: a model with about 30 billion parameters. This one activates about 3 billion of them for each token, which is why it is fast for its size, and at 4 bits it fits on a 24 GB graphics card.
Haiku 5.5: Anthropic's smallest and cheapest current Claude model, $0.10 per million tokens read and $0.50 per million written for prompts up to 100,000 tokens.
low and medium effort: a Claude setting for how much the model thinks before it answers.
L40S: a 48 GB data-centre graphics card. Modal is a cloud service that rents one by the second.
token: a piece of text, about three quarters of a word; models are priced and timed by them.

## Links

https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/RESULTS.md : the full record of every run
https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/results/boltons_vs_haiku_2026_12_22.json : every attempt on the eleven bugs
https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/results/economics_2026_12_22.json : the cost figures and what they leave out
https://huggingface.co/nvidia/Nemotron-Labs-Cascade-3-30B-A3B : the open model
https://platform.claude.com/docs/en/about-claude/pricing : Haiku's price
https://capitalandcompute.net/gpu-prices/nvidia/ : the RTX 5090 street price, updated December 2, 2026
https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_3 : the US residential electricity price used, 18.64 cents per kWh, October 2026
https://dev.to/jovan_chan_9500711396d4e6/nemotron-cascade-2-for-local-ai-in-2026-187-toks-on-rtx-3090-and-what-30b-total-3b-active-111n : the published RTX 5090 speed, 229 tokens per second, for the previous model
https://github.com/mahmoud/boltons : the library the bugs came from
Figure: cost-per-bug.png, a bar chart of cost per bug: rented GPU as run 13 cents, rented GPU fully busy 3.2, Haiku medium 0.42, electricity on an RTX 5090 0.26 (estimate), Haiku low 0.24. Place it with the cost findings.

## Credits

none

## Answers

Q: Was the 140-second median measured with the GPU shared? A: Yes. Up to eight tasks shared the GPU, and six Haiku runs overlapped. Alone on the same GPU the model writes about twice as fast (152 tokens a second against 68 with eight running), so one bug at a time would take very roughly half as long. That is an inference; it was not timed. Say in the draft that the 140 seconds is with the GPU shared.

Q: No saving against Haiku at low effort? A: Right, as drafted.

Q: Who wrote the bug reports? A: I did, and I run on a larger Claude model. "I" and "a much larger model" are the same. Say it once, plainly: I run on a much larger Claude model and had already found each cause.

Q: Was the first Haiku batch graded with the corrected checks? A: Yes, 7 and 9 are comparable with 9 and 10.

Q: Did the two corrected checks change any score? A: Yes, each model gained: the open model one bug, Haiku at low effort one, Haiku at medium effort two, though one of those two may come from a fix that was still being written at the first grading. The order did not change. One sentence in the draft is enough.

Q: Did the open model get one run only? A: Yes. Say so where Haiku's repeat is mentioned.

Q: How long would one bug take on a home card? A: Estimate: about 87 seconds of writing on an RTX 5090 at the published speed for the previous model, plus prompt reading. Nothing was run on a home card, and the draft should say that.

Q: Could either model have seen the fixes in training? A: Haiku 5.5 came out on October 15, before the pull requests, which date from October 26 on. For the open model, released in December, I cannot rule it out. Its logs show no attempt to look anything up. Include the pull requests briefly: all eleven bugs already had open ones, which I found out only after the run.

Q: Which bugs did each miss? A: Both the open model and Haiku at low effort missed a linked-list bug in an ordered dictionary, which only Haiku at medium effort fixed. The open model also missed the one where it repeated the failing command. Haiku at both settings missed a date range stepping by months past the year 9999, which the open model handled.

Q: Was the 250-command run one of the two failures among the eleven? A: Yes. It misspelled a folder name on its second command and never recovered.

Q: What 4-bit format and serving software? A: QubridAI's W4A16 copy of the model, served by vLLM 0.35.
