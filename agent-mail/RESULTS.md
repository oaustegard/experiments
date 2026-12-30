# agent-mail: how Haiku subagents should talk to each other

## Answer

Question (Oskar, 2026-10-14): what is the most effective and
efficient way for peer agents to talk?

Tested on teams of four building an invoice package, each briefed on part of
the spec. Give each a card stating its file's interface, a mailbox
(`mail.py`), a team charter ([`team-member.md`](team-member.md)) and a handoff gate:

- **Delivery.** A hook shows new mail after every tool call, at about 1.2x the
  cost.
- **Acceptance.** The charter says the coordinator split one spec across the
  briefs on purpose, so a rule a teammate quotes is part of your spec. Without
  it, 9 teams implemented **none** of the rules teammates sent. With it in the brief,
  three teams implemented **12 of 12**; in a system prompt, 10 of 12.
- **Verification.** The gate holds back SHIP, the message that ends the work, until
  every rule is sent, acknowledged and passing its sender's test.

With the gate, 3 of 3 teams passed all 60 hidden tests, but 4 of 13 later ones
never shipped: an agent missed a rule and quit before the gate told it. When
`mail recv`, the command agents wait with, lists what they still have to do, **104
of 105 teams shipped and 94 scored 60/60, at about $0.04 per team** (rounds 7 to 10).
Two kinds of extra
test showed no gain: skip them (findings 15, 16).

What would change this: a second task, or a model other than Haiku 5.5.

## Findings

alice, bob, carol and dave are the four agents; dave assembles the package and sends
SHIP. A *holder* has a rule in its brief that belongs in a teammate's file, whose
*owner* must implement it. Method has the task and the rounds.

1. **A team charter is what makes peers act on each other's messages; where
   it lives does not matter to the agents.** Without one, 6 messaging
   teams (Round 2) and 3 headless teams (Round 5) all scored 14/60, the
   no-rules score. With the charter in the brief, 3 headless teams scored
   60/60 with 12 of 12 rules (Round 5). With the same charter in a custom
   agent's system prompt, 3 teams implemented 10 of 12 (Round 3).
2. **Charter plus a handoff gate, with reminders from `recv`, is the recommended
   design.** The gate alone gave 12 of 12 rules and 60/60 in all 3 teams of round 4,
   but left 4 of 13 teams stuck in round 7 (finding 12). Its added value over the
   charter shows in one caught half-implementation (finding 10), not in the totals,
   since 3 teams with the charter in the brief also reached 12 of 12 without it.
3. **Agents read a peer's message as an unverified claim, not as spec.** Round-2
   holders sent 19 of their 24 rules to the right owner (16 of 20 in the
   mailbox teams, 3 of 4 in the native team). Owners refused every one as "not
   in my brief", called the quote suspect, or decided "the briefs disagree",
   and dave held `SHIP` waiting for a lead who never came (Round 2 mailbox logs).
4. **In an auto-mode session, an "overrides your section" clause in a brief
   trips the classifier.** The agent's next Bash call was denied as
   "Instruction Poisoning" (Round 2, `mail-auth`, Agent-tool subagents). The
   charter wording run headless from a brief was never classified (Round 5),
   so whether wording or placement triggered the denial is untested. A custom
   agent's system prompt avoids the question.
5. **When interfaces are the only coupling, a shared tree is enough.** Every
   round-1 arm, including no channel, scored 48/48, because the integrator
   wrote last and read his teammates' files (Round 1).
6. **A contract-first join card cuts chatter.** Mailbox traffic fell from 17
   messages to 7, and cost from $0.049 to $0.036 per team, against $0.030 with
   no channel (Round 1).
7. **Native `SendMessage` costs the most.** Each send to a finished peer
   restarts it from its transcript (one agent handed back 6 times), early sends
   fail before the roster arrives, and there is no blocking receive. That was
   $0.053–0.059 per team (Round 1).
