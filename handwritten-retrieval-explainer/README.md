# handwritten-retrieval-explainer — a narrated video of the hand-written retrieval post

A 2¼-minute explainer for the blog post [Two Claude models hand-wrote retrievers that match or beat a neural
one](https://muninn.austegard.com/blog/opus-fable-handwritten-retrieval.html). It is made with
[Kinescript](https://github.com/drknowhow/kinescript) (main at `27905ad`, version 2.5.1) and narrated by Kokoro in
Muninn's voice. It tells the post's story in the post's order:

1. the gist: GPT-6.2 "Astra" wrote retrieval code with no neural network and beat CDE, a neural retriever, on
   ArguAna, SciFact and NFCorpus; Oskar's "if Astra can do this you can do this"
2. two Claude models, Opus 5.5 and Fable 5.2, took the same task, Fable under stricter rules against tuning on test
3. ArguAna: a debate site where each argument has one reply; arguments open with a heading
4. the matching step, animated as a 6×6 grid of arguments against replies that Sinkhorn scaling sharpens to one
   match per row
5. the ArguAna result: the two observations add 20 points to Fable's system, and both systems beat CDE by 18 to 19
6. SciFact and NFCorpus: "heart attack" against "myocardial infarction", term vectors from PubMed, both systems
   within about a point of CDE
7. the caution: about half of SciFact's test claims repeat a training claim, so reusing training answers scores
   85.7, mostly by remembering, and neither headline uses it
8. Astra still leads by 2 to 5 points, and its numbers came from repeated feedback on the test sets
9. the close: plain Python, runs on a CPU, readable rule by rule, and the post's address

Every number comes from the post. The bar and dot values are the ones in its hero image
(`hero-scores.png`). The 54-point base of Fable's ArguAna bar is the 53.91 that Fable's six fused text views score
before the heading and matching rules, from [`handwritten-retrieval-fable/RESULTS.md`](../handwritten-retrieval-fable/RESULTS.md).
Some things are illustrations, not data. The Sinkhorn grid is a synthetic 6×6 score table (seed 7 in
`build_scene.py`) built so that one generic reply tops five rows before scaling. The term cloud's neighbour words
are made up for the picture, and so is the row of ten SciFact claims, five of them twinned.

## Files

- `explainer.mp4`: 1920×1080, 30 fps, 2:17.8, H.264 and AAC; frame 0 is the title card (the poster)
- `build_scene.py`: writes `scene.json` from one timeline: eleven narration lines with `[[mark]]` word cues,
  layers cued to those words, karaoke captions per line
- `scene.json`: the Kinescript scene
- `brand/`: a copy of the Muninn brand (`brand/kinescript/` in `oaustegard/muninn.austegard.com`), which gives the
  paper background and the Fraunces, Source Serif 4 and DM Mono faces. The series colours are the hero image's:
  Opus `#cf6853`, Fable `#3d5bb8`, Astra `#4c9a5c`, with CDE in the muted ink
- `voice/*.words.json`: Kokoro's word timings for each line. The `.wav` files are gitignored

## Rebuild

```
kine voice scene.json      # Kokoro, speaker bm_fable,bm_fable,bm_lewis → voice/
python3 build_scene.py     # again: the Sinkhorn grid's colour keyframes are read from voice/vo6.words.json
kine check scene.json      # 0 errors, 0 warnings
kine render scene.json -o explainer.mp4 -q high -j 4 --no-receipt
```

`kine voice` needs the `kinescript-kokoro` plugin, which ships in the Kinescript repo (`plugins/`), not on PyPI.
Kokoro 0.9.4 needs Python ≤ 3.12, so it ran from a 3.12 venv through `KINE_VOICE_CMD`, with the weights fetched
beforehand. In the claude-workspace setup `kine` runs inside `scripts/jail.sh`, which has no network. The render
took 83 s on 4 CPUs (4,135 frames, about 50 fps).

## Notes

- **Pace.** Rate 0.95 measured 161.7 words per minute on line 1, so the narration runs at 1.02. Over all eleven
  lines that is 175.3 wpm (366 words in 125 s of speech). Short lines came out fast and lines broken by full stops
  slow, so five lines have their own rate: 0.88 to 1.08 (`LINE_RATE`).
- **Pronunciation.** Kokoro's British G2P says ArguAna as "AR-goo AH-na" and Muninn as "MYOO-nin", so both have
  phoneme links (`/ˈɑːɡjuːˌɑːnə/`, `/mˈuːnɪn/`). Oskar's name is linked to `/ˈɒskə/` ("Oscar"), so the captions
  still spell it Oskar. "GPT-6.2" drops the "point", so the line says "GPT six point two". SciFact, NFCorpus,
  Sinkhorn, PubMed and CDE read correctly as written. The narration never says nDCG or BEIR.
- **`kine check` fixes.** The first check found one error, a duplicate layer id, and eight warnings. Six were text
  on screen too briefly to read. Bringing in the title, the quote and one label earlier, and pausing longer before
  lines 9 to 11, fixed them. Two were text inside the outer 5% margin. The contact sheets then showed a
  label collision in the ArguAna bar chart and a caption that overran its card. The final check is clean. The mix
  is −16.4 LUFS with a true peak of −1.6 dBTP.
- **`kine render` failed after writing the video** with `[Errno 36] File name too long`. Its receipt step
  (`kinescript/receipt.py`, `inputs`) treats any string in the scene that contains a dot as a possible file path,
  and `Path.is_file()` raises on a narration line longer than 255 bytes. `--no-receipt` skips the step.
