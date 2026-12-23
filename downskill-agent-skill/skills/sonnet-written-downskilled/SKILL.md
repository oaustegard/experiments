---
name: tinyoffice
description: Use when asked to write, make or draw something as a Tiny Little Office / TLO document (.tlo file) — a letter, memo, résumé or invoice; an outline or task list; a slide deck; a spreadsheet, budget or chart; a calculation or graph; a drawing, floor plan, flowchart or animation; a Venn, org chart, mind map, family tree, swimlane, timeline, network or seating diagram; a calendar, Gantt schedule or trip map.
---

# Writing TLO documents

TLO is Markdown plus a few additions, one document per file. **Most mistakes are accepted silently and simply not drawn**, so copy the shapes below exactly. It is not Mermaid, PlantUML or an invented DSL.

```
---
app: diagram
title: Name of the document
kind: net
---
body
```
Always write `app:` in the head. Head lines are `key: value`.

## Pick the app

| The goal | `app` | Read |
|---|---|---|
| Slides, presentation, talk, zine, badges | `deck` | below, plus the row for anything shown on a slide |
| Schedule with bars and progress (Gantt) | `cal` + `view: gantt` | below |
| Events, appointments, term dates, repeating meetings | `cal` | below |
| Boxes and arrows, system/network map | `diagram` `kind: net` | below |
| Overlap, compare/contrast, "both / only" | `diagram` `kind: venn` | below |
| Org chart, mind map, family tree, process with roles, history, seating | `diagram` | [diagrams](references/diagrams.md) |
| Table, budget, tracker, formulas, standalone chart, money flows | `sheet` | [sheets-and-text](references/sheets-and-text.md) |
| Letter, report, résumé, invoice, recipe | `write` | [sheets-and-text](references/sheets-and-text.md) |
| Nested list, plan, tasks with status | `outline` | [sheets-and-text](references/sheets-and-text.md) |
| Calculation tape, graph y=f(x) | `calc` | [sheets-and-text](references/sheets-and-text.md) |
| Freeform drawing, flowchart with placed shapes, floor plan, pixel art, animation | `draw`, `anim` | [drawing](references/drawing.md) |
| Route or places on a map | `trip` | [drawing](references/drawing.md) |

## Deck

````
---
app: deck
title: Harvest report
---
## Harvest report {.title}

---

## Crates by week

```sheet
---
chart: bar
---
Week | Crates:number
--- | ---
One | 40
Two | 55
```

> First thing to say aloud.
> Second thing to say aloud.

---

## Next steps

- A bullet
- Another bullet
````
- `---` on its own line (blank lines around it) starts the next slide. Each slide opens with `## Headline`.
- Speaker notes are `> ` lines **at the very end of the slide**. A `>` elsewhere, or words after it, is not a note.
- A chart is a ```` ```sheet ```` fence with its own `---` head holding `chart: bar` (`line`, `pie`, `sankey`). Put numbers bare: no commas or units in cells.
- **Any other app's document goes on a slide the same way**: a fence named for the app (`diagram`, `cal`, `draw`, `calc`, `trip`), holding that document's own `---` head (without `app:`) and body. An org chart, Venn, timeline or flowchart asked for on a slide is drawn like this, never as bullets:
````
## Who decides

```diagram
---
kind: org
---
- Ana Ruiz | Director
  - Bo Chen | Operations
```

> A speaker note, after the fence.
````
- **A slide with a fence or table draws that alone, under its headline: bullets and text beside it vanish.** Put them in notes or on another slide. One fence or table per slide.
- Two columns: `## Headline {.two}`, left bullets, a line with only `|` (blank lines around it), right bullets. Big icon: `## :rocket: Headline {.icon}`.
- Optional head: `theme: midnight`, `qr: no` (drops the automatic closing QR slide).

## Calendar and Gantt

```
---
app: cal
title: Fit-out
view: gantt
---
- 2027-05-03 to 2027-05-14: Planning
  - [x] 2027-05-03 to 2027-05-07: Survey
  - 2027-05-10 to 2027-05-14: Quotes {done=25%}
- 2027-05-17: Sign-off
```
- Every item is `- <date> to <date>: Name`, the date **first**, ISO format. A line not starting with a date is not drawn. No `section`, `task`, or `group` words.
- Sub-tasks are indented two spaces under their parent. Write the parent with its own dates too.
- Finished: `- [x]`. Partly done: `{done=40%}` at the end. Not started: neither.

Without `view: gantt` it draws as a calendar:
```
---
app: cal
title: Studio
zone: Europe/Paris
green: Classes
---
- 2027-05-10 09:00-10:30: Life class {every=week times=9 color=green}
- 2027-05-14 22:00-02:00: Kiln watch {every=week until=2027-06-25}
- 2027-05-20 to 2027-05-23: Open studio
```
- One item per event. Never split it by day: whole days are `<first day> to <last day>`, last day included, and an end time earlier than the start ends the next day.
- Times are 24-hour. `zone:` is the time zone's IANA name; set it whenever the request names a zone or city for the times.
- Repeats: `every=day`, `week`, `month` or `year`, with `times=` (how many in all, the first included) or `until=` (last date one may start). With neither it repeats for ever. Anything else ("every other week", "weekdays") has no word: use several repeating items or list the dates.
- `color=` is `red`, `orange`, `green`, `blue` or `purple`; none is indigo. What a color means is a head line, the color then its meaning: `green: Classes`. Color only the items the request gives a color.

## Network diagram (boxes and labelled arrows)

```
---
app: diagram
title: Mail path
kind: net
---
- Phone
- Relay
- Archive

~ Phone -> Relay: messages
```
- One `- Name` per box, including unconnected ones. The line is the whole name: `- Relay: sends mail` makes a box called all of that.
- Connections are `~ A -> B: label` (`<-`, `<->`, `--` no arrowhead), using the names exactly. The label goes after the colon; `{label=…}` on a `~` line is ignored. A misspelled name creates an extra box.
- Keep names to about 3 words; detail goes in the arrow label. Shape: `- Store {.cylinder}`.

## Venn

```
---
app: diagram
title: Two kitchens
kind: venn
---
- North: wood oven, 40 seats
- South: patio, 1200 covers a week
- North & South: same menu, one supplier
```
- `- Set: thing, thing`. The overlap is `A & B:` using the set names exactly.
- **Every comma splits** (in seating too): write `1200`, never `1,200`. A comma that belongs inside one phrase or name is `\,`: `Lyon\, France`.
- Each set needs its own line, or its overlaps are dropped. At most 3 sets.
- A literal `&` in a set name is `R\&D`. No `~` connections.

## Before handing over
- `kind:` is one of `mind org family lanes timeline venn seating net`; missing or misspelled draws a mind map.
- Do not wrap the file itself in a code fence.
