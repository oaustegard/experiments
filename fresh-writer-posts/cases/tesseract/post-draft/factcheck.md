# Fact-check: tesseract draft

## Errors

1. Line 5: "every text line goes through a small neural network on the CPU, at about 0.2 seconds a line."
   True: 0.19 s a line is stock Tesseract's whole command-line run per line per CPU, including its page-level processing on full-size images. The recognizer network alone takes 68.5 ms a line with eng best (14.1 ms with eng fast) on one thread. The draft's line 15 says this correctly, but line 5 credits the whole 0.2 s to the network. Write-up: Answer; Method → Benchmark; Log (Tesseract's own recognizer timing).

2. Line 13: "a data-centre GPU rented through a Kaggle batch job"
   True: the write-up says the T4 ran as a Kaggle batch job. It says nothing about renting or paying. Write-up: Findings 5; Method → Engines.

3. Line 37: "The demo page has run in headless Chromium and on Oskar's Mac"
   True: the write-up records the demo page running end to end only in headless Chromium (`web/test/page_e2e.mjs`). The Mac runs are GPU Bridge jobs (tess-gpu-1 and tess-gpu-2) that time and check the engine, not the demo page. This error comes from my own answer in the brief, which overstated it. Write-up: Method → Demo page; Findings 3–4.

## Omissions that mislead

1. Lines 3 and 5: "reading Tesseract 5.3.4's exact text at over a thousand lines a second" / "with the same models and the same output"
   The 1,100 lines/s figure is cuDNN mode. cuDNN mode gives exact mode's text on 100% of eng best lines but only 87% of eng fast lines. Exact mode, which reproduces Tesseract, runs at 431 lines/s (best) and 497 (fast) on the T4. On the Mac, 8-bit models match on 339 of 343 lines. So "exact text at over a thousand lines a second" holds for the float (best) models only. Write-up: Findings 3 and 5.

## Count

3 errors, 1 misleading omission.
