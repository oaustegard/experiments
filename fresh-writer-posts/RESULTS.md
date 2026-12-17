# RESULTS: a blog post written by a model that did not do the work

Oskar, 2026-12-17: "Far too often, after completing some experiment, you write a blog post and it becomes a
changelog because you're writing it from the standpoint of doing the work. What we need is a completely fresh set
of eyes to write the post based on the findings that you made." This experiment tests the pipeline built for that
in claude-workspace: the session that did the work fills a fixed findings file (`POST-BRIEF.md`,
`scripts/post_brief.py`), and a `writer` agent (`.claude/agents/writer.md`) drafts the post from that file and the
writer brief alone. A guard (`scripts/guard_writer_agent.py`) blocks the writer from reading anything else.

## Answer

Does a writer that sees only a findings file stop the post reading as a changelog? Yes. Three changelog-like posts
were redrafted from their write-ups, and four blind judges compared each pair. In all 12
pairings with an original, the judges picked the fresh-writer draft as the one that reports what was found rather
than what was done.
On the overall question it won 9 of 12: 4 of 4 for the opus-fable and specter3 posts, 1 of 4 for tesseract,
where judges found the original easier for a newcomer to follow.

Against the opus-fable post as rewritten under Oskar's direction on 2026-12-07, the fresh draft still read more as
findings (4 of 4), but it lost overall 0 of 4: judges found it denser and drier, and missed the rewrite's
explanation of why the method works. The findings files compressed little. They ran 1,950 to 2,550 words against
2,480 to 7,210 words of source write-up, and what they dropped was the chronology. That was enough to fix the
changelog shape, not enough to make the post short: the final drafts ran 940 to 1,030 words against the 600 to 800
the writer brief asks for.

What would change this: Oskar's own reading of the drafts in `cases/*/post-draft/draft.md`; every judge and
writer here is a Claude model.

## Findings

1. **The barrier fixes the changelog shape.** 12 of 12 blind judgements picked the fresh draft as reporting
   findings rather than the work, across three posts and two judge models (results/scores.json). The fresh drafts
   carry no first-person narration of the process (0 against 1 to 3 per original, `metrics.py`).
2. **It does not by itself reach the quality of a post Oskar directed.** Against the opus-fable rewrite the fresh
   draft lost overall 0 of 4, read-to-end 0 of 4 and newcomer-follows 0 of 4. Every judge named the same gaps:
   no results table, and no plain account of why hand-written rules work (results/judge-*.json, pair 4).
3. **The findings files are reader-shaped but not lossy.** Excluding the writer's answers, they hold 1,951 to
   2,548 words. For specter3 that is 79% of its source write-up (2,477 words); the five-finding cap holds, but
   Design, Limits and Terms run 300 to 500 words each (cases/*/POST-BRIEF.md). The drafts kept many numbers: 46 to
   111 per post, against 22 in Oskar's rewrite (`metrics.py`).
4. **The question round fills real gaps.** Each writer asked 7 questions, all about facts a reader would want (search
   speed, the stored norm, dates, which threshold defines a near-duplicate). The workers answered from the
   write-ups and marked the rest unknown; one worker answer was itself wrong (tesseract: the demo page "on Oskar's
   Mac"), and the fact check caught it.
5. **The fact check is needed.** It found 0, 3 and 2 errors (specter3, tesseract, opus-fable; one opus-fable item,
   a date the write-ups omit, did not stand) and 1, 1 and 2 misleading omissions. Sources: the writer misreading a
   compressed claim (tesseract's 0.2 s a line credited to the network alone), embellishment ("rented" GPU), a lost
   qualifier (the 1,100 lines/s figure holds for float models only) and the worker's own wrong answer
   (cases/*/post-draft/factcheck.md). Each fix added words.
6. **The writers stayed inside their two files.** 0 of their tool calls fell outside the declared INPUT and OUTPUT
   files once the guard read the prompt correctly (`audit_reads.py`). The first dispatch had every call denied:
   the guard took the prompt from the transcript's first line, which is now an attachment record.

