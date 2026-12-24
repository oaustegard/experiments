# page-slices

Cuts a very long or very wide page into slices before OCR. OCR models shrink a page until its longest side fits, which makes the print on such a page too small to read. A page is cut when its long side is more than 4 times its short side. A tall page with several columns comes out in the wrong order when it is cut. `web/slices.js` is one
module without dependencies, used by [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html) and by the
[Pleias-OCR](../pleias-ocr/), [Indra](../indra-browser/), [Indra Tiny](../indra-tiny/), [OCRia](../ocria-pack/), [PP-OCRv6](../ppocr-pack/),
[PaddleOCR-VL](../paddleocr-vl-pack/) and [Nemotron 3.5 Parse](../nemotron-parse-pack/) pages.

- [`RESULTS.md`](RESULTS.md): when cutting helps, when it hurts
- `web/slices.js`: planning the cuts, cutting, joining the text; usage is at the top of the file
- `run/`: `render.mjs` draws the test pages, `measure.mjs` scores an engine on them, `test.mjs` checks the module

More in the repo [index](../README.md#page-slices--long-pages-cut-before-ocr).
