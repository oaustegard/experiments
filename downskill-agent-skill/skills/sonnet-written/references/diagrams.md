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
`|` starts a second line in a box. `family`: a couple is one line, `- Ann + Bob Lee | m. 1990`, children nested. `mind`: one root, branches nested. A `~` line adds a cross-link; both names must match existing things, without the `| …` part.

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
```
`- Who: step`, in order; consecutive steps are joined automatically. Indented lines are branches that rejoin at the next unindented step; `{label=Yes}` names the branch. A step ending in `?` draws as a decision. Loop back with `~ Host: Offers another time -> Books a table`.

## timeline
`- When: what happened`, oldest first. When = `2024`, `2024-03`, `2024-03-09`, `March 2024` or `44 BC`; a range `1990–1999` is a band. A colon followed by a space separates when from what. No `~` lines.

## seating
`- Table 1: Ann, Bob, Cara`. Commas separate people. No `~` lines.

Shapes for tree, lanes and net items: `{.rectangle}` `{.rounded}` `{.ellipse}` `{.diamond}` `{.hexagon}` `{.parallelogram}` `{.cylinder}` `{.note}`.