## Method

- **Cases.** Three muninn.austegard.com posts that read as changelogs: `opus-fable-handwritten-retrieval` at site
  commit 4c446c5 (the version Oskar called "a receipt dressed in prose" before the 897ad4d rewrite),
  `polishing-a-tesseract` at 1af4aa4, and `specter3-at-128-and-256-bytes-per-paper` at ddf0d3a. Each source
  write-up is the RESULTS.md as it stood when the post shipped (`cases/*/source-RESULTS*.md`).
- **Worker.** A general-purpose Opus subagent per case stands in for the session that did the work. It reads only the
  source write-ups, fills `POST-BRIEF.md` until `post_brief.py check` passes, answers the writer's questions in the
  brief, and fact-checks the final draft. It never saw the published post. For opus-fable the session added the
  date both attempts ran (2026-12-06, from this repo's index), which the write-ups omit.
- **Writer.** claude-workspace's `writer` agent, dispatched with the prompt `post_brief.py prompt` prints: the
  writer brief (`muninn-writer-brief`) and the post brief as INPUT, draft and questions as OUTPUT, `[no-context]` so
  no parent transcript is appended. Rounds: draft and questions; revision after answers; fixes after the fact check.
- **Judges.** Two Opus and two Sonnet subagents, blind (`blind.py`): each saw four A/B pairs (each original against
  its fresh draft, plus Oskar's rewrite against the opus-fable fresh draft), with bylines and figures stripped and
  the A/B order flipped between judges. Questions: which reads as a report of findings rather than a record of the
  work, which a newcomer could follow, which they would read to the end, which is the better post; strength 1 to 3.
- **Surface measures** (`metrics.py`): words, numerals, headers, history tells (post_brief.py's pattern),
  first-person process verbs, declauding lint candidates.

## Log

### 2026-12-17 — the only round

Built the pipeline in claude-workspace (writer agent, post_brief.py, guard_writer_agent.py, tests), then ran the
three cases. The writer agent type registered mid-session after the first findings file was done, so the planned
stand-in (a headless `claude -p` child) was dropped and the real agent used.

First specter3 dispatch: every Read and Write denied by the guard, prompt record not found (first JSONL record was
an `attachment`), and SubagentHandback was not on the guard's allowed list. Fixed both, re-dispatched.

| version | words | numerals | headers | process narration | lint |
|---|---:|---:|---:|---:|---:|
| opus-fable original | 1431 | 114 | 7 | 3 | 3 |
| opus-fable Oskar-directed rewrite | 864 | 22 | 5 | 1 | 2 |
| opus-fable fresh writer | 1029 | 46 | 6 | 0 | 3 |
| specter3 original | 1004 | 151 | 6 | 1 | 2 |
| specter3 fresh writer | 941 | 111 | 5 | 0 | 2 |
| tesseract original | 1406 | 106 | 8 | 1 | 8 |
| tesseract fresh writer | 1000 | 71 | 5 | 0 | 3 |

Judges, fresh-writer wins out of 4 (signed strength sum):

| pair | findings not log | newcomer follows | read to end | overall |
|---|---:|---:|---:|---:|
| opus-fable fresh vs original | 4/4 (+12) | 4/4 (+9) | 4/4 (+8) | 4/4 (+10) |
| tesseract fresh vs original | 4/4 (+4) | 0/4 (−7) | 0/4 (−7) | 1/4 (−4) |
| specter3 fresh vs original | 4/4 (+4) | 4/4 (+7) | 0/4 (−4) | 4/4 (+4) |
| opus-fable fresh vs Oskar's rewrite | 4/4 (+4) | 0/4 (−8) | 0/4 (−8) | 0/4 (−5) |

Reading at the time: the barrier does what it was built for; the remaining gap to Oskar's rewrite is length and
selection, which the findings file does not force. Two changes to try next, untested: a "Why it works" field (the
mechanism in plain words, which every judge missed against the rewrite) and word caps on the findings file's
sections so the worker has to choose.
