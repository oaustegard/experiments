// node decode_test.mjs INDEX.bin : the JavaScript decoder must rank as Python did, and prints its timings.
import fs from 'node:fs';
import { open, scores, unpack, scoresUnpacked, top } from './decode.mjs';
const f = process.argv[2], b = fs.readFileSync(f), c = JSON.parse(fs.readFileSync(f + '.check.json'));
let t = performance.now(); const ms = () => { const x = performance.now() - t; t = performance.now(); return x.toFixed(0) + ' ms'; };
const ix = open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); console.log(`${ix.n} vectors, ${(b.length / 1e6).toFixed(2)} MB file, tables ready in`, ms());
let same = 0, worst = 0;
c.queries.forEach((q, i) => { const s = scores(ix, q); same += top(s, 10).filter(x => c.top[i].includes(x)).length; c.top[i].forEach((x, j) => { worst = Math.max(worst, Math.abs(s[x] - c.scores[i][j])); }); });
const from = ms(); console.log('search from the packed bytes: 20 queries in', from, `; top 10 shared with Python ${same} of 200, largest score difference ${worst.toExponential(1)}`);
const u = unpack(ix); console.log('unpacked to', (u.Z.length / 1e6).toFixed(0), 'MB of int8 in', ms());
let s2 = 0; c.queries.forEach((q, i) => { s2 += top(scoresUnpacked(ix, u, q), 10).filter(x => c.top[i].includes(x)).length; });
console.log('search unpacked: 20 queries in', ms(), `; top 10 shared ${s2} of 200`);
if (same < 198 || s2 < 180) process.exit(1);
