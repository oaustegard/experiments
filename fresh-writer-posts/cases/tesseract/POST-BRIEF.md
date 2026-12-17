# Post brief: tesseract

## Thesis

Tesseract's own LSTM line recognizer runs on a GPU, in the browser or on a server, reading the same characters Tesseract does at over a thousand lines a second, and six GPU-minutes of fine-tuning cut its errors on real scanned documents by roughly a quarter to a third, in stock Tesseract too.

## Reader

Developers who OCR documents with Tesseract today, on a CPU through its command line or in the browser through tesseract.js, and want more lines per second or fewer errors. Also anyone porting a small existing model to WebGPU or PyTorch who needs the port to give exactly the original's output.

## Findings

1. **One GPU reads Tesseract lines far faster than a CPU does.** About 1,100 lines a second on one NVIDIA T4 with the PyTorch engine (eng best, batches of 4,096 lines), and about 2,000 lines a second of GPU time on Oskar's Mac with the WebGPU engine (343 lines in 176 ms), where stock Tesseract takes about 0.2 s a line per CPU. How sure: measured, one benchmark job on each machine. Evidence: RESULTS.md § Findings, items 4 and 5; `results/summary.json` (`mac`, `t4`); `results/kaggle_t4_server_bench_2.json`.
2. **The engines read what Tesseract 5.3.4 reads.** The ported beam search returns Tesseract's own characters on 1,372 of 1,372 readings (686 lines, each read with a tessdata_best and a tessdata_fast model), and the WebGPU engine on the Mac's GPU gives the same text as that Tesseract-checked reference on all 343 lines with float models (339 of 343 with 8-bit ones). Matching needs Tesseract's beam search: taking the likeliest character at each step gives Tesseract's text on only 76 to 85% of lines. How sure: measured on 686 lines against Tesseract 5.3.4's own output; the Mac on 343 lines, one run. Evidence: RESULTS.md § Findings, items 1 to 3; `results/summary.json` (`parity`, `beam`, `mac`); `results/parity_tess.json`.
3. **Six minutes of fine-tuning cuts real-scan errors by about 30%, and the model file works in stock Tesseract.** Training Tesseract's eng best model for 5,000 steps on one Kaggle T4 (about 6 minutes), on 30,000 generated document lines plus 7,800 receipt-line crops from CORD v2, takes 800 real scanned lines from 13.0% to 9.0% CER on the engine; FUNSD forms, unlike anything it trained on, go from 14.0% to 9.8%. In unmodified Tesseract 5.3.4 the same file reads the real lines at 9.75% against 12.9% for the stock model (about 25% fewer errors), and synthetic English at 0.91% against 0.88%. How sure: measured on 800 real lines, one training run. Evidence: RESULTS.md § Findings, item 13; `results/ft_eval.json`.
4. **Cropping each line to its ink and flat-fielding it lets the same model beat the Tesseract command line on shaded lines, but barely moves real scans.** On shaded synthetic English lines the engine reads 0.5% CER against 4.9% for the stock command line; on clean ones 0.28% against 0.31%. Without the crop the engine reads clean lines at 1.06%, because a loosely cropped line scaled to the 48-pixel input height makes the text small. Most of the command line's shaded error is 13 lines where its black-and-white layout stage found no text and returned nothing. On the 800 real lines the clean-up takes the engine from 14.2% to 13.0%, level with the command line's 12.9%. The clean-up is on by default in both engines' pipelines and on the demo page. How sure: measured on the English synthetic lines and the 800 real lines, eng best. Evidence: RESULTS.md § Findings, item 9; `results/crop_check.json`; `results/flatfield_check.json`.
5. **PP-OCRv6 reads English real scans better; Tesseract reads languages PP-OCRv6 cannot.** PaddlePaddle's PP-OCRv6 small recognizer (21 MB, Apache-2.0) reads the same 800 real line crops at 5.0% CER against 12.9% for the Tesseract command line (and 9.0% for the fine-tuned engine). Its character set covers 76.5% of the Ancient Greek test text, which it reads at 56% CER against Tesseract's 4.6%. It is a reference point and is not part of either engine. How sure: measured on the same 800 crops, one run on CPU. Evidence: RESULTS.md § Findings, item 10; `results/pp_rec_compare.json`.

## Design

