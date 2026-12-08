// Token ids (.npy, int32) -> the text of each token, as JSON lines {"ids": [...], "pieces": [...]} on stdout, with
// web/tokenizer.js's streaming decoder (a piece can be "" while a multi-byte character is still incomplete).
//
//   node loops/tokens.mjs out/loops/results/loops1-03/ids_img0.npy [...]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { Tokenizer } = await import(path.join(ROOT, "web/tokenizer.js"));
const tok = await Tokenizer.load(path.join(ROOT, "out/vocab.json"));

function readNpyI32(file) {
  const b = fs.readFileSync(file);
  const hlen = b.readUInt16LE(8), off = 10 + hlen;
  const header = b.slice(10, off).toString("latin1");
  if (!/<i4/.test(header)) throw new Error(`${file}: expected int32, header ${header}`);
  return new Int32Array(b.buffer.slice(b.byteOffset + off, b.byteOffset + b.length));
}

for (const f of process.argv.slice(2)) {
  const ids = readNpyI32(f), d = tok.decoder(), pieces = [];
  for (const id of ids) pieces.push(d.push(id));
  const rest = d.flush();
  if (rest) pieces[pieces.length - 1] += rest;
  process.stdout.write(JSON.stringify({ file: f, ids: Array.from(ids), pieces }) + "\n");
}
