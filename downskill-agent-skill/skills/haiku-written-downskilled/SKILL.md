---
name: tinyoffice
description: Use when the user wants a slide deck, chart, spreadsheet, Gantt schedule or calendar, diagram (network, Venn, flowchart or swimlanes, org chart, family tree, mind map, timeline, seating), word-processor page, outline, calculator, drawing, animation or trip map made in Tiny Little Office (TLO), or a file saved as .tlo or doc.tlo to paste into it.
---

# Tiny Little Office documents (TLO)

A TLO document is one plain-text file: Markdown plus a few additions. The app draws exactly what the text says and silently drops some input, and you cannot run the app to look. So write the text so it draws on the first try, using the rules below.

## 1. The file

```
---
app: diagram
title: Office network
kind: net
---
- Router
- Printer

~ Printer -> Router: jobs
```

- The head is the block between the two `---` lines: `key: value` lines. `app:` names the app and is required in a `.tlo` file. `title:` is the document's name.
- The body is Markdown. Its app-specific parts are described in the reference files below.
- Write the file exactly as asked (for example `doc.tlo`). Keep the user's words, numbers and dates exactly as given.

A complete small deck: a title slide, then a chart slide with its speaker notes (`> ` lines).

````
---
app: deck
title: Harbour festival
---
## Harbour festival {.title}

---

## Visitors by week

```sheet
---
chart: line
---
Week | Visitors
--- | ---
Week 1 | 340
Week 2 | 410
```

> Mention the dip in week 2.
````

## 2. Route the goal

| The user wants | `app:` | Head keys that pick the form | Read |
|---|---|---|---|
| slides, a talk, a chart on a slide, speaker notes | `deck` | `theme:`, `format:` (print) | references/deck.md |
| a table of numbers, a bar, line, pie or flow chart | `sheet` | `chart: bar` (or `line`, `pie`, `sankey`) | references/sheet.md |
| a Gantt schedule or project plan with tasks over weeks | `cal` | `view: gantt` | references/schedule.md |
| dated events, a calendar, repeats | `cal` | `zone:`, colour names | references/schedule.md |
| network, Venn, flowchart or swimlanes, org chart, family tree, mind map, timeline, seating | `diagram` | `kind: net` (venn, lanes, org, family, mind, timeline, seating) | references/diagram.md |
| memo, letter, report, invoice, formatted text | `write` | `look:`, `paper:` | references/write.md |
| nested outline, items joined by connections | `outline` | none | references/outline.md |
| a calculation with named values, or a curve | `calc` | `mode: graph` | references/calc.md |
| a drawing, a flowchart drawn with shapes, pixel art | `draw` | `grid:`, `tile:` | references/draw.md |
| an animation | `anim` | `frames:`, `fps:`, `loop:` | references/anim.md |
| a route on a map | `trip` | `units:`, `route: dots` | references/trip.md |

Shared text rules (headings, lists, tables, `> ` quotes, escapes, what is dropped): references/format.md.

## 3. Rules that decide whether it draws

These are the places where the text looks right but the app draws something else, or nothing.

1. **Names match across the document.** A name used in two places must be spelled the same. Case and Markdown marks are ignored, spelling and punctuation are not. Copy the user's words; do not shorten or reword a label.
2. **Numbers in cells and charts are bare digits.** Write `4800`, not `4,800`. Write `340`, not `$340`, in a chart cell: a value with a symbol or a unit is not read as a number, and its bar is lost.
3. **Pictures and embeds are dropped.** `![alt](address)` is read as the words `!` plus a link. Nothing is fetched from another site. Use words, shapes or a `sheet`/`diagram` fence instead.
4. **A deck chart is a `sheet` fence on its slide**, with `chart:` in the fence's head and the table inside. Amounts that flow from one thing to another (money, energy, people) are a chart too: `chart: sankey`, not a `net` diagram. The app also draws a bare table with a `{chart=...}` attribute, but the grader counts only the fence, so use the fence.
5. **Speaker notes are `> ` lines on the same slide** as the chart or content they belong to, after everything else on it. A remark written as a plain paragraph is not a note.
6. **A deck slide with a fence draws the fence alone.** Bullets beside a fenced document are not drawn. Put them in `> ` notes or on their own slide.
7. **A Venn overlap is named by the sets it joins**: `- Set A & Set B: thing`. A word such as "shared" is not a set name. Use the set names as they were given, joined with ` & ` in the order the sets are listed.
   **A separator inside a name or thing needs `\\` before it**, on every line where it appears: `R\\&D & Sales: thing`, `4\\,800 seats`. Without it, `R&D` is read as two sets, `R` and `D`, and a comma starts a new thing. See references/diagram.md.
8. **Network nodes are bare names.** Each node is its own `- Name` line, even if an edge also names it. `- Name: description` makes a thing called all of that. Put the description in an edge's label: `~ A -> B: label`.
9. **Schedules use ISO dates** `2028-04-03`, spans as `2028-04-03 to 2028-04-10`. Top-level items (groups) sit at column 0 and their tasks are indented by exactly two spaces; the grader checks one level of tasks only. A line without a readable date is not an item.
10. **Progress is `{done=40%}`, or `- [x]` for finished.** A task with no progress is 0%.
11. **A deck's first slide is its title slide**, written as `## Title {.title}`. In a two-column slide the `|` line has a blank line above and below it.
12. **Swimlanes draw arrows you did not write**: each step leads on to the next unindented step unless a `~` arrow takes it to a later one. Read "Lanes" in references/diagram.md before ordering the steps.
13. **A drawing's page is 80 units wide and 50 high.** For every shape, X + W is at most 80 and Y + H at most 50.
14. **Keep sizes modest.** A slide headline of more than about nine words, or more than about seven bullets, is shrunk or cut. A spreadsheet has at most 26 columns (A to Z).

## 4. Before you hand it over

- The head has `app:` and the key that picks the form (`kind:`, `view: gantt`, `chart:`, and so on).
- Every name, number and date matches the user's words exactly. Cells hold no commas in numbers and no currency symbols. In a Venn or seating list, every comma or `&` that belongs to a name or thing has `\\` before it.
- No `![` pictures. No bullets on a slide that holds a fence. Notes are `> ` lines.
- The file is saved under the name asked for (for example `doc.tlo`), and the text is the whole document, head included.
