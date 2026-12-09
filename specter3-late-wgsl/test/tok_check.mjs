// web/tokenizer.js against the Python `tokenizers` ids in test/tok_cases.json (run/tok_cases.py), on the same
// @huggingface/tokenizers build the page loads. Run from a directory with @huggingface/tokenizers@0.2.0 installed:
//   cd <dir with node_modules> && node /home/user/experiments/specter3-late-wgsl/test/tok_check.mjs [MODEL_DIR]
// MODEL_DIR holds tokenizer.json and tokenizer_config.json (default: the shimmer/domain-msd checkpoint link).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeTokenizer, TOKENIZERS_VERSION } from "../web/tokenizer.js";

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? "/home/user/experiments/shimmer/domain-msd/dense/data/specter3-late";
const pkg = join(process.cwd(), "node_modules", "@huggingface", "tokenizers");
const installed = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).version;
if (installed !== TOKENIZERS_VERSION) { console.error(`installed ${installed} != pinned ${TOKENIZERS_VERSION}`); process.exit(2); }
const lib = await import(pathToFileURL(join(pkg, "dist", "tokenizers.mjs")).href);
const { q_token, cases } = JSON.parse(readFileSync(join(here, "tok_cases.json"), "utf8"));
const tok = makeTokenizer(lib, JSON.parse(readFileSync(join(dir, "tokenizer.json"), "utf8")),
  JSON.parse(readFileSync(join(dir, "tokenizer_config.json"), "utf8")), q_token);
let bad = 0;
for (const c of cases) {
  const got = tok.query(c.text);
  if (got.length !== c.ids.length || got.some((x, i) => x !== c.ids[i])) {
    if (++bad <= 5) console.log("DIFF", JSON.stringify(c.text.slice(0, 80)), "\n  py", c.ids.slice(0, 40).join(" "), "\n  js", got.slice(0, 40).join(" "));
  }
}
console.log(`${cases.length - bad}/${cases.length} queries tokenize identically`);
process.exit(bad ? 1 : 0);
