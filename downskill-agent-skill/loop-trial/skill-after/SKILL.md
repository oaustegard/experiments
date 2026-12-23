---
name: writing-shift-cards
description: Writes shift cards for the Harlow North, Harlow South and Quayside sites. Use when asked for a shift card.
---
Write the card to card.txt: a first line `CARD <site code>`, then one line per person: `<name> | <start>-<end> | <role code>`.

- Site codes: Harlow North = HRN, Harlow South = HRS, Quayside = QYS.
- Role codes: driver = D1, loader = L4, supervisor = S9.
- If a site or role is not listed here, don't invent a code; tell the user which one is missing.
- Times: 24-hour, four digits, no colon.
- If the shift ends the next day, put `+1` straight after the end time, e.g. `2315-0715+1`. Same-day shifts get no suffix.
- List people by start time, earliest first, not in the order the request names them.
