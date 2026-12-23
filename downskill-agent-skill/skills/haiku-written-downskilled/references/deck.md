# Deck (Presentation Builder)

A slide is the text between two `---` lines. The first slide is the title slide.

Head keys (all optional): `theme:` (for example `midnight`, `ocean`), `transition:` (`cut`, `slide`, `zoom`),
`color:`, `qr: no` (without it the app adds a closing QR slide), and for print `format:` (`zine`, `booklet`, `brochure`, `comic`,
`poster`, `badges`) with `sides:` and `pages:`.

## Slide forms

Title slide (first slide, so no break above it; the document's head is above all of it):
```
## Harbour festival {.title}

A weekend on the quay
```

Bullets:
```
## Opening hours

- Friday 16:00 to 22:00
- Saturday 10:00 to 22:00
```

Icon headline: `## :heart: Thank you`. Icon names the app's own examples use: `:moon:`, `:heart:`, `:book:`,
`:trending-up:`, `:calendar:`, `:cat:`, `:coffee:`, `:map-pin:`. Other names are unverified; use a plain headline if unsure.

Two columns: `{.two}` on the headline, and between the columns a line holding only `|` with a **blank line above and
below it**. Without the blank lines the `|` joins the text next to it and everything lands in the left column.
```
## Two sites {.two}

**North**

- Open all year

|

**South**

- Summer only
```

Speaker notes: `> ` lines on the same slide, after everything else on it. They are read aloud by the speaker and are not on the slide.
```
> Pause here for questions.
> Hand out the sheet after this slide.
```

## A chart on a slide

The chart is a `sheet` fence inside the slide. Its head has `chart:` (`bar`, `line`, `pie` or `sankey`). Its table has a
header row (first column names the rows, the other headers name the series), a separator, and one row per label.
Values are bare numbers. For amounts that flow from one thing to another use `chart: sankey`, with the columns
`From | To | Amount` and one row per flow. This is one whole document (its head first, then its slides):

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
Week 3 | 395
```

> Mention the dip in week 3 and why.
> Thank the volunteers.
````

Rules for a chart slide (checked by the grader):
- the fence's head `chart:` is the kind asked for;
- every row of the table is present, with its label and its plain number on the same line;
- each remark the user wants said aloud is a `> ` line on this slide, with the user's wording;
- the slide has no bullets (they are not drawn beside a fence).

## A document on a slide

A fence named for another app draws that document on the slide:
````
```diagram
---
kind: timeline
---
- 2028-01-10: Launch
- 2028-02-14: Review
```
````

## Limits

- Headline: about nine words at most, or it is shrunk or cut.
- Bullets: about seven at most, or they run off the foot of the slide.
- A `{.title}` cover takes one or two lines, not a list.
- A slide break inside a fence does not split slides: `---` is read only outside fences.