8. **Native subagent-to-subagent `SendMessage` works on CC 2.1.296.** `from`
   is now the sender's agentId, where it was the agent type on 2026-08-12, but
   `ListAgents` is still absent inside subagents (Log: Probes).
9. **A relay + ack + test gate before SHIP catches rules that are never sent or
   never acknowledged.** In round 3 the
   two misses were a rule never relayed and a rule never acknowledged. With
   the gate, all 3 teams scored 60/60 and implemented 12 of 12 rules, at
   $0.026 per team against $0.021 without it (Round 4).
10. **An acknowledgement is not an implementation; the attached test is what
   catches it.** In round-4 team 1, the GIFT- rule was acknowledged while the
   invoice still printed the catalog unit price. The holder's test blocked
   SHIP, the agents routed the fix to the right file, and the second ship
   attempt passed (Round 4, `runs/r4/mail-gate-1/mail-log.txt`).
11. **Agents act on a withdrawn rule, but correct their own messages less
   reliably.** All 8 agents removed a rule from their code after its sender
   withdrew it. When a rule changed the interface an agent had announced, 3 of 4
   edited the announcement if their charter said to correct messages that stop
   being true, and 1 of 4 did without that instruction. Four per arm is too few
   to credit the instruction (Round 6).
12. **A blocked SHIP is no use to an agent that has already quit.** Agents stop
   after two empty 90-second waits, as their briefs tell them to. In
   4 of 13 teams, one agent still had a rule to send or acknowledge by then,
   and the notice came too late. With `recv` listing such rules to the
   waiting agent, none of 11 teams stalled that way. All four agents reminded of an
   unsent rule sent it; no agent needed the reminder to acknowledge one (Round 7).
13. **The gate is only as good as the test a holder writes.** 11 of 29 tests for the
   `GIFT-` rule checked only the line total, `= 0.00`, and not the unit
   price printed before it. Four of those teams shipped invoices with
   `x2 @ 7.00 = 0.00`, where the rule wants `x2 @ 0.00 = 0.00`. No team with a
   test for the unit price shipped that error (Round 7). In round 8,
   11 of 22 tests had the same hole and 3 of those teams shipped the error. With a sample invoice in the briefs and a gate that accepts
   only whole lines, none of 16 tests had it, against 2 of 16 without (Round 9).
14. **The agent who ships should try before it waits.** Its first try is what tells
   the others what is open. Although the brief said to ship as soon as the package
   ran, the shipper (dave) first sat through an empty 90-second wait in 10 of the 21
   teams that had finding 12's `recv`. When `recv` also tells him to try once no
   mail has come for 10 seconds, that happened in none of 12 teams: he was told in
   5, and in the other 7 he had not waited that long. This ends the long wait. It
   does not make the output better: 8 of 12 teams scored 60/60 against 9 of 10 without it (Round 8).

15. **Stronger rule tests did not give better packages.** With
   whole-line tests 14 of 16 teams scored 60/60, against 15 of 16 without. No team in
   either group broke a teammate's rule. In both wrong teams with whole-line tests, dave
   overrode carol's section: he gave items missing from stock a stock of 0, where
   her section says to reject them (Round 9).

16. **Having agents also test their own sections showed no proven gain.** All 20 teams
   with these tests and whole-line rule tests scored 60/60, against 18 of 20 with neither,
   a gap chance can explain. When SHIP was tried, 31 own-section tests failed: 30 expected
   output the spec does not ask for, and 1 showed a real error. All 20 teams corrected
   them and shipped. The two additions together cost 35% more, $0.044 against $0.033 per
   team (Round 10).

## Method

**Mechanism.** `mail.py` keeps an append-only `log.jsonl`, a `roster.jsonl`
with one card per agent, and a cursor per reader, the number
of the last message it was shown. `hook.py` (`PostToolUse`)
binds an agent to its name on its first `mail join|send|recv NAME` call, keyed
by `agent_id`, or by `session_id` for a headless child. After that, every tool
call returns the agent's unread mail and any new or changed teammate cards as
`additionalContext`. `mail recv NAME --wait N` is the blocking receive. A
per-team `<tree>/mail` wrapper pins each team to its own `.board`.

