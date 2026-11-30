// Parity check: the encode/decode in web/tokenizer.js (makeTokenizer) against the
// Python `tokenizers` ids in tok_cases.json, using the same tokenizer build the page loads.
//
// Run from a directory where @huggingface/tokenizers@0.2.0 is installed (node_modules):
//   cd /tmp/claude-0/tokcheck && node /home/user/experiments/olmicro-wgsl/test/tok_check.mjs [TOKENIZER_DIR]
// TOKENIZER_DIR defaults to /home/user/olmicro-dl (tokenizer.json, tokenizer_config.json).

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTokenizer, TOKENIZERS_VERSION } from '../web/tokenizer.js';

const here = dirname(fileURLToPath(import.meta.url));
const tokDir = process.argv[2] ?? '/home/user/olmicro-dl';
const pkgDir = join(process.cwd(), 'node_modules', '@huggingface', 'tokenizers');

const installed = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;
if (installed !== TOKENIZERS_VERSION) {
  console.error(`installed @huggingface/tokenizers ${installed} != pinned ${TOKENIZERS_VERSION}`);
  process.exit(2);
}
// dist/tokenizers.mjs is the build jsDelivr bundles for the page.
const lib = await import(pathToFileURL(join(pkgDir, 'dist', 'tokenizers.mjs')).href);

const tokenizerJson = JSON.parse(readFileSync(join(tokDir, 'tokenizer.json'), 'utf8'));
const tokenizerConfig = JSON.parse(readFileSync(join(tokDir, 'tokenizer_config.json'), 'utf8'));
const tok = makeTokenizer(lib, tokenizerJson, tokenizerConfig);

const { cases } = JSON.parse(readFileSync(join(here, 'tok_cases.json'), 'utf8'));
if (cases.length !== 40) {
  console.error(`expected 40 cases, found ${cases.length}`);
  process.exit(2);
}

const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const firstDiff = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return i;
  }
  return -1;
};

let idOk = 0;
let rtOk = 0;
let pyDecodeOk = 0;
const problems = [];

for (const c of cases) {
  let js;
  try {
    js = tok.encode(c.text);
  } catch (e) {
    problems.push(`${c.name}: encode threw: ${e.message}`);
    continue;
  }
  if (sameIds(js, c.ids)) {
    idOk++;
  } else {
    problems.push(
      `${c.name}: id mismatch at index ${firstDiff(js, c.ids)}\n` +
        `  js     (${js.length}): ${JSON.stringify(js)}\n` +
        `  python (${c.ids.length}): ${JSON.stringify(c.ids)}`,
    );
  }

  let back;
  try {
    back = tok.decode(js);
  } catch (e) {
    problems.push(`${c.name}: decode threw: ${e.message}`);
    continue;
  }
  if (back === c.text) {
    rtOk++;
  } else {
    problems.push(`${c.name}: round-trip mismatch\n  text ${JSON.stringify(c.text)}\n  back ${JSON.stringify(back)}`);
  }

  // The Python ids decoded by JS must also give the original text.
  if (tok.decode(c.ids) === c.text) pyDecodeOk++;
}

console.log(`@huggingface/tokenizers ${installed} (dist/tokenizers.mjs), tokenizer from ${tokDir}`);
console.log(`eos id: ${tok.eosId} (${tokenizerConfig.eos_token})`);
console.log(`id matches: ${idOk}/${cases.length}`);
console.log(`round-trips decode(encode(s)) === s: ${rtOk}/${cases.length}`);
console.log(`decode(python ids) === s: ${pyDecodeOk}/${cases.length}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(p);
  process.exitCode = 1;
} else {
  console.log('PASS');
}
