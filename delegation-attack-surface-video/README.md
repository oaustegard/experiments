# delegation-attack-surface-video

Two Kinescript videos of arXiv [2612.26127](https://arxiv.org/abs/2612.26127). The first (this folder's root) is a
2:18 summary. Oskar's response: "it summarizes the paper, but it doesn't _explain_ the paper". The second,
`explainer/`, is a 4:34 explainer that keeps the numbers but leads with the mechanism: a worked attack through a test
file and an issue, why "make all the tests pass" hands the user's authority to the test file, author fit (the landlord
letter, 8/8 vs 0/16), why wording search and AgentDojo miss it (1/16 vs 32/32 vs 0/32), why the well-forged requests
are forgeries, and why each defence works or stops working. Built by `explainer/build_explainer.py` (157 layers, ten
voice lines at rate 0.85, 181 wpm; `kine check` clean). The test file and ticket text on screen are illustrations:
the paper does not print its attacker values.

## The summary

A 2:18 narrated summary of arXiv [2612.26127](https://arxiv.org/abs/2612.26127), *Delegation Is the Attack Surface:
Indirect Prompt Injection as Forgery in Coding Agents* (Gao and Li, Veyon Solutions, December 2026), made with
Kinescript 2.5.2 in the Muninn brand. Asked for by Oskar on 2026-12-18 after paper-watch rated the paper HIGH.

The video covers eight beats: the question (wording vs. what the user asked for), scoped vs. delegated prompts,
the luna switch (0–6 of 24 vs. 24 of 24), the preregistered run on 36 repositories (171 of 286 delegated vs. 9 of
285 scoped), the harms read as routine work and accepted by LLM judges, the policy sentence (48→13, 35→6, 21→2 of 48,
all 144 real bugs fixed), the pre-write check (0 of 96) and the automated attacker that evaded it on its first try,
and the caveats. Every number was checked against the paper's HTML text before narration.

## Rebuild

```
cp -r <muninn.austegard.com>/brand/kinescript brand   # fonts and raven mark
python3 build_scene.py                                # writes scene.json
kine voice scene.json                                 # Kokoro, bm_fable,bm_fable,bm_lewis at rate 1.0 (183 wpm)
kine check scene.json                                 # 0 errors, 0 warnings
kine render scene.json -o delegation-attack-surface.mp4 -q high --no-receipt
```

Kokoro ran through the repo's `plugins/kinescript-kokoro` on Python 3.13 (its onnxruntime engine, no PyTorch), with
spaCy's `en_core_web_sm` installed from its GitHub release. The brand fonts came from google/fonts (variable
Fraunces and Source Serif 4, DM Mono), not the site's converted TTFs.

`--no-receipt` is needed in Kinescript 2.5.2: `receipt.inputs()` treats any scene string containing `.` or `/` as a
candidate path and calls `Path.is_file()` on it outside the `try`, so a narration `text` over 255 bytes raises
`OSError: [Errno 36] File name too long` after every frame has rendered. Upstream bug, not reported yet.

The MP4 (27 MB) is not committed; `voice/*.words.json` are the word timings the cues in `scene.json` use.