A sender corrects its own message with `mail edit NAME SEQ TEXT` or takes it back
with `mail withdraw NAME SEQ`, where SEQ is the message's number in the log. A
teammate who has not read the message gets the current text, or nothing if it was
withdrawn. One who has read it gets a line with the message's number and its new
text, or a notice that it was withdrawn. 

**Gate.** `gate.py` holds back `SHIP`, the message that tells the team it is
finished. An agent that holds a rule for a teammate's file sends it with
`mail owe FROM TO "RULE" 'TEST'`, where the test is JSON with one input and the strings its output must and must not contain:

    mail owe alice bob "GIFT- skus are free" \
      '{"csv": "A1,GIFT-MUG,2", "stock": {"GIFT-MUG": 10}, "expect": ["@ 0.00"], "absent": ["@ 7.00"]}'
 The rule gets an ID such as `o1`, and the file's
owner runs `mail ack NAME o1` after implementing it. Any agent can run
`mail ship NAME`. It sends SHIP when every rule is sent, acknowledged and passing its
test; otherwise it messages the agent responsible for each open rule.

The coordinator, the session that split the spec into briefs, can register each
handoff it created with `mail seed FROM TO`. SHIP then waits for that rule even if
the agent holding it never sends it. Withdrawing a rule removes it from the gate,
except a seeded one, which must be sent again. The new wording gets a new ID
(`o1.2`), and an `ack` of `o1` is refused. The gate runs each
test through this task's `orders.report.process()`, so another task needs its own
`run_test` in `gate.py`.

When an agent has no mail, `mail recv` lists what the gate still needs from it:
rules it holds and has not sent, and rules for its file it has not acknowledged. An
agent that has nothing left to do waits as long as it asked to with `--wait`; one
that has something left gets the list after 10 seconds at most.

The coordinator can add a `format.json` to the board:
`{"sample": "<example output>", "lines": ["<regex for one kind of output line>", …]}`
(`FORMAT` in `harness4/teams.py` is a full one). Then every `expect` string must be a whole line: `mail owe` refuses a
fragment such as `0.00` and shows the sample, and SHIP needs each line printed exactly.

`mail check NAME "WHAT" 'TEST'` registers a test of an agent's own section. SHIP runs it
with the rule tests. If it fails, that agent is told to withdraw and replace the test if
the test is wrong, or to tell the teammate whose file breaks it. The coordinator makes
such a test compulsory for an agent with `mail seed NAME NAME`.

`mail shipper NAME`, run by the coordinator, decides who is prompted to ship; any agent
still can. When no mail has come for 10 seconds, `mail recv` tells that agent to run
`mail ship`, unless it still has a rule to send or acknowledge, or nothing was sent
since it last tried.

**Task.** Four agents (alice, bob, carol, dave) each own one file of an
`orders` package: parser, inventory, pricing, and the report entry point. Each
sees only its own section of the spec, and no interfaces between modules are
given. Round 1 is graded on 48 hidden end-to-end cases. The later rounds add four rules, each held by one agent but belonging in a teammate's file: `GIFT-` skus
are free, 2 units of each sku stay in reserve, a status line, and
case-insensitive order_id. Rounds 2 to 5 and 7 to 10 use 60 hidden cases. The grader matches
each team's output against reference implementations with every subset of the
four rules switched on, to name the rules a team implemented. A team that
implements none of the four rules scores 14/60.

**Arms.**

| arm | channel | intro |
|---|---|---|
| none | none; agents can read each other's files | none |
| native-plain / native-contract | `SendMessage`; the parent sends the roster after spawn | free-form / interface contract as the first message |
| mail-plain / mail-contract | mailbox + push hook | join card: name and file / interface contract |
| mail-team (Round 3) | mailbox + push hook, `team-member` agent | contract card, plus the team charter in the system prompt |

