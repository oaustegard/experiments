// The GPU tape against tape.js, word for word, and the same accept or reject.
//   node run/check_gpu.mjs [--suite JSONTestSuite/test_parsing] [--data DIR] [--fuzz N] [--seed S] [--no-seams]
//   --members N: every container of up to N members (default 2: 360 texts, 3: 3,276; 0 for none)
//   --all L: also every sequence of up to L tokens (4: 4,681 texts, 5: 37,449)
import fs from "node:fs";
import { open } from "./browser.mjs";
const opt = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const suite = opt("--suite"), data = opt("--data"), fuzz = Number(opt("--fuzz", 1500)), seed = Number(opt("--seed", 7));
const all = Number(opt("--all", 0)), members = Number(opt("--members", 2));
const seams = !process.argv.includes("--no-seams");
const dirs = {}, files = [];
if (suite) { dirs["/suite/"] = suite; files.push(...fs.readdirSync(suite).map((f) => "/suite/" + encodeURIComponent(f))); }
if (data) { dirs["/data/"] = data; files.push(...fs.readdirSync(data).map((f) => "/data/" + f)); }
const b = await open(dirs);
await b.page.goto(b.url + "/run/gpu.html");
const out = await b.page.evaluate(async (o) => (await import("/run/checks.js")).runChecks(o), { files, fuzz, seed, seams, all, members });
await b.close();
console.log(`${out.adapter}: ${out.valid + out.invalid} documents (${out.valid} valid, ${out.invalid} invalid); blog states on ${out.blog}; ${out.column} column values; ${out.bad} failures`);
process.exit(out.bad ? 1 : 0);
