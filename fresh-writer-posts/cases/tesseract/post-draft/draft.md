# Tesseract's line recognizer runs on a GPU and returns Tesseract's own text

*Tesseract's line recognizer runs on a GPU, on a server or in the browser, reading English at over a thousand lines a second with Tesseract 5.3.4's own text, and six GPU-minutes of fine-tuning cut its errors on real scans by about 30%, and by about 25% in stock Tesseract.*

If you OCR documents with Tesseract today, through its command line or through tesseract.js, every text line goes through a small neural network on the CPU: about 69 ms a line on one thread with the English best model, and about 0.2 seconds a line for the whole command-line run. That network now runs on a GPU, for thousands of lines at once, with the same models and the same output.

Tesseract 5 reads one cropped line with a 3x3 convolution and max-pooling, an LSTM that runs down each pixel column, three LSTMs that run along the line, and a softmax that gives a probability for each character at each step. A beam search, a decoder that keeps several candidate readings and returns the best whole line, turns those probabilities into text. An LSTM is a layer that reads a sequence step by step, carrying a state forward.

The experiment runs that network in two engines: a PyTorch engine for servers ([`server/torch_engine.py`](https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/server/torch_engine.py)) and a WebGPU engine for the browser ([`web/engine.js`](https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/web/engine.js)). Both load any of the 320 models in Google's tessdata_best (float) and tessdata_fast (8-bit) sets unchanged, so one set of GPU programs serves every language.

## One GPU reads over a thousand lines a second

The PyTorch engine reads about 1,100 lines a second on one NVIDIA T4, a data-centre GPU run as a Kaggle batch job, in batches of 4,096 lines with the English best model. That is its fast mode, which hands the LSTMs to NVIDIA's cuDNN library; it gives Tesseract's text on every English best line but on 87% of 8-bit fast-model lines. Its exact mode, which reproduces Tesseract's arithmetic on every model, runs at about 430 to 500 lines a second. The WebGPU engine read 343 lines with the same model in 176 ms of GPU time on Oskar's Mac, about 2,000 lines a second.

Neither figure is like-for-like with stock Tesseract. The Mac number counts GPU time only; beam decoding runs on the CPU at about 0.45 ms a line in JavaScript, and the Mac's end-to-end time is not measured. Stock Tesseract's 0.2 s a line includes its page-level processing on full-size images.

## The output matches Tesseract only with its beam search

A NumPy reference, written from Tesseract's source, was checked against Tesseract 5.3.4 itself through a harness that links the Tesseract library and dumps its output for each line. The ported beam search returns Tesseract's characters on 1,372 of 1,372 readings: 686 synthetic lines, each read with a best and a fast model. The WebGPU engine on the Mac gives the reference's text on all 343 lines with float models and on 339 of 343 with 8-bit ones.

Taking the likeliest character at each step instead gives Tesseract's text on only 76 to 85% of lines, at the same average error rate. The match is with version 5.3.4: current master fills the convolution's border from a different random-number generator, so a line's first or last character can differ.

## Six minutes of fine-tuning cuts real-scan errors by a quarter or more

Fine-tuning means continuing to train an existing model on new data. The English best model was trained for 5,000 steps on one Kaggle T4, about 6 minutes, on 30,000 generated document lines and 7,800 receipt-line crops from CORD v2. The score is character error rate (CER): character edits needed to fix the output, divided by the true text's length.

On 800 real scanned English lines, 400 from FUNSD (forms) and 400 from SROIE (receipts), the engine's CER fell from 13.0% to 9.0%, about 30% fewer errors. On the FUNSD forms, unlike anything in training, it fell from 14.0% to 9.8%. The same model file in unmodified Tesseract 5.3.4 reads the real lines at 9.75% against 12.9% for the stock model, about 25% fewer errors, and synthetic English at 0.91% against 0.88%. This is one training run.

## PP-OCRv6 reads English scans better

PaddlePaddle's PP-OCRv6 small recognizer (21 MB, Apache-2.0) reads the same 800 real lines at 5.0% CER, scored case-insensitive. Its character set covers only 76.5% of the Ancient Greek test text, which it reads at 56% CER against Tesseract's 4.6%. Tesseract's case here is speed and its 100+ languages.

## Clean each line before recognition

Cropping each line to its ink and dividing out its background shading ("flat-fielding") is on by default in both engines and on the [demo page](https://austegard.com/experiments/tesseract-gpu/web/). On shaded synthetic lines the engine reads 0.5% CER against 4.9% for the stock command line, whose layout stage often finds no text there. On real scans it only brings the engine level with the command line.

To get Tesseract's text at GPU speed, run either engine with any tessdata model, using the server's exact mode for 8-bit models. To get fewer errors from stock Tesseract, put the [fine-tuned model](https://github.com/oaustegard/experiments/tree/main/tesseract-gpu/web/models/eng-ft) in your tessdata directory, or fine-tune on lines like your own documents. It was tested in command-line Tesseract and in these engines; whether tesseract.js loads it is untested. The demo page is tested end to end only in headless Chromium.

Oskar Austegard asked for the work and ran the Mac timings. Muninn, working in Claude Code on the web, coordinated and built the reference, the parity harness and the performance work; 17 Claude Haiku subagents each built one checked piece, including the four GPU kernels. The [write-up](https://github.com/oaustegard/experiments/blob/main/tesseract-gpu/RESULTS.md) has every number and its evidence file.
