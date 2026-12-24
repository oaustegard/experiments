# Long pages, cut before OCR

## Answer

An OCR model shrinks a page until its longest side fits. A phone screenshot of a whole article then reaches it as a thin strip. **Cutting such a page into slices, reading each and joining the text keeps it readable at any length we tried.** On pages 12 to 18 times longer than wide, Pleias-OCR got 20% to 100% of the words wrong or out of place on the whole page, and 0.4% to 3% in slices.

**It does not help every tall page.** Up to about 6 times longer than wide, plain text read as well whole. A page with two columns got much worse in slices, because each slice was put in order on its own. So a page is cut only when it is more than 4 times longer than wide.

The cuts need no model. Each follows the emptiest path from one edge to the other, so it runs between lines and bends with a tilted receipt.

This was measured with Pleias-OCR and, on four pages, Indra Tiny. The same rule is on for Indra, OCRia and Tesseract in Anything to Text without a measurement of their own.

## Findings

1. **Reading whole breaks down between 6 and 12 times longer than wide.** Pleias-OCR, one column of prose, word error rate. (`results/sweep_pleias.jsonl`)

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

   Up to 12 times, nearly all the words were found and the error is mostly in their order. (`found`, the second number in each result)
2. **Between 4 and 6 times it is a trade.** Tilted receipts went from 12.8% and 25.4% to 0% and 3.7%, a page of six columns side by side from 33.1% to 0.4%, and a long table from 1.0% to 0%. Plain phone screenshots lost a little: 0.7% to 3.1%, and 0.9% to 8.5% on the worst. (`results/shapes_pleias.jsonl`, `results/sweep_pleias.jsonl`)
3. **Two columns of text come out in the wrong order.** At 3.2 times longer than wide, slices took the error from 0.3% to 61.2% with every word still found. The rule leaves that page whole. A longer one would be cut, and come out wrong.
4. **A single very wide line needs slices.** A line 92 times wider than high gave nothing whole and every word in slices.
5. **Indra Tiny gains as well.** At 8.4 times with small print, 6.7% became 0.7%. On three shorter pages it read about the same either way. (`results/sweep_indra_tiny.jsonl`, `results/shapes_indra_tiny.jsonl`)

## Method

**Cutting.** `web/slices.js` marks the pixels where the gray level jumps, leaves out edges that run on along the page for longer than a letter (the rules of a table), and finds the path across with the least ink by dynamic programming. It first asks for a wide empty margin, so that a cut falls between paragraphs, and narrows it until a path exists. A slice is at most 1.42 times longer than the page is wide, or 1,280 pixels. What lies beyond a path is painted in the colour the page has there, so no line is in two slices. A paragraph or table that a cut divides is joined again.

**Pages.** `run/render.mjs` draws pages with known text in Chromium: prose from this repository's own write-ups in three print sizes, a dark chat, receipts straight and tilted, a table, columns. They are clean renderings, not photos. Word error rate counts wrong, missing and extra words in order, over the words on the page.

    node run/render.mjs OUT [--sweep]
    node run/measure.mjs OUT pleias --weights DIR
    node run/test.mjs OUT

Pleias-OCR ran on onnxruntime with its 8-bit weights, Indra Tiny on its JavaScript CPU executor. `measure.mjs` cuts from 1.6 times longer than wide, to show both sides of the rule.

**Not tested:** photos and scans, Nemotron 3.5 Parse (cut from 2.5 times in Anything to Text, because it takes the whole page as one 1,664 by 2,048 image), Indra, OCRia and Tesseract.

## Log

### 2026-12-24

- Built, measured, and added to Anything to Text and three OCR pages.