Tesseract 5 reads one text line with a small network: a 3x3 convolution and max-pooling, an LSTM that runs down each pixel column, three LSTMs that run along the line (forward, reversed, forward), and a softmax over the model's character codes at each step, decoded by a beam search. The experiment runs that same network for many lines at once on a GPU, in two engines: a PyTorch engine for servers (`server/torch_engine.py`) and a WebGPU engine for the browser (`web/engine.js`, hand-written WGSL kernels, all of a batch in one GPU submit). Both load any of the 320 LSTM models in Google's tessdata_best and tessdata_fast sets unchanged; all 320 share one network layout in 12 sizes, so one set of kernels serves every language.

Correctness: a NumPy reference forward pass, written from Tesseract's source, is checked against Tesseract 5.3.4 itself by a harness that links the Tesseract library and dumps its softmax and beam-search output for each line. The reference matches Tesseract's softmax to within 3.3e-5 for float models and 1.3e-6 for 8-bit ones. Both engines are checked against the reference.

Data: 4,800 synthetic lines, 600 sentences (300 English and 150 French from Wikipedia, 150 Ancient Greek from Homer via the Perseus Digital Library), each rendered eight ways: clean, blurred, noisy, JPEG-compressed, low resolution, rotated, shaded, inverted. Parity checks use every seventh line (686). Real data: 800 scanned English lines from FUNSD (forms) and SROIE (receipts).

Compared against: stock Tesseract 5.3.4 run from its command line on the same lines (1.79% CER on the synthetic set with eng best, 1.92% with eng fast), and PaddlePaddle's PP-OCRv6 tiny and small recognizers on the same crops. Speed is measured on Oskar's Mac through the GPU Bridge (WebGPU) and on a Kaggle T4 (PyTorch), against stock Tesseract's time per line on a CPU and Tesseract's recognizer alone on one CPU thread (68.5 ms a line with eng best, 14.1 ms with eng fast). The fine-tuned model is trained in PyTorch with CTC and scored both on the engine and in the unmodified Tesseract command line. Errors are CER throughout.

## Limits

