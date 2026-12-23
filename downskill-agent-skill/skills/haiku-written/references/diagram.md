# Diagram Maker (diagram)

The head's `kind:` says how the items are drawn. Items are list lines; connections are `~` lines.

```
---
app: diagram
title: Kitchen devices
kind: net
---
- Router
- Printer
- Tablet
- Shed

~ Tablet -> Router: wifi
~ Printer -> Router: jobs
```

Connections: `~ A -> B: label` (arrow), `<-` (arrow the other way), `<->` (both ways), `--` (plain line). Ends name
things by their words, exactly as the item line writes them (before ` | `).

## Kinds

| `kind:` | Item line | Connections |
|---|---|---|
| `net` | `- Name` (the whole line is the name) | joins any two names; a name used only in a connection is drawn too |
| `venn` | `- Set: thing, thing` and `- A & B: thing` | none (not drawn) |
| `seating` | `- Table: Ann, Bob` (a list of names) | none (not drawn) |
| `timeline` | `- When: what happened` | none (not drawn) |
| `lanes` | `- Who: what they do` (one step a line) | joins steps by their words, or `Who: words` |
| `org` | `- Name \| Role`, children nested by two spaces | dotted tie `~ A -- B: label` |
| `family` | `- Name + Name \| m. 1948`, children nested | dotted tie |
| `mind` | nested list, children by two spaces | cross-link `~ A -> B: label` |

Connections in a tree or in `lanes` must name an item that exists, or they are not drawn.

### Network

- Name each node on its own `- Name` line. Keep the name bare: `- Printer: 3rd floor` makes one thing called
  `Printer: 3rd floor`.
- Put a description on the connection as its label, not on the node.

### Venn

- One line per set: `- Harbour: 40 seats, open late`. Its things follow the colon, separated by commas.
- An overlap is named by the sets it shares: `- Harbour & Hillside: free parking`. Three sets:
  `- A & B & C: thing`.
- Each thing is a short phrase (two to four words), copied from the user's words. Every word a thing carries must
  sit in that one thing: `open late` is one thing, never split by a comma.
- Never write a comma inside a number: `4800`, not `4,800`.

### Lanes (swimlanes, a process passed between people)

```
- Customer: Places the order
- Sales: Checks stock
- Warehouse: Packs it
~ Checks stock -> Packs it: if in stock
```

Steps run down the margin in order. An indented step is a branch. Name a step in a connection by its words
(`Packs it`), or `Who: words` if two steps share the words.

### Timeline

```
- 1843: First program
- 1936: The machine is described
```

Dates or years go before the colon, in the order they happened.

### Seating

```
- Table 1: Ann, Bob, Cy
- Table 2: Dee, Eli
```

### Trees: org, family, mind

```
- Ada Diaz | Chief executive
  - Eve Marsh | Finance
~ Eve Marsh -- Ada Diaz: advises
```

Box shapes for an item (trees, lanes, net): a class on the item, `{.rectangle}`, `{.rounded}`, `{.ellipse}`,
`{.diamond}`, `{.hexagon}`, `{.parallelogram}`, `{.cylinder}`, `{.note}`.

## Traps

- A connection with no matching item is not drawn in a tree or lanes; in a net it is still drawn.
- A connection in venn, seating or timeline is not drawn.
- A line `- Name: words` in a net names the whole line.
- Keep each thing's name short (two to four words) so it fits its box.
