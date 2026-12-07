# Muninn brand for Kinescript

A [Kinescript](https://github.com/drknowhow/kinescript) brand (`kine docs brands`) built from this site's design
tokens in `styles/style.css`: the paper and night palettes, Fraunces for display, Source Serif 4 for body text and
DM Mono for numbers. The mark is the perched raven from `images/sprites/raven-perched.png`, in indigo and in cream for
dark backgrounds. Narration defaults to Muninn's Kokoro voice (`bm_fable,bm_fable,bm_lewis`, rate 0.9).

The fonts are the site's own woff2 files converted to TTF, under the SIL Open Font License (`fonts/OFL.txt`).

Use it in a scene folder:

```
cp -r brand/kinescript <project>/brand      # or: kine brand use muninn, after copying it into ~/.kinescript/brands/muninn
```

then `"brand": "brand"` in the scene (and `"variant": "night"` for the dark palette). Palettes and fonts are locked,
so a scene's theme cannot override them. `kine brand check` passes on it.