- The Mac's 2,000 lines a second counts GPU time only. Beam decoding runs on the CPU at about 0.45 ms a line in JavaScript (measured in Node), and the Mac's end-to-end time with that decoder is not measured.
- Stock Tesseract's 0.2 s a line includes its page-level processing on full-size images, and its recognizer-alone time (68.5 ms a line) comes from a busy container; neither is a like-for-like comparison with the GPU figures.
- The match is with Tesseract 5.3.4. Tesseract's current master fills the convolution border differently, so a line's first or last character can differ from 5.3.4.
- With 8-bit (tessdata_fast) models the match is not complete: Apple's GPU differs on 4 of 343 lines, and the server's fast cuDNN mode gives exact mode's text on 87% of lines (100% with eng best). Exact mode runs at about 430 lines a second on the T4.
- The server engine is held back by per-line preparation on the CPU (resizing, Tesseract's black and white levels), so eng best and eng fast run at about the same rate even though fast does a third of the arithmetic.
- The real-scan evidence is 800 English lines from two datasets, and each fine-tuning setup is one training run. PP-OCRv6's 5.0% is scored case-insensitive.
- Even fine-tuned, Tesseract reads real English scans worse than PP-OCRv6 small. On whole pages, the sibling experiment indra-browser measured stock Tesseract passing 17.6% of Omni Parse Bench text tests against 40.3% for Indra; the demo page's full pipeline has no page-level score. This port's case is speed and Tesseract's 100+ languages, not top accuracy.
- What would overturn it: a page-level benchmark where the demo pipeline reads worse than the Tesseract command line, or real scans from other sources where the fine-tuning gain does not hold.

## Surprises

- Greedy decoding is not Tesseract's decoding: taking the likeliest character code at each step gives Tesseract's text on only 76 to 85% of lines, at the same average error rate.
- Tesseract's output depends on a random-number generator: 5.3.4 fills the convolution's out-of-image border with values from `std::minstd_rand` seeded per model, while current master uses a 64-bit LCG, so border columns, and sometimes a line's first or last character, depend on the Tesseract version.
- The 8-bit models need float32 arithmetic op for op, down to a rounding helper that adds 0.5 in float32; computed in float64, 20 to 24% of 8-bit lines diverge from Tesseract.
- Most of the stock command line's error on shaded lines comes from its black-and-white layout stage finding no text, not from the recognizer, which reads greyscale.
- The last LSTM is 73% of eng best's multiply-adds per step, and the three along-the-line LSTMs must run step by step: they take about 105 ms of the Mac's 176.

## Ruled out

- Re-reading each line under eight image views (gamma, contrast, Otsu thresholding, thickened and thinned strokes) and voting per character: 11.9% CER against 12.4% for one cleaned read on the 800 real lines, at 8x the compute. Picking the most confident view is worse than one read. The best view per line, chosen with the true text, would reach 8.8%, so the views differ usefully, but nothing available at run time picks the right one.
- Packing tessdata_best weights below 8 bits: 4-bit breaks (French 12.2% and Greek 19.9% CER, against 2.05% and 4.90% at full precision), and 6-bit takes Greek to 5.45%. Per-row 8-bit weights hold (eng 1.26% to 1.28%) at 1.5 MB against 15.4 MB for the .traineddata file. Measured on 600 lines with the recognizer alone.
- Tesseract's word lists on top of the fine-tuned model: they do not help. On the stock model they help every set a little (real scans 13.0% to 12.3%, Greek 3.9% to 3.6%) at about 1.6x the decoding time, and the demo page turns them on by default.

## Use it

To read many lines with any tessdata_best or tessdata_fast model and get Tesseract's text, run the PyTorch engine on a server GPU or the WebGPU engine in the browser, and crop each line to its ink and flat-field it before recognition. On stock Tesseract, put the fine-tuned eng model (`web/models/eng-ft/`) in your tessdata directory, or fine-tune Tesseract's model on lines like your own documents: in-domain real lines buy the most.

## Terms

OCR: optical character recognition, turning images of text into text.
Tesseract: the widely used open-source OCR engine; version 5 reads each text line with a small neural network.
line recognizer: the OCR stage that reads one cropped text line; a separate layout stage finds the lines on a page.
LSTM: long short-term memory, a neural-network layer that reads a sequence one step at a time and carries a state forward.
tessdata_best / tessdata_fast: Google's two published sets of Tesseract models; best has float weights, fast is smaller, with 8-bit weights and 8-bit activations.
eng best / eng fast: the English model from each set.
float32 / float64: 32-bit and 64-bit floating-point arithmetic.
CER: character error rate, the character edits needed to turn the output into the true text, divided by the true text's length.
softmax: the network's output at each step, a probability for each character code.
beam search: a decoder that keeps several candidate readings at each step and returns the best whole line.
greedy decoding: taking the single likeliest character code at each step.
WebGPU: the browser API for running computations on the GPU.
WGSL: WebGPU's shader language, in which the browser engine's GPU programs are written.
kernel: a small program that runs on the GPU across many threads at once.
exact mode: the server engine's mode that reproduces Tesseract's arithmetic.
cuDNN mode: the server engine's faster mode, which hands the LSTMs to PyTorch's built-in LSTM (NVIDIA's cuDNN library) instead of reproducing Tesseract's arithmetic.
T4: an NVIDIA data-centre GPU, used here through a Kaggle batch job.
Kaggle: a data-science site that runs notebooks and batch jobs on GPUs.
GPU Bridge: this repo's job runner, a browser tab on Oskar's Mac that runs GPU jobs and reports the results.
flat-fielding: estimating a line's background brightness (a grey morphological closing over 1.5x the line height) and dividing it out, so shading disappears.
cropping to the ink: trimming a line image to its dark pixels plus a 4-pixel margin before scaling it to the network's input height.
fine-tuning: continuing to train an existing model on new data.
CTC: connectionist temporal classification, the usual training loss for line recognizers whose labels give the text but not where each character sits.
PP-OCRv6: the OCR models from the PaddlePaddle project; its small recognizer is 21 MB and Apache-2.0 licensed.
FUNSD: a public dataset of scanned forms.
SROIE: a public dataset of scanned receipts; its licence could not be confirmed, so no model trained on it is published.
CORD v2: a public dataset of receipt photos, CC BY 4.0.
std::minstd_rand / LCG: simple pseudo-random number generators; an LCG is a linear congruential generator.
Otsu thresholding: a standard way to pick one grey level that splits an image into black and white.
Omni Parse Bench: Datalab's 2,937-page document benchmark.
Indra: the document model that the sibling experiment indra-browser runs in the browser.
tesseract.js-core: Tesseract compiled to WebAssembly for JavaScript; the demo page uses its layout analysis.
Muninn: Oskar Austegard's Claude-based agent.
CCotw: Claude Code on the web, where Muninn runs its heavy work.

## Links

- https://austegard.com/experiments/tesseract-gpu/web/ : the live demo page. Tesseract 5.1's layout analysis (tesseract.js-core) finds the lines and their reading order, each line is flat-fielded and cropped, and every line goes through the WebGPU engine in one batch.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/RESULTS.md : the full write-up, with every number and its evidence file.
- https://github.com/oaustegard/experiments/tree/main/tesseract-gpu : the experiment's code.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/web/engine.js : the WebGPU engine.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/server/torch_engine.py : the PyTorch server engine.
- https://github.com/oaustegard/experiments/tree/main/tesseract-gpu/web/models/eng-ft : the fine-tuned eng model, float and 8-bit, usable in stock Tesseract.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/tessgpu/beam.py : the beam-search port in Python (https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/web/beam.js in JavaScript).
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/tessgpu/lineprep.py : the line clean-up (crop to ink, flat-field).
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/results/summary.json : the headline numbers.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/results/ft_eval.json : the fine-tuning scores.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/results/pp_rec_compare.json : the PP-OCRv6 comparison.
- https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/NOTICE.md : licences for the Tesseract code, the tessdata models and tesseract.js-core.
- Figures: the write-up has none; the demo page is the visual.

## Credits

- Oskar Austegard asked for the work: a GPU Tesseract for servers and the browser, split into small parallel tasks for Claude Haiku; Tesseract's own layout on the page; improvements over CPU Tesseract; whether PP-OCRv6 belongs in it; fine-tuning and Tesseract's word lists. The Mac timings ran on his Mac.
- Muninn, running in Claude Code on the web (CCotw), coordinated and kept the reference, the parity harness, the engine integration and the performance work. 17 Claude Haiku subagents each built one checked piece (benchmark data, the model inventory, the four WGSL kernels, the PyTorch engine, the beam-search port and its speed-up, the JavaScript model reader, the demo page, host-side vectorisation and more), about 2.9M tokens in all; every kernel passed its parity check on delivery.
- Others: Tesseract and Google's tessdata models; tesseract.js-core for the page's layout; PP-OCRv6 as the reference point; FUNSD, SROIE and CORD v2 for data; Wikipedia and the Perseus Digital Library for the synthetic text; anything-to-text, whose reading order the page's fallback ordering ports; Kaggle for the T4s.

## Answers

Q: Which model and which Mac produced the 343 lines in 176 ms?
A: eng best (eng fast takes 153 ms for the same 343 lines). The Mac's chip and GPU are unknown: the write-up says only "Oskar's Mac".

Q: Can a tesseract.js user load the fine-tuned eng model directly, or only command-line Tesseract?
A: Unknown. The write-up tests it only in unmodified Tesseract 5.3.4 from the command line, with the file in a tessdata directory, and in this experiment's engines.

Q: Which browsers can run the demo page?
A: Unknown. The write-up runs it in headless Chromium (two sample pages end to end) and on Oskar's Mac through the GPU Bridge browser tab; it names no browser list.

Q: How many of the 800 real lines are FUNSD and how many SROIE?
A: 400 FUNSD and 400 SROIE.

Q: How are the 30,000 generated training lines made, and how do they differ from the 4,800 synthetic test lines?
A: Unknown beyond "generated document lines" made by `run/ft/make_train.py`; fonts and source text are not in the write-up. The test lines are 600 sentences (Wikipedia English and French, Homer's Greek) each rendered under eight conditions.

Q: What is the Mac's end-to-end lines per second including CPU beam decoding?
A: Unknown; it is not measured. Beam decoding costs about 0.45 ms a line in JavaScript, measured in Node.

Q: Is "about a quarter in stock Tesseract" the preferred headline figure?
A: Give both: about 30% fewer errors on the engine (13.0% to 9.0%), about 25% in stock Tesseract (12.9% to 9.75%). The write-up's own headline is "about 30%, in stock Tesseract too", which overstates the stock figure, so do not use 30% for stock Tesseract.
