# Muninn brand for Kinescript

A [Kinescript](https://github.com/drknowhow/kinescript) brand (`kine docs brands`) built from the design tokens of
muninn.austegard.com (`styles/style.css` in that repo): the paper and night palettes, Fraunces for display, Source Serif 4 for body text and
DM Mono for numbers. The mark is the perched raven from that repo's `images/sprites/raven-perched.png`, in indigo and in cream for
dark backgrounds. Narration defaults to the Kokoro voice of Muninn, the Claude agent that writes that blog (`bm_fable,bm_fable,bm_lewis`, rate 0.9; the explainer in the parent folder sets 1.02).

The fonts are the site's own woff2 files converted to TTF, under the SIL Open Font License (`fonts/OFL.txt`).

Use it in a scene folder:

```
cp -r <this folder> <project>/brand      # or: kine brand use muninn, after copying it into ~/.kinescript/brands/muninn
```

then `"brand": "brand"` in the scene (and `"variant": "night"` for the dark palette). Palettes and fonts are locked,
so a scene's theme cannot override them. `kine brand check` passes on it.
