# page-slices

Cuts a very long page into slices before OCR, so that the print does not shrink away. `web/slices.js` is one
module without dependencies, used by [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html) and by the
[Pleias-OCR](../pleias-ocr/), [Indra](../indra-browser/) and [Indra Tiny](../indra-tiny/) pages.

- [`RESULTS.md`](RESULTS.md): when cutting helps, when it hurts
- `web/slices.js`: planning the cuts, cutting, joining the text; usage is at the top of the file
- `run/`: `render.mjs` draws the test pages, `measure.mjs` scores an engine on them, `test.mjs` checks the module

More in the repo [index](../README.md#page-slices--long-pages-cut-before-ocr).