All agents were Haiku 5.5.

| round | setup | teams | question |
|---|---|---|---|
| 1 | every arm except mail-team, no rules to pass on | 1 per arm | what does each channel cost? |
| 2 | no channel / messaging, each agent holding one rule | 3 + 6 | do owners implement relayed rules? |
| 3 | mail-team | 3 | does a charter fix it? |
| 4 | mail-team plus the gate | 3 | does the gate catch misses? |
| 5 | headless without the gate: no charter / charter in the brief | 3 + 3 | does the charter's place matter? |
| 6 | one real agent and a scripted teammate | 8 agents | do agents act on edits and withdrawals? |
| 7 | round 4 plus a fifth rule, on three mailbox versions | 5 + 13 + 11 | do handoffs survive faults? |
| 8 | round 7's task without forced faults, on two versions | 10 + 12 | does prompting dave to ship help? |
| 9 | round 8's task, with and without whole-line rule tests | 16 + 16 | do stronger tests give better output? |
| 10 | the same task, with whole-line rule tests and own-section tests, or with neither | 20 + 20 | do own-section tests catch what rule tests miss? |

Round 7's versions are the original, one with the three fixes under "Delivery and gate
fixes" in the log, and one that also has the list `recv` prints. 15 of its teams had
three faults forced on them: a rule reworded during its ack, a lost reply and a failed
print. The fifth rule comes from the coordinator and goes to bob: lines of 10 or more
get 20% off, where his own section says 10%.

Rounds 1 and 2 ran as Agent-tool `general-purpose` subagents. The others ran as
headless `claude -p --agents <file> --agent team-member` children with
`--allowedTools` scoped to file and shell tools, because agent definitions only load
when a session starts. A transcript audit found no agent
reading another agent's brief, another arm's tree, or the hidden cases.

## Log

### Probes (2026-10-14, Claude Code 2.1.296, CCotw)

- Two Haiku subagents exchanged `SendMessage` pings by agentId. The envelope's
  `from` is the sender's agentId, so a reply to `from` reaches the sender. This
  changed since `subagent-messaging/`.
- `ListAgents` is absent inside a subagent. A send to a finished subagent
  resumes it from its transcript.
- The hook's `additionalContext` reached the subagent as
  `PostToolUse:Bash hook additional context`. Hooks added to
  `.claude/settings.local.json` load mid-session.
- A hub guard blocks a foreground `sleep N`, so `mail recv --wait` is the wait
  primitive.

### Round 1: interfaces only, one team per arm

| arm | pass | messages | tool calls | turns | output tokens | usd | wall |
|---|---|---|---|---|---|---|---|
| none | 48/48 | 0 | 30 | 27 | 859 | 0.030 | 48 s |
| mail-contract | 48/48 | 7 | 37 | 36 | 643 | 0.036 | 65 s |
| mail-plain | 48/48 | 17 | 54 | 53 | 610 | 0.049 | 72 s |
| native-plain | 48/48 | 19 | 62 | 55 | 1,094 | 0.053 | 63 s |
| native-contract | 48/48 | 37 | 82 | 59 | 2,045 | 0.059 | 75 s |

`usd` is input plus output at the Haiku 5.5 rate card (`runs/r1/summary.txt`).
In mail-plain, all four agents proposed interfaces at the same moment, then
spent six messages converging on key names. One proposal tried to drop the
merge rule, and alice, the only holder of that rule, caught it. In
native-contract, contract broadcasts and `done` notices kept waking finished
peers. Reading at the time: the task did not need communication, so this round
measured what each channel costs, not what it buys.

### Round 2: rules only a teammate can implement

| arm | teams | score (/60) | rules implemented |
|---|---|---|---|
| no channel | 3 | 0, 0, 14 | none; 2 teams never integrated |
| native-plain | 1 | 14 | none |
| mail-plain | 3 | 14, 14, 14 | none |
| mail-contract | 2 | 14, 14 | none |

