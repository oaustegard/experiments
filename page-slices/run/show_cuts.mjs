// Where the cuts fall: node run/show_cuts.mjs DIR [over]; --pgm OUT writes the 260 px around each cut with the path drawn
import { writeFileSync } from "node:fs";
import { load, names } from "./lib.mjs";
import { planSlices } from "../web/slices.js";
const [dir, side] = process.argv.slice(2), at = process.argv.indexOf("--pgm"), out = at > 0 && process.argv[at + 1];
for (const n of names(dir)) {
  const { gray } = load(dir, n), t = performance.now(), s = planSlices(gray, { over: +side || undefined }), ms = Math.round(performance.now() - t);
  console.log(n, `${gray.w}x${gray.h}`, ms + " ms", s ? s.map((x) => `${x.w}x${x.h}${x.end ? ` margin ${x.clearance} ink ${x.crossed}` : ""}`).join(" / ") : "whole");
  if (out && s) s.slice(0, 2).forEach((x, i) => {
    if (!x.end || !x.vertical) return;
    const mid = x.end[x.end.length >> 1] - 130, y0 = Math.max(0, mid), d = gray.data.slice(y0 * gray.w, (y0 + 260) * gray.w);
    x.end.forEach((y, c) => { for (let k = -1; k < 2; k++) if (y - y0 + k >= 0 && y - y0 + k < 260) d[(y - y0 + k) * gray.w + c] = c % 12 < 6 ? 0 : 255; });
    writeFileSync(`${out}/${n}_${i}.pgm`, Buffer.concat([Buffer.from(`P5 ${gray.w} 260 255\n`), Buffer.from(d)]));
  });
}
