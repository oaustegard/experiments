// node olmicro-wgsl/test/page.mjs — serves the repo root, opens web/index.html?weights=<local .bin> in headless
// Chromium on SwiftShader WebGPU, generates 3 tokens greedily from "The capital of France is", asserts non-empty
// output and no console errors, and screenshots the page at 375x800. The HF tokenizer files come from /home/user/olmicro-dl/.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import fs from "fs";
import path from "path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DL = "/home/user/olmicro-dl";
const LIB = "/tmp/claude-0/tokcheck/node_modules/@huggingface/tokenizers/dist/tokenizers.min.mjs";   // optional local copy of the CDN bundle
const port = 8795;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
const errors = [];
let ok = false;
try {
  const ctx = await b.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); else console.log("  | " + m.text()); });
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await p.route("https://huggingface.co/allenai/olmicro-275m-base/resolve/main/*", (r) => {
    const name = new URL(r.request().url()).pathname.split("/").pop();
    const f = path.join(DL, name);
    if (fs.existsSync(f)) r.fulfill({ path: f, contentType: "application/json", headers: { "access-control-allow-origin": "*" } });
    else r.fulfill({ status: 404, body: "no" });
  });
  if (fs.existsSync(LIB)) await p.route("https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@*", (r) =>
    r.fulfill({ path: LIB, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } }));
  const w = `http://127.0.0.1:${port}/olmicro-wgsl/out/olmicro-gq4%2Bhead_gq4%2Bembed_int8.bin`;
  await p.goto(`http://127.0.0.1:${port}/olmicro-wgsl/web/index.html?weights=${encodeURIComponent(w)}`);
  await p.waitForFunction(() => !document.getElementById("go").disabled || document.getElementById("status").className === "err", null, { timeout: 900000 });
  console.log("status:", await p.textContent("#status"));
  await p.fill("#max", "3"); await p.fill("#temp", "0");
  await p.fill("#prompt", "The capital of France is");
  await p.click("#go");
  await p.waitForFunction(() => /new tokens/.test(document.getElementById("stats").textContent) || document.getElementById("status").className === "err", null, { timeout: 900000 });
  const gen = await p.evaluate(() => document.querySelector("#out span:not(.p)")?.textContent ?? "");
  console.log("generated:", JSON.stringify(gen));
  console.log("stats:", await p.textContent("#stats"));
  console.log("device:", await p.textContent("#device"));
  await p.screenshot({ path: path.join(root, "olmicro-wgsl/out/page.png") });
  if (!gen.trim()) errors.push("empty output");
  ok = errors.length === 0;
  if (errors.length) console.log("errors:", errors);
} finally { await b.close(); srv.kill(); }
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