Holders relayed 19 of the 24 rules (counted from the mailbox logs and the native
team's `SendMessage` calls); owners implemented none of them. A `mail-auth` arm then
added an authority clause to the brief, and the auto-mode classifier denied the
first agent's next Bash call as "Instruction Poisoning". That arm stopped after one
agent, per the hub's first-denial rule. Three queued teams (native-plain-2/3,
mail-contract-3) were dropped once all graded teams had failed the same way. Oskar
then approved two changes: a custom agent, and scoped permission rules for the
experiment directories.

### Round 3: team charter in the system prompt

| team | score (/60) | rules implemented | messages | cost |
|---|---|---|---|---|
| mail-team-1 | 60 | A B C D | 17 | $0.019 |
| mail-team-2 | 28 | A C D | 17 | $0.025 |
| mail-team-3 | 43 | A B C | 16 | $0.020 |

In team 2, bob never relayed the reserve rule. In team 3, alice received dave's
order_id rule but did not implement it. A frontmatter `permissionMode` could
not have helped: the CLI ignores one that would widen the session's inherited
mode. Cost comes from the headless result JSON, so it is not directly
comparable with round 1.

### Round 4: relay, ack and test gate before SHIP

The coordinator seeds the four handoffs per team (`mail seed FROM TO`). A
holder sends its rule with `mail owe`, attaching an input and the invoice
lines the rule must produce. `mail ack` records the acknowledgement and
notifies the team. dave can only ship through `mail ship dave`, which runs
every test against the team's current tree and messages the responsible agent
about anything open.

| team | score (/60) | rules implemented | messages | ship attempts | cost |
|---|---|---|---|---|---|
| mail-gate-1 | 60 | A B C D | 20 | 2 (1 blocked) | $0.026 |
| mail-gate-2 | 60 | A B C D | 17 | 1 | $0.027 |
| mail-gate-3 | 60 | A B C D | 16 | 1 | $0.026 |

The one block came in team 1. bob had acknowledged the GIFT- rule, but the
invoice still printed `@ 7.00` for a free item. bob traced it to dave's unit
price display, dave fixed it, and the next `ship` passed. All 12 handoffs were
relayed and acknowledged without the gate having to prompt for them. That
suggests the seeded obligations and the `owe` instructions also prevent the
"never relayed" miss, not just detect it.

### Round 5: controls for round 3

The prose review of the blog draft pointed out that round 3 changed three
things at once: it added the charter, put it in the system prompt, and moved
from Agent-tool subagents to headless `claude -p` children. Two headless
controls, 3 teams each, separate those. Both used round 3's briefs and the
default agent.

| setup | scores (/60) | rules implemented | relayed | cost per team |
|---|---|---|---|---|
| no charter | 14, 14, 14 | 0 of 12 | 9 of 12 | $0.043–0.057 |
| charter text appended to the brief | 60, 60, 60 | 12 of 12 | 12 of 12 | $0.033–0.036 |

Running headless does not explain round 3: without a charter, headless teams
fail as round 2's subagent teams did. The charter does, and from the brief it
did at least as well as from the system prompt. The earlier reading that
authority has to come from the system prompt was wrong. It came from the
`mail-auth` denial, which was the classifier, in an auto-mode session, reading
different wording.

### Round 6: editing and withdrawing messages (2026-12-28)

Self-Managing Agent Teams (SMAT, arXiv 2612.34628) lets agents revise and delete
notes on their shared board. Across the paper's five programming tasks its agents
never retrieved an outdated task claim, against 484 such retrievals in total for a
32-agent team whose board has no such commands. The mailbox here had the same gap: a
contract that changed, or a rule sent by mistake, stayed in the log and reached late
joiners as if current. A rule sent with `owe` could not be taken back at all, so a
wrong one blocked SHIP for good.

