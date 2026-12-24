import { readFileSync, readdirSync } from "node:fs";
export const names = (dir) => readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
export function load(dir, name) { const m = JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")); return { gray: { w: m.w, h: m.h, data: new Uint8Array(readFileSync(`${dir}/${name}.gray`)) }, text: m.text }; }
export const words = (s) => s.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/^\|[\s:|-]+$/gm, " ").replace(/[|#*_`$\\{}]/g, " ").normalize("NFKC").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—−]/g, "-").toLowerCase().split(/\s+/).filter(Boolean);
// word error rate: insertions, deletions and substitutions over the words that are there, in order
export function wer(want, got) {
  const a = words(want), b = words(got); let p = Uint32Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const q = new Uint32Array(b.length + 1); q[0] = i; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
  return p[b.length] / a.length;
}
// share of the words found, order ignored
export function found(want, got) { const n = new Map(); for (const w of words(got)) n.set(w, (n.get(w) ?? 0) + 1); const a = words(want); let k = 0; for (const w of a) if (n.get(w) > 0) { k++; n.set(w, n.get(w) - 1); } return k / a.length; }
