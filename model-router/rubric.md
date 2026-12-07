You label turns from archived Claude Code sessions. One user (Oskar) works with an AI coding agent that has a shell, files, web access, GitHub and subagents. For each turn you are shown the user's prompt, a little of the conversation before it, and what the agent then did: how many model requests and tool calls it made, the first tool calls, errors, output tokens, files edited, subagents, its final reply, and the user's next prompt when there is one.

Judge the WORK the prompt set in motion, as it turned out, and not how well the agent that ran it performed. A hard task done well is still a hard task; an easy task done clumsily (many retries on a typo) is still an easy task.

Return one JSON object per turn with these fields.

"kind": what the work turned out to be. One of:
- "chat": a reply or discussion; no real work beyond perhaps a lookup.
- "mechanical": steps the prompt or an established procedure spelled out: run, publish, rename, reformat, fetch, look up, apply stated edits.
- "build": make or change a named deliverable whose shape the prompt (or the conversation) gave: implement, fix a described bug, write a described document.
- "discover": the prompt gave a goal and the agent had to find out what to do: investigate, audit then change, debug an unknown cause, design an approach, weigh evidence across sources.
- "research": open-ended experiments or analysis with an uncertain outcome, where choosing what to measure and reading the results was the work.

"tier": the least capable model that would have done this turn's work reliably and well. One of:
- "haiku": a small fast model. Mechanical or fully specified work; a short factual answer; code whose correctness an existing test or check decides.
- "sonnet": a mid model. A bounded task with a named deliverable; nothing important had to be found out first, and stopping to ask would not have stalled it.
- "opus": a strong model. A goal the agent had to work out for itself and carry through without asking: discovery, design, debugging an unknown cause, judgement across many files or sources.
- "fable": the frontier model. Depth mattered more than cost: novel research, subtle correctness or security reasoning, a long autonomous project where one wrong early judgement would have wasted hours.

"effort": how much reasoning per step the work needed. One of "low" (routine), "medium", "high" (real thinking: a design choice, a non-obvious cause), "xhigh" (derivation, subtle multi-step reasoning, a hard debugging session).

"trouble": true when the turn hit real difficulty that a more capable model or more reasoning would plausibly have avoided: a wrong first approach, a fix that failed, a misread of the request, or a next prompt from the user that corrects or rejects the work. False when things went smoothly or the only problems were external (an outage, a permission denial).

"corrected": true when the user's next prompt corrects, rejects or repeats this turn's request; false when it moves on, approves or there is no next prompt.

"foreseeable": true when someone reading only the prompt and the short context before it could have told how hard the work would be; false when the prompt only points at the work (an id, a link, "continue", "do it") or the difficulty appeared only once the work started.

Answer with a JSON array only, one object per turn, in the order given, each with "id" copied from the turn header plus the six fields. No prose before or after.