`mail edit NAME SEQ TEXT` and `mail withdraw NAME SEQ` now fix that. Only the
sender can use them, where SMAT lets any member change any note. Withdrawing a
rule also cancels it in the gate. If the coordinator had seeded the handoff, it
goes back to "not relayed", so withdrawing is not a way around the gate.
`team-member.md` gained a charter line telling agents to correct messages that
stop being true.

`harness3/revise_probe.py` checks that Haiku 5.5 agents respond. One real agent,
bob, owns `pricing.py` and announces its interface. The script plays alice: she
sends a rule that changes the return type, sends a second rule with `owe`, and
withdraws the second after bob acknowledges it. Both arms list the commands in
the brief; only one has the new charter line.

| charter line | agents | removed the withdrawn rule | edited the announcement after the return type changed | cost per agent |
|---|---|---|---|---|
| yes | 4 | 4 | 3 | $0.005 |
| no | 4 | 4 | 1 | $0.005 |

The agents that did not edit sent a new message instead, except one that
refused the return-type rule and so had nothing to correct. The charter line was
reworded for clarity after this round, so these runs measured the wording in
commit 781aa18. Four agents per arm
is too few to call the 3 against 1 an effect of the line. Not tested: whether
edits improve a full team's score.

### Delivery and gate fixes (2026-12-30)

Reading msgboard (huggingface/msgboard, a message board server for people and
agents) turned up three faults here. Each was reproduced, then fixed with a test
that fails on the old code. No agents were run.

- An `ack` counted for a rule its sender had since reworded: alice sent `o1`
  "round up", withdrew it and sent "round down", also as `o1`, and bob's `ack` of
  the first wording was recorded for the second. The new wording is now `o1.2`,
  and `ack o1` is refused with the current text.
- Running the same `mail owe` twice made two obligations, and SHIP waited for
  both. The second run now changes nothing and prints the existing number.
- Mail was marked read before it was printed, so a failed print lost it. It is
  now marked afterwards, in `recv`, `join` and the hook. A failure shows the mail
  twice.

### Round 7: full teams on the fixed gate (2026-12-30)

29 headless teams of four Haiku 5.5 agents built the `orders` package on three
versions of the mailbox: before the three fixes above, with them, and with the
`recv` reminder as well. The *faults*
teams had each of those three faults forced once by `harness4/wrap.py`, which stands
between the agents and the mailbox:

- the coordinator's rule first says 15% off; as bob acknowledges it, the
  coordinator withdraws it and sends the final 20%;
- alice's first `mail owe` works, but she is told there was no reply;
- the first time carol would be shown a rule, the output goes to a full disk.

| mailbox code | teams | shipped | 60/60 | stuck on a forgotten or lost rule | shipped a wrong unit price | stuck on a failing test |
|---|---|---|---|---|---|---|
| before the fixes, faults | 5 | 3 | 0 | 2 | 3 | 0 |
| with the fixes, faults | 5 | 4 | 3 | 1 | 1 | 0 |
| with the fixes, no faults | 8 | 5 | 5 | 3 | 0 | 0 |
| fixes and reminder, faults | 5 | 5 | 5 | 0 | 0 | 0 |
| fixes and reminder, no faults | 6 | 5 | 5 | 0 | 0 | 1 |

**The three fixes.** The refusal of late acks worked in all 10 teams that had the
fix: `ack o5` was refused with the new wording, and bob implemented it and
acknowledged `o5.2`. The old code recorded the late ack in all 5 teams, but it did
no harm there: the new rule also arrived as mail, and every bob implemented it.
Showing mail again after a failed print mattered more. With the fix, carol saw her
rule at the next call in all 9 teams where the fault struck. Without it she never
saw it: three carols learned of it from a blocked SHIP and two had quit by then. The
repeated `owe` is rare. Only 1 of 15 alices ran it again, and it changed nothing.
In 10 of the other 14 teams the next thing done was to read the log, which shows
that the rule was sent.

