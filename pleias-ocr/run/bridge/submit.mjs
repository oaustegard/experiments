// Queue run/bridge/job.js, or compare its result with the same engine on onnxruntime with the same int8 files.
//   node run/bridge/submit.mjs FX JOB_ID TARGET BUDGET_MB page,page,...     (from the claude-workspace checkout)
//   node run/bridge/submit.mjs --compare WANT_DIR RESULT_JSON     WANT_DIR/<page>.md: what run/expect.mjs wrote
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPage } from "../fx.mjs";
const HERE = fileURLToPath(new URL(".", import.meta.url)), a = process.argv.slice(2);
if (a[0] === "--compare") {
  const res = JSON.parse(readFileSync(a[2], "utf8")), out = res.result ?? res;
  let same = 0, n = 0;
  for (const [name, p] of Object.entries(out.pages)) {
    const want = readFileSync(join(a[1], `${name}.md`), "utf8"), ok = p.markdown === want;
    n++; same += ok;
    const t = p.runs.at(-1)?.timings;
    console.log(`${ok ? "SAME" : p.error ? "FAIL" : "DIFF"} ${name} ${p.w}x${p.h} first ${Math.round(p.runs[0]?.ms ?? 0)} ms, second ${Math.round(p.runs[1]?.ms ?? 0)} ms ${JSON.stringify(t ?? p.error)}`);
  }
  console.log(`${same} of ${n} pages identical to onnxruntime on int8; load ${Math.round(out.loadMs)} ms`);
} else {
  const [fx, id, target, budget, list] = a, tmp = mkdtempSync(join(tmpdir(), "pleias-"));
  const web = join(HERE, "../../web"), cases = [], args = [];
  const files = readdirSync(web, { recursive: true }).filter((f) => /\.js$|^uexc\.json$/.test(f) && f !== "app.js" && f !== "worker.js");
  writeFileSync(join(tmp, "src.json"), JSON.stringify(Object.fromEntries(files.map((f) => [f, readFileSync(join(web, f), "utf8")]))));
  for (const name of list.split(",")) {
    const g = loadPage(join(fx, name)).get("gray"), f = join(tmp, `${name}.u8`);
    writeFileSync(f, g.data);
    cases.push({ name, h: g.dims[0], w: g.dims[1] });
    args.push("--input", `p_${name}=${f}:u8`);
  }
  const r = spawnSync("python3", ["scripts/gpu_bridge.py", "submit", join(HERE, "job.js"), "--id", id, "--target", target, "--timeout", "900000",
    "--note", `Pleias-OCR on ${cases.length} reference pages`, "--input", `cfg=@${JSON.stringify({ cases, budgetMB: +budget })}`, "--input", `src=${join(tmp, "src.json")}:u8`, ...args], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
