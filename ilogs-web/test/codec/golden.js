// Golden archives (test/golden-arch/<G>/) whichever layout wrote them. The compact layout (GB versions 5, 6, 7) has the
// reference's own dump of its header in meta.json (`compact`, `bodies`: compact.read); the version-2 layout (gb.py:569-621,
// frames of 32 MiB or more) has none, since compact.read does not read it. A check that compares the parser with that dump
// applies to the compact layout only and says so by `layout`; every other check takes its header from here.
import { parseGB } from "../../web/codec/container.js";

const unhex = (h) => Uint8Array.from(Buffer.from(h, "hex"));

// The layout of an archive, from its bytes and not from the parser under test: version 7 wraps (magic, 7, table id 1, then
// the archive from its own version byte, gb.py:626-631); 5 and 6 are the compact layout, 2 the version-2 one.
export function layoutOf(gb) {
  const v = gb[4] === 7 ? gb[6] : gb[4];
  if (v === 2) return "v2";
  if (v === 5 || v === 6) return "compact";
  throw new Error(`GB archive version ${v}`);
}

// What gb._decompress_archive reads from the header (gb.py:654-670): { fl, marker, counts, copies, mkp, vraw, fside } as
// plain values. The compact layout: the reference's dump. Version 2: the parser under test, whose every field is then
// checked by the tests that use it against the dumped arrays (dec_present, dec_tokens, dec_off, zip_off, meta.mk).
export function headerOf(meta, gb) {
  if (layoutOf(gb) === "compact") {
    const c = meta.compact;
    return { fl: c.fl, marker: c.marker, counts: c.counts, copies: c.copies, mkp: c.mkp,
      vraw: c.vraw && unhex(c.vraw.hex), fside: c.fside && unhex(c.fside.hex) };
  }
  const { fl, marker, counts, copies, mkp, vraw, fside } = parseGB(gb).v2;
  return { fl, marker, counts, copies, mkp, vraw, fside };
}
