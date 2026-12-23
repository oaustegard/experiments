# Other diagram kinds (`app: diagram`)

Body is a `- ` list; nesting is two spaces. A long label is shrunk or cut, so keep names short.

## mind, org, family (trees)
```
---
app: diagram
kind: org
---
- Ana Ruiz | Director
  - Bo Chen | Operations
    - Cy Dale | Depot
  - Di Evans | Sales

~ Cy Dale -- Di Evans: advises
```
`|` starts a second line in a box. `family`: a couple is one line, `- Ann + Bob Lee | m. 1990`, children nested. `mind`: one root, branches nested. A `~` line adds a cross-link (`->`, `<-`, `<->`, or `--` for no arrowhead); both names must match existing things, without the `| …` part. Its label goes after the colon, never in `{label=…}`.

## lanes (process: who does what)
```
---
app: diagram
kind: lanes
---
- Guest: Books a table
- Host: Free table?
  - Host: Confirms {label=Yes}
  - Host: Offers another time {label=No}
- Guest: Arrives

~ Host: Offers another time -> Books a table: Try again
```
`- Who: step`, in order; consecutive steps are joined automatically. Indented lines are branches that rejoin at the next unindented step; `{label=Yes}` names the branch. A step ending in `?` draws as a decision.

`~ step -> step: label` adds an arrow the list does not draw. The two labels are written differently: `{label=Yes}` on an indented step, `: Yes` at the end of a `~` line. Each works only there.
- Back to an earlier step: a `~` line. The step also keeps its automatic arrow to the next unindented step, if there is one.
- A decision's answer that goes straight to a step already written: a `~` line from the decision (`~ Free table? -> Arrives: No`), and only the other answer indented.
- Skip ahead: a `~` line from a step with no branches to a later step replaces its automatic arrow.
- One answer ends the process while the other goes on: indent everything that follows under the answer that goes on, so no unindented step is left for the ended one to join.

## timeline
`- When: what happened`, oldest first. When = `2024`, `2024-03`, `2024-03-09`, `March 2024` or `44 BC`; a range `1990–1999` is a band. A colon followed by a space separates when from what. No `~` lines.

## seating
`- Table 1: Ann, Bob, Cara`. Commas separate people (`\,` keeps one inside a name). No `~` lines.

Shapes for tree, lanes and net items: `{.rectangle}` `{.rounded}` `{.ellipse}` `{.diamond}` `{.hexagon}` `{.parallelogram}` `{.cylinder}` `{.note}`.
