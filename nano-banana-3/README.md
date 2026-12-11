# Nano Banana 3: first tests

Google released Nano Banana 3 (`gemini-nano-banana-3`) on 2026-12-08. These
tests, run on 2026-12-11 through the Cloudflare AI Gateway, check the claims
that matter for how Muninn makes images: text inside the picture, editing an
existing picture, transparent assets, layer decomposition and SVG output. About
$0.60 in all, roughly 15 calls.

The results changed the image protocol (Muninn config `image-generation-protocol`),
the invoking-gemini skill (claude-skills `fa79f73`, 0.12.0) and the default of
the Muninn `image` tool (muninn-mcp `46a66b9`).

## Results

| Test | Result | Image |
|---|---|---|
| Four-line enamel sign, 1K, via the Muninn `image` tool | All four lines spelled and set correctly, raven placed as asked. 92 input tokens, 1,554 thinking tokens. | [01](images/01-sign-text.jpg) |
| Edit: change "07:42" to "08:15" and the enamel from green to oxblood, keep the rest | Both changes made. Outside the sign, the mean pixel difference from the original is 3.5 of 765 (top band) and 3.6 (bottom band), about JPEG noise. | [02](images/02-edit-compare.jpg) |
| 60-word, five-box infographic at 2K, same prompt on NB3 and 2.1 | NB3: every string exact, added an icon per box. 2.1: "The best 10 are are read back", a doubled word. | [NB3](images/03-infographic-nb3.jpg), [2.1](images/03-infographic-nb21.jpg) |
| Transparent sticker, `background: "transparent"` | RGBA PNG, 66% of pixels below alpha 16, clean die-cut edge. | [04](images/04-transparent-sticker.png) |
| Layer decomposition of the sign photo into wall, sign, raven | Three full-canvas PNGs at the original positions. Layer 0 is inpainted and regenerated, so recompositing gives a mean difference of 26/765 from the source. | [05](images/05-layers.jpg) |
| SVG layering of the infographic | 396 KB SVG: 18 live `<text>` elements holding every string, over one embedded JPEG of the boxes and icons; renders correctly in Chromium. | [SVG](images/06-svg-layering.svg), [render](images/06-svg-render.jpg) |
| Multi-turn edit through invoking-gemini: draw, engrave "NORTH" via `previous_interaction_id`, then swap the background via a reference image | Each step kept the earlier ones; the engraving survived the background change. | [07](images/07-multiturn.jpg) |

## API notes

- The documented samples all use the Interactions API
  (`POST v1beta/interactions`). generateContent also works for plain
  text-to-image: the Muninn `image` tool drew test 01 that way.
- An input image is `{"type": "image", "data": <base64>, "mime_type": ...}` in
  `input`, before the text.
- `task` (`svg_layering`, `upscale`) goes in `generation_config.image_config`.
  In `response_format` it returns 400 "Unknown parameter 'task'", and
  `response_format.mime_type` accepts only `image/jpeg` and `image/png`.
- Opaque output defaults to JPEG; ask for PNG explicitly for layers.
- Calls took 11-31 s at 1K/2K and 51 s for SVG layering.

## Files

- `nb3_probe.py`: the Interactions API harness used for tests 02-06.
- `infographic-prompt.txt`: the prompt for test 03.
