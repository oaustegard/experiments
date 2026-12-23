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
things by their words, exactly as the item line writes them (before ` | `), but without any escaping backslashes.

A separator that belongs to the words gets two backslashes before it in an item line: `\\,` in a Venn or seating
list, `\\&` in a Venn set's name, `\\:` in the part before the colon. Example: `- Table 1: Ann Lee\\, MD, Bob` seats two.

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
- A comma inside a thing is written `\\,`, and an `&` inside a set's name `\\&`, on the set's own line and on every
  overlap line. Keep the user's words; do not reword to avoid the mark:
  ```
  - R\\&D: 4\\,800 samples, lab in Lyon\\, France
  - Sales: price list
  - R\\&D & Sales: trade fairs
  ```

### Lanes (swimlanes, a process passed between people)

```
- Customer: Places the order
- Sales: Checks stock
- Warehouse: Packs it
~ Checks stock -> Packs it: if in stock
```

Name a step in a connection by its words (`Packs it`), or `Who: words` if two steps share the words. A step whose
words end in `?` is drawn as a decision.

The app also draws arrows by itself:
- A step with steps indented under it leads to each of those.
- Any other step leads to the next unindented step below, unless a `~` arrow takes it to a step on a later line.
  A `~` arrow back to an earlier step does not stop this.

So write every arrow the user describes as a `~` line, and place the steps so that none is added:
1. List the steps in the order they happen, unindented.
2. Find each step where the process ends, or whose only arrow goes back. If it is the last line, it is right.
3. If other steps follow it, indent it under the decision that leads to it, and indent all the later steps too, each
   under a step that leads to it. No unindented step may come after it.

```
- Member: Asks for a book
- Desk: On the shelf?
  - Desk: Adds to the waiting list
  - Desk: Hands it over
    - Member: Reads it
~ Asks for a book -> On the shelf?
~ On the shelf? -> Adds to the waiting list: no
~ On the shelf? -> Hands it over: yes
~ Hands it over -> Reads it
```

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