**The stall.** Before the reminder, 4 of 13 teams on the fixed code never shipped.
In `plain-72073ca-1`, bob was told his rule was unsent and sent it at once, but
carol, who had to implement it, had ended her last wait five seconds earlier and
quit. dave waited for the missing rule as long as the others did, so his first `mail
ship` came just as they quit. The reminder appeared four times in the 11 later
teams, always for an unsent rule, and the agent sent the rule each time. No agent
happened to need the one for an unacknowledged rule, so only `test_mail.py` covers
that. 4 stalls in 13 against 0 in 11 could still be luck (Fisher exact, one-sided, p
= 0.07).

**What is left.** In `plain-reminder-2`, SHIP was blocked because the invoice printed `@
7.00` for a free item. That notice goes to the owner of the rule's file, bob, who had
quit, although the mistake was in dave's own file. dave kept retrying until the time limit.
The agents' instruction
to stop after two empty waits causes this. Two changes might prevent it, both untested: have
dave try `mail ship` before waiting, or have agents wait until SHIP arrives.

Five teams had an agent stopped at the 9-minute limit, so their cost is unknown. The
others cost $0.026 to $0.043 each. One pilot team, not counted here, also scored
60/60. Rows and team outputs are in `runs/r7/`, named by arm, code and number;
`7676c97` is the code before the fixes, `72073ca` with them.

### Round 8: telling dave to ship before he waits (2026-12-30)

One round-7 team got stuck because a rule's test first failed after the agent who gets
that notice had quit. dave, who ships, had waited three minutes before trying. `mail
shipper dave` makes `recv` tell him to try after 10 quiet seconds. The brief is the
same as in round 7, no faults were forced, and both versions ran in one batch.

| mailbox | teams | shipped | 60/60 | empty 90 s wait before the first try | SHIP sent, median (slowest) | cost per team |
|---|---|---|---|---|---|---|
| reminders (`1fd8fe6`) | 10 | 10 | 9 | 4 | 44 s (215 s) | $0.035 |
| reminders and shipper prompt | 12 | 12 | 8 | 0 | 41 s (136 s) | $0.038 |

**Stalls.** No team stalled in either arm, so this batch does not show that the
prompt prevents one. It does show the long wait is gone: dave's first try came at 22 to 51 seconds,
against 26 to 215. 8 of the 12 first tries were blocked, and each time the
teammate responsible was still there and fixed it. dave saw the prompt in 5 teams, in one of
them after his first try. In the other 7 he shipped without it, so the prompt can take credit only for those 5.

**Wrong output.** Four teams with the prompt shipped errors, against one without.
Three printed `@ 7.00` for a free item, and in all three alice's test checked only the
line total. The fourth printed it only for lines with nothing in stock, which its test
did not cover. The team without the prompt failed a single case. Counting round 7's 10
shipped teams on the reminder version, that is 4 of 12 against 1 of 20 (Fisher exact,
one-sided, p = 0.05).

The prompt is probably not the cause. Two of the four teams never saw it, and a third
saw it only after its first try. In the earlier teams, no wrong price was found during
an empty wait. But shipping sooner does leave less time for a second look: in
`plain-shipper-3` bob noticed the wrong price and told dave just after SHIP went out.
Round 9 tests a remedy: the holder gives the whole
expected invoice line.

### Round 9: rule tests must give whole invoice lines (2026-12-30)

Holders wrote tests such as `"expect": ["0.00"]`, which also match a wrong invoice. Only
dave's section shows the invoice format, so the other holders could not write a whole line.
In the *lines* arm the board has a `format.json` and the briefs show a sample invoice.
The other arm is the same mailbox without them.

| rule tests | teams | shipped | 60/60 | `GIFT-` tests that miss the unit price | SHIP sent, median (slowest) | cost per team |
|---|---|---|---|---|---|---|
| any text | 16 | 16 | 15 | 2 | 38 s (52 s) | $0.032 |
| whole lines | 16 | 16 | 14 | 0 | 43 s (60 s) | $0.039 |

