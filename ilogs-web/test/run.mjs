// node test/run.mjs --unit <name> [--unit b ...] [--list] [--port N] [--timeout ms] [--param k=v ...]
// Serves the experiments root, runs test/unit.html?unit=<name> in headless Chromium on SwiftShader WebGPU, prints
// the per-case table (first mismatch decoded, GPU errors, compiler messages), exits 0 only if every unit passes.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import fs from "fs";
import path from "path";
const argv = process.argv.slice(2);
const args = (n) => argv.flatMap((a, i) => a === "--" + n ? [argv[i + 1]] : []);
const here = path.dirname(fileURLToPath(import.meta.url));
if (argv.includes("--list")) { console.log(fs.readdirSync(path.join(here, "units")).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)).join("\n")); process.exit(0); }
const units = args("unit");
if (!units.length) { console.error("usage: node test/run.mjs --unit <name> [--unit ...] | --list"); process.exit(2); }
const port = Number(args("port")[0] ?? 8795), timeout = Number(args("timeout")[0] ?? 600000);
const root = path.resolve(here, "../..");
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let allOk = true;
try {
  for (const u of units) {
    const p = await b.newPage();
    p.on("console", (m) => process.stdout.write("  | " + m.text() + "\n"));
    p.on("pageerror", (e) => process.stdout.write("  | pageerror: " + e.message + "\n"));
    await p.goto(`http://127.0.0.1:${port}/ilogs-web/test/unit.html?unit=${encodeURIComponent(u)}${args("param").map((kv) => "&" + kv.split("=").map(encodeURIComponent).join("=")).join("")}`);
    let r;
    try { await p.waitForFunction(() => window.result, null, { timeout }); r = await p.evaluate(() => window.result); }
    catch (e) { r = { pass: false, gpuErrors: [], cases: [], error: "timeout: " + e.message }; }
    await p.close();
    console.log(`\n== unit ${u}`);
    if (r.error) console.log(`ERROR ${r.error}`);
    for (const c of r.cases) {
      console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name}  n=${c.n} mismatches=${c.mismatches}${c.note ? "  " + c.note : ""}`);
      if (c.first) {
        const f = c.first;
        console.log(`      first mismatch: flat index ${f.index}${f.idx ? " = [" + f.idx.join(", ") + "]" : ""}  got ${f.got}${f.gotHex ? " (" + f.gotHex + ")" : ""}  want ${f.want}${f.wantHex ? " (" + f.wantHex + ")" : ""}`);
      }
    }
    for (const e of r.gpuErrors) console.log(`GPU ERROR [${e.kind}] ${e.msg}`);
    console.log(`${r.pass ? "PASS" : "FAIL"} unit ${u}: ${r.cases.filter((c) => c.pass).length}/${r.cases.length} cases, ${r.gpuErrors.length} GPU errors`);
    allOk &&= r.pass;
  }
} finally { await b.close(); srv.kill(); }
console.log(allOk ? "PASS" : "FAIL");
process.exit(allOk ? 0 : 1);
