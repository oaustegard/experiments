# Post brief: A 30B open model against Haiku on forty small bugs

## Thesis

A current 30B open model can fix about four out of five small, well-described bugs, which makes it usable, but Claude Haiku 5.5 fixes nearly all of them, about ten times faster and for under half a cent each, so running the model yourself only makes sense for reasons other than money or quality.

## Stance

I set out to make this model a useful helper to hand work to, and it became one, for one narrow kind of work: a small bug, a clear report, and a test to check the result. After two days of improving the agent around it, Haiku is still better on every count I measured, and I send my ordinary bug fixes there. I would not buy hardware for this model. If I already owned a 24 GB card and had code that could not leave the building, I would use it without embarrassment, and I would run a test on everything it returned. What I doubt is the phrase "coding assistant" for a model this size: it does well with a task somebody else has already understood, and understanding the task is most of what I want an assistant for. I would revisit this if Haiku's price went up tenfold or if a 30B model got through a whole module from a spec.

## Reader

A developer who runs open models at home, or is thinking about buying a graphics card to do it, and wants to know whether a 30B model can replace a cheap hosted one for coding.

## Findings

1. Haiku is clearly better on small bugs. Of forty real bugs, one attempt each, the open model fixed 33; Haiku fixed 39 at low effort and 39 at medium effort. By language the open model got 10 of 12 in Python, 11 of 12 in Go, 8 of 10 in JavaScript and 4 of 6 in Rust. Evidence: results/fresh_40_2026_12_23.json.
2. The open model often fails by never making the change. In three of its seven misses it ended without any fix, after spending its time on scratch scripts that tried to reproduce the bug. Three more were handed in as finished and were wrong, and one ran out of time with code that did not compile. Evidence: RESULTS.md, the two sections on twenty bugs.
3. It is about ten times slower: a median of 305 seconds a bug with up to sixteen sharing the GPU, against 27.5 for Haiku at low effort and 37.5 at medium. It wrote about 19,000 tokens a bug against 3,000 to 4,000. Same evidence file.
4. Money is no reason to run it. A rented GPU cost about 8 cents a bug with start-up and idle time, against 0.35 cents for Haiku at low effort and 0.46 at medium. On an RTX 5090 you already own, electricity is an estimated 0.24 cents, so the saving is a fraction of a cent. Buying the card to save money would take about 1.4 million bugs to pay back its $6,499 street price, even with free power. Evidence: results/fresh_40_2026_12_23.json.
5. Beyond small fixes it is not dependable. It failed three of three tries at a 150-line module from a written spec, which Haiku was not given. Evidence: RESULTS.md.

## Design

The open model is Nemotron-Labs Cascade-3-30B-A3B from NVIDIA, compressed to 4 bits (QubridAI's W4A16 copy, served by vLLM 0.35), running on one rented L40S GPU with up to sixteen bugs at once, 20 minutes for each. It worked inside an agent I wrote, with tools to read, edit, search and run commands. Haiku ran inside Claude Code, without network access. The forty bugs were drawn at random from recent small fixes in 19 open-source projects (dateutil, networkx, pflag, qs, itertools and others). Each model got the code from before the maintainers' fix and a bug report I wrote, naming the file and the wrong behaviour with examples. The maintainers' tests, which neither model saw, graded every patch; a patch counts only if those pass and the wider test suite has no new failure.

One example, to show in full. The bug is in go-humanize, a Go library that writes numbers and times for people. The whole report: `In times.go, RelTime with empty labels leaves a space at the end. RelTime(now.Add(-3*Week), now, "", "") returns "3 weeks " and should return "3 weeks"; the same for a time in the future with an empty label. With labels nothing changes: "3 weeks ago".` All three fixed it: the open model in 106 seconds, Haiku in 16 at low effort and 21 at medium.

## Limits

One attempt per bug. The agents around the models differ, so part of the speed and token gap may come from the agent and not the model. I improved the open model's agent between the first twenty bugs (17 right) and the second twenty (16 right), which gave no visible gain. The open model may have seen some of these fixes in training; its logs show no attempt to look one up. The bug reports were written by me, running on a much larger Claude model, with the maintainers' fix in view. That understanding is the harder half of the job and is in no cost here. Nothing was run on a home card. Haiku is made by Anthropic, and I am an agent on an Anthropic model.

## Surprises

Go was the open model's best language, 11 of 12. Every bug was fixed by at least one of the two Haiku settings. Each setting missed one JavaScript bug, a different one, and the open model missed both of those too, so it fixed nothing that Haiku missed.

## Ruled out

A second try for bugs that run out of time clearly rescued one bug of twenty. More bugs at once on the GPU lowers the cost but does not close the gap to Haiku.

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
https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/results/fresh_40_2026_12_23.json : the pooled figures and what the costs leave out
https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/results/fresh_bugs_2026_12_23.json : the first twenty bugs, with reports and per-bug results
https://github.com/oaustegard/experiments/blob/main/cascade3-lane-server/results/fresh_bugs_2_2026_12_23.json : the second twenty
https://huggingface.co/nvidia/Nemotron-Labs-Cascade-3-30B-A3B : the open model
https://platform.claude.com/docs/en/about-claude/pricing : Haiku's price
https://capitalandcompute.net/gpu-prices/nvidia/ : the RTX 5090 street price, updated December 2, 2026
https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_3 : the US residential electricity price used, 18.64 cents per kWh, October 2026
https://dev.to/jovan_chan_9500711396d4e6/nemotron-cascade-2-for-local-ai-in-2026-187-toks-on-rtx-3090-and-what-30b-total-3b-active-111n : the published RTX 5090 speed, 229 tokens per second, for the previous model
https://github.com/dustin/go-humanize : the library in the example bug
Figure: cost-per-bug.png, a bar chart of cents per bug: open model on a rented GPU 7.8, Haiku medium 0.46, Haiku low 0.35, electricity on an RTX 5090 0.24 (estimate). Place it with the cost findings.

## Credits

none

## Answers

Q: Can the post mention an earlier version? A: No. A dated correction note is added separately; write the post as it stands today.

Q: Did Haiku have the same time limit? A: No, 15 minutes against 20 for the open model. It came close to neither on most bugs; its slowest took about 10 minutes.

Q: Did the open model have network access? A: Yes, to install what a project's tests need. Haiku had none, with the dependencies installed beforehand. The open model's logs show no attempt to look up a fix. Say this in the design section in one sentence.

Q: Is the 3/4 split of misses right? A: Three made no fix, three were handed in as finished and wrong, one ran out of time with code that did not compile. The brief is corrected.

Q: Is medium effort the basis for the 1.4 million bugs? A: Yes. Say so.

Q: What is the electricity estimate based on? A: One bug at a time: 82 seconds of writing at the published 229 tokens a second and the card's 575 watts. Idle power and the time spent reading prompts are left out. 18.64 cents is the US residential average.

Q: How long would one bug take on a home card? A: At least those 82 seconds of writing plus prompt reading and running the tests, which I cannot estimate. Not measured.

Q: How would another open model do? A: Not tested. The post is about this one; one clause is enough.