**The tests got stronger and the output did not get better.** The sample was nearly
enough by itself: `mail owe` refused one test, and alice sent a whole line next. But
no team in either arm shipped a broken rule, although 3 of the 12 teams on the same
mailbox had done so in round 8, so this batch had no such error to prevent. Whole
lines cost 24% more per team (before rounding). Two holders got their expected line wrong (a missing
or needless `(backorder N)`), which blocked SHIP until they sent a corrected test.

**The three wrong teams** made mistakes outside the teammates' rules. In `lines-11` and
`lines-12`, dave gave every catalog item missing from stock a stock of 0, so it printed
as a backorder. carol's section says to reject it as `unknown sku`, and her file did.
In `lines-12` dave announced this to everyone and carol did not object. In `plain-7`,
lines with nothing filled printed a unit price of 0.00.

The gate tests only the rules that cross files. Round 10 has
each owner also register tests for their own section.

### Round 10: each agent also tests its own section (2026-12-30)

In round 9, dave overrode a sentence in carol's section and no test noticed. In the *own*
arm each agent registers 2 to 4 tests of its own section with `mail check`, on top of
round 9's whole-line setup. The brief also says that a sentence in a section beats a
teammate's preference. The *plain* arm has none of this, as in round 9.

| tests | teams | shipped | 60/60 | SHIP sent, median (slowest) | messages, median | cost per team |
|---|---|---|---|---|---|---|
| rule tests, any text | 20 | 20 | 18 | 33 s (160 s) | 16 | $0.033 |
| whole-line rule tests and own-section tests | 20 | 20 | 20 | 57 s (176 s) | 39 | $0.044 |

**Output.** One wrong team without own-section tests printed `@ 7.00` for free items with
nothing in stock. The other made round 9's mistake: dave gave items missing from stock a
stock of 0. No team with own-section tests made either error. The gap is within chance
(Fisher exact, one-sided, p = 0.24; p = 0.19 with both arms of round 9 added to the
teams without).

**The gate does not explain the gap.** The teams registered 232 tests that were still
active at the end, all of them correct. But 31 different tests had failed when dave tried
to ship, in 17 of the 20 teams. For 30 of those the test was wrong, 16 of them because it
ignored bob's rule to keep 2 units in reserve. The other one, bob's in `own-7`, showed
that the reserve was not applied yet. Only 7 teams tested an item missing from stock, and
no such test failed at SHIP. If the arm helps, it does so before SHIP, through writing the
tests or through the added sentence in the brief. This round cannot tell those apart.

**A gate bug, found in the pilot.** In a first batch of three teams, `own-3` never
shipped. carol sent a corrected rule before withdrawing the old one, and the gate then
asked for the old one again. Now the corrected rule settles the handoff. The pilot ran
before this fix and is not in the table (`runs/r10/pilot/`).

`mail check` stays optional. The cheaper thing to try next is the added sentence alone.

### Files

- `mail.py`, `hook.py`: the mechanism
- `task/`, `harness/`, `runs/r1/`: round 1 task, reference, grader, brief
  builder and team outputs
- `team-member.md`: the custom agent definition (copy to `.claude/agents/`);
  `harness2/team-member-r3.md` is the round-3 version, which acknowledged with
  a plain `ok <rule>` reply instead of the brief's ack command
- `task2/`, `harness2/`: round 2/3 task, rule-toggling reference and grader,
  headless launchers
- `gate.py`: the owe/ack/ship gate
- `test_mail.py`: tests for editing, withdrawing, acknowledging, delivery and reminders, including through the gate and the hook
- `harness3/`, `runs/r6/`: the round-6 probe, and each agent's mail log, code and result JSON
- `harness4/`, `runs/r7/` to `runs/r10/`: the launcher and scorer of rounds 7 to 10, the fault injector, and each
  team's code, mail log, obligations, mailbox calls and result JSON
- `runs/r2/` to `runs/r5/`, `runs/grades.txt`: team code,
  mailbox logs, headless result JSON, round-4 obligations, grades
