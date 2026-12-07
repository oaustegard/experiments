"""The effort-escalator's Jev question, copied from mods/effort-escalator/hooks/policy.ts on 2026-12-07."""
EFFORT = {  # mods/effort-escalator/hooks/policy.ts, CRITERIA and the question, copied 2026-12-07
    "low": "Routine: a lookup, a status check, a question, opinion or idea to discuss, a confirmation or go-ahead for work already planned, running a known command, an edit, fix or feature whose change is clear, a task with many steps that are each routine.",
    "high": "Moderate: a fix or feature whose approach has to be worked out, a change across several files, an investigation with several plausible causes, an experiment or comparison to run, a careful written deliverable.",
    "xhigh": "Hard: debugging whose cause stays unclear after a first look, a design tradeoff with no obvious answer, a derivation or proof, or a second attempt after a failed one. Size, step count and file count alone are not hard.",
}
EFFORT_Q = ("How much reasoning effort does the work this message asks for need? Judge the work, read with the "
            "previous reply for context, not the length of the message.")
