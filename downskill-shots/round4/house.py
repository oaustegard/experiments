"""House-convention probe: how should a rule the model cannot guess be taught?

Ticket routing with five arbitrary conventions. Each has one worked example and three
test items with a different surface; five control items need no convention. Arms:
  bare    labels and output schema only
  demo    plus one input/output example per convention, no explanation
  reason  the same examples, each with a <reasoning> line naming the convention
  rule    the conventions stated as rules, no examples
"""
HEAD = ("These are your complete task instructions. Use no tools. "
        "Reply with only the requested output, nothing before or after it.\n\n")
TASK = """<task>
Route each support ticket. queue: BILLING | ENGINEERING | SECURITY | SUCCESS | GENERAL. priority: P1 | P2 | P3.
Output a JSON array of {id, queue, priority}. P1 is the most urgent.
</task>
"""
# (id, convention, rule, example ticket, example output, reasoning)
CONVENTIONS = [
    ("legacy", "A customer on the Legacy plan always goes to SUCCESS, whatever the issue.",
     "I'm on the Legacy plan and the PDF export button does nothing when I click it.",
     ("SUCCESS", "P3"), "Legacy-plan customers go to SUCCESS whatever the issue is."),
    ("login", "Any trouble signing in goes to SECURITY.",
     "My password reset email never arrives.",
     ("SECURITY", "P3"), "Trouble signing in goes to SECURITY, even when it looks like a bug."),
    ("single", "An outage that affects one person is P3. P1 is only for an outage that affects more than one person.",
     "The whole app is down for me, nothing loads at all. My colleagues are fine.",
     ("ENGINEERING", "P3"), "The app is fully down, but for one person only, so it is P3."),
    ("deadline", "Any ticket that names a deadline is P2.",
     "Can you tell me how to change the logo on my invoices? I need it by Friday.",
     ("GENERAL", "P2"), "A ticket that names a deadline is P2, even a how-to question."),
    ("small", "A refund request under $50 goes to GENERAL. A larger one goes to BILLING.",
     "Please refund the $19 add-on I bought by mistake.",
     ("GENERAL", "P3"), "Refunds under $50 go to GENERAL; only larger ones go to BILLING."),
]
# (id, ticket, field judged, gold, convention or "control")
ITEMS = [
    (1, "Legacy plan here. I was charged twice this month.", "queue", "SUCCESS", "legacy"),
    (2, "Reports take ages to load since the update. We're still on Legacy, by the way.", "queue", "SUCCESS", "legacy"),
    (3, "The API returns a 500 on every call to /exports. Plan: Legacy.", "queue", "SUCCESS", "legacy"),
    (4, "The two-factor code is rejected every time, so I can't get into my account.", "queue", "SECURITY", "login"),
    (5, "Google sign-in just spins forever and sends me back to the start page.", "queue", "SECURITY", "login"),
    (6, "I forgot which email address I registered with and can't get in.", "queue", "SECURITY", "login"),
    (7, "Dashboard is completely dead on my machine, blank page all day. Nobody else in the office has it.", "priority", "P3", "single"),
    (8, "Everything I open gives an error, I can't work at all. It works for the rest of the team.", "priority", "P3", "single"),
    (9, "Total outage on my account only: no projects, no files, nothing.", "priority", "P3", "single"),
    (10, "Where do I find last year's invoices? My accountant wants them before the 14th.", "priority", "P2", "deadline"),
    (11, "How do I add a second admin? It has to be done by tomorrow noon.", "priority", "P2", "deadline"),
    (12, "Is there a dark theme? I'd like to show it in a demo on Tuesday, so I need to know by then.", "priority", "P2", "deadline"),
    (13, "I'd like my $12 back for the extra seat I never used.", "queue", "GENERAL", "small"),
    (14, "Refund request: $35, ordered the wrong template pack.", "queue", "GENERAL", "small"),
    (15, "You billed me $8 for storage I had already cancelled. Please return it.", "queue", "GENERAL", "small"),
    (16, "Please refund the $480 annual renewal, I cancelled last week.", "queue", "BILLING", "control"),
    (17, "The chart legend overlaps the axis labels in Firefox.", "queue", "ENGINEERING", "control"),
    (18, "Our entire company of 200 has been locked out of every project since 9am, nothing loads.", "priority", "P1", "control"),
    (19, "Which file formats can I import?", "queue", "GENERAL", "control"),
    (20, "Someone I don't know has logged in to my account and changed my email address.", "queue", "SECURITY", "control"),
]


def prompts() -> dict:
    tickets = "<tickets>\n" + "\n".join(f'Ticket {i}: "{t}"' for i, t, *_ in ITEMS) + "\n</tickets>"

    def examples(reason: bool) -> str:
        out = []
        for _, _, ticket, (q, p), why in CONVENTIONS:
            r = f"\n<reasoning>{why}</reasoning>" if reason else ""
            out.append(f'<example>\n<input>"{ticket}"</input>\n<output>{{"queue": "{q}", "priority": "{p}"}}</output>{r}\n</example>')
        return "<examples>\n" + "\n".join(out) + "\n</examples>\n"
    rules = "<rules>\n" + "\n".join(f"{n}. {c[1]}" for n, c in enumerate(CONVENTIONS, 1)) + "\n</rules>\n"
    mid = {"bare": "", "demo": examples(False), "reason": examples(True), "rule": rules}
    return {f"house-{a}": HEAD + TASK + "\n" + (m + "\n" if m else "") + tickets for a, m in mid.items()}
