# Calendar and Gantt schedule (cal)

Every item is one line: a date (or a span of dates), then `: `, then its words.

```
- 2028-06-05: Launch day
- 2028-06-07 to 2028-06-09: Offsite
- 2028-06-12 09:00-10:30: Retro {color=green every=week times=6}
- 2028-06-20 22:00 to 2028-06-21 01:00: Party
```

- Dates are `YYYY-MM-DD`. Times are `HH:MM`, with a range `09:00-10:30`.
- Head `zone: Europe/Paris` (an IANA name) fixes the time zone. Without it, times read in the reader's zone.
- A colour name is a head line `green: Sam` (the name says what the colour means); an item uses `{color=green}`.
- Colour only the items the user gave a colour.
- Repeats: write one line for the first date, with `{every=week times=6}` (the first included) or
  `{every=month until=2028-12-01}` (the last start date). `every` is `day`, `week`, `month` or `year`. It works on
  spans past midnight too. Do not list the dates one by one.
- Words beside an item are fine; a footnote is `^[the note]`.

## Gantt (a schedule)

The head needs `view: gantt`. Each top-level line is a group (a phase) with its own dates; its tasks are the
lines indented by exactly two spaces, each with its own dates.

```
---
app: cal
title: Garden build
view: gantt
---
- 2028-04-03 to 2028-04-28: Beds
  - [x] 2028-04-03 to 2028-04-10: Dig out turf
  - 2028-04-11 to 2028-04-20: Frame {done=50%}
- 2028-05-01 to 2028-05-09: Planting
  - 2028-05-01 to 2028-05-09: Seeds in {done=0%}
```

- Progress: `{done=50%}` for a part-done task; `- [x] ` before the date for a finished task (100%). No progress
  means 0%.
- Group dates are the phase's span; the grader checks each group's and each task's dates exactly.
- Keep to two levels: a group, and its tasks indented two spaces. The grader checks that depth only.
- A line with no readable date (no `YYYY-MM-DD: `) is not an item, and the grader flags it.
