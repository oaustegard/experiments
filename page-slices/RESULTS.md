# Long pages, cut before OCR

## Answer

An OCR model shrinks a page until its longest side fits. A phone screenshot of a whole article then reaches it as a thin strip. **Cutting such a page into slices, reading each and joining the text keeps it readable.** On pages 12 to 18 times longer than wide, Pleias-OCR got 20% to 100% of the words wrong or out of place on the whole page, and 0.4% to 3% in slices.

**It does not help every long page.** Up to about 6 times longer than wide, Pleias-OCR read plain text as well whole, and sometimes better. A tall page with two columns got much worse, because the cuts run across both columns. A page is cut when its long side is more than 4 times its short side. That limit is a judgment: tilted and wide pages gain from there, and some plain text loses a little.

The rule covers wide and tall images. The cuts need no model. Each follows the emptiest path from one edge to the other, so it runs between lines or columns and bends with a tilted receipt.

This was measured with Pleias-OCR, OCRia and, on four pages, Indra Tiny. [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html), a page that runs several OCR models in the browser, uses this rule for all its models but PP-OCRv6, and cuts from 2.5 times for Nemotron 3.5 Parse.

## Findings

1. **Reading whole breaks down somewhere between 6 and 12 times longer than wide, sooner for small print.** Pleias-OCR, one column of prose, word error rate. Print is the font size in image pixels: 15 (small), 24 (medium) or 51 (large). (`results/sweep_pleias.jsonl`)

   | length / width | print | whole | in slices |
   |---|---|---|---|
   | 5.3 | small | 0.3% | 0.3% |
   | 5.5 | medium | 0.5% | 0.5% |
   | 8.0 | large | 1.1% | 0.9% |
   | 8.3 | medium | 12.3% | 0.2% |
   | 8.4 | small | 39.2% | 0.4% |
   | 11.7 | large | 19.5% | 1.7% |
   | 12.1 | medium | 68.3% | 1.1% |
   | 12.6 | small | 76.7% | 0.4% |
   | 17.2 | large | 79.8% | 2.9% |
   | 17.3 | medium | 60.1% | 0.4% |
   | 17.9 | small | 100% (nothing read) | 0.4% |

   Up to 12.6 times, nearly all the words were found and the error is mostly in their order. A separate large-print page at 8.7 times was read well whole: 0.7%, against 2.9% in slices. (`results/shapes_pleias.jsonl`)
2. **Between 4 and 6 times, some pages gain and some lose.** Whole against slices: one tilted receipt 12.8% against 0%, another 25.4% against 3.7%, a wide page of six columns 33.1% against 0.4%, a long table 1.0% against 0%. Two phone screenshots of plain text got worse: 0.7% against 3.1%, and 0.9% against 8.5%. (`results/shapes_pleias.jsonl`, `results/sweep_pleias.jsonl`)
3. **A tall page with two columns comes out in the wrong order.** Its cuts run across both columns, so the text jumps to the second column at the end of each slice. On a test page 3.2 times longer than wide, cut for the measurement only, the error was 0.3% whole and 61.2% in slices, with nearly every word found. The rule leaves that page whole, but one more than 4 times longer than wide is cut and comes out wrong; cropping it to one column at a time avoids that. The wide page in finding 2 gained because its cuts fall between columns.
4. **A single very wide line needs slices.** From a line 92 times wider than high, Pleias-OCR read nothing whole and every word in slices. (`results/shapes_pleias.jsonl`)
5. **Indra Tiny gains as well.** At 8.4 times with small print, 6.7% became 0.7%. On three shorter pages it read about the same either way. (`results/sweep_indra_tiny.jsonl`, `results/shapes_indra_tiny.jsonl`)
6. **OCRia gains on nearly every page that is cut, and loses on none.** Of the 11 pages over 4 times longer than wide, 10 had fewer errors in slices and one was equal. None of them was a tall page with two columns. At 16.9 times, 96.1% became 0.8%; at 8.7 times, 3.0% became 0.6%. (`results/shapes_ocria.jsonl`)

## Method

**Cutting.** `web/slices.js` marks the pixels where the gray level jumps, leaves out edges that run on along the page for longer than a letter (the rules of a table), and finds the path across with the least ink by dynamic programming. It first asks for a wide empty margin, so that a cut falls between paragraphs, and narrows it until a path exists. A slice is at most 1.42 times as long as the page's short side (about the shape of an A4 page), or 1,280 pixels if that is more, a size most of the models take without shrinking. What lies beyond a path is painted over in the background colour, so no line is in two slices. A paragraph or table that a cut divides is joined again.

**Pages.** `run/render.mjs` draws pages with known text in Chromium: prose from this repository's own write-ups in three print sizes, a dark chat, receipts straight and tilted, a table, columns. They are clean renderings, not photos. Word error rate counts wrong, missing and extra words in order, over the words on the page.

    node run/render.mjs OUT [--sweep]
    node run/measure.mjs OUT pleias --weights DIR
    node run/measure.mjs OUT indra-tiny
    node run/test.mjs OUT

`OUT` is a folder for the images; `--sweep` draws the pages of finding 1. The scripts need Node and Playwright's Chromium. `--weights` takes a folder with the Pleias-OCR model files; [`pleias-ocr/`](../pleias-ocr/) says where they come from.
Pleias-OCR ran on onnxruntime with its 8-bit weights, Indra Tiny on its JavaScript CPU executor, OCRia in its own web page in Chromium, on the CPU. `measure.mjs` cuts from 1.6 times longer than wide, to show both sides of the rule.

**Not tested:** photos and scans, Nemotron 3.5 Parse (cut from 2.5 times in Anything to Text, because it takes the whole page as one 1,664 by 2,048 image), Indra, Tesseract, PaddleOCR-VL and PP-OCRv6.

## Log

### 2026-12-24

- Built, measured, and added to Anything to Text and seven OCR pages. The [Tesseract page](../tesseract-gpu/) reads images at full size, so it does not need it.
