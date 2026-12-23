# Outliner (outline)

A nested list; the first level is the roots. Children are nested by two spaces.

```
---
app: outline
title: Move plan
---
- Office move
  - Packing
    - Labels for each desk
  - Furniture
- Launch week

~ Labels for each desk -> Furniture: needs the list first
```

- Item states: `- [ ]` and `- [x]` for tasks. Statuses go in the head once:
  `statuses: TODO=red, DOING=yellow, DONE=green` (the last is the done one), then `{status=DOING}` on an item.
- A due day: `{due=2028-06-01}`.
- Folded shut: `{.shut}` on an item.
- A connection `~ A -> B: label` joins two items by their words, drawn across the tree.
- A footnote: `^[the note]` after the item's words.
- An item's join to its parent: `{.from}`, `{.to}` or `{.both}`, with `{label="words"}`.
- A nested document in an item: a fence named by its app with `{depth=2}`, for example ` ```cal {depth=2} `.
