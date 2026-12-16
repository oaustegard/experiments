// node test/page.mjs [--timeout ms] [--arch G1 | --arch none]
// Drives index.html headless on SwiftShader the way a person would: Load the model (download, sha256 check,
// cache), decompress a golden .ilog file and save the result, which must equal the golden input, Run the self-test,
// then reload and load again, which must come from the Cache API. The Hugging Face URLs are redirected to the local
// copy in ilogs-web/model/ (a symlink, see .gitignore) so no network is needed.
import { createRequire } from "module";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const { chromium } = createRequire(import.meta.url)("playwright");

const argv = process.argv.slice(2);
const timeout = Number(argv[argv.indexOf("--timeout") + 1] || 0) || 900000;
const arch = argv.includes("--arch") ? argv[argv.indexOf("--arch") + 1] : "G1";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");           // the experiments checkout: relay.js lives at ../gpu-bridge
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".wgsl": "text/plain", ".safetensors": "application/octet-stream" };
const srv = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream", "content-length": fs.statSync(p).size,
    "access-control-allow-origin": "*", "cache-control": "no-store" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${srv.address().port}`;

// A persistent profile on disk: an incognito-style context keeps the Cache API in memory and refuses 405 MB.
const profile = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "ilogs-web-profile-"));
const ctx = await chromium.launchPersistentContext(profile, { acceptDownloads: true, args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader",
  "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let hf = 0;
await ctx.route(/^https:\/\/huggingface\.co\/imodels\/ilogs-lm\/resolve\/[0-9a-f]{40}\/(model\.safetensors|config\.json|tokenizer\.json|tokenizer_config\.json|pairs\/p4096_a1bg\/pairs\.npy)$/, (route, req) => {
  hf++;
  const f = req.url().split("/").slice(7).join("/");
  route.fulfill({ status: 302, headers: { location: `${origin}/ilogs-web/model/${f}`, "access-control-allow-origin": "*" } });
});
const p = await ctx.newPage();
const lines = [];
p.on("console", (m) => lines.push(`[${m.type()}] ${m.text()}`));
p.on("pageerror", (e) => lines.push(`[pageerror] ${e.message}`));
const text = () => p.locator("#out").innerText();
const waitFor = async (re, what) => {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    const s = await text();
    if (re.test(s)) return s;
    if (/failed|FAILED/.test(s)) throw new Error(`${what}: ${s}`);
    await p.waitForTimeout(500);
  }
  throw new Error(`${what}: timed out; page says ${await text()}`);
};

const result = { pass: false };
try {
  await p.goto(`${origin}/ilogs-web/index.html`);
  let t = Date.now();
  await p.click("#load");     // waits until the page enables the button
  await waitFor(/Model ready/, "first load");
  result.first_load_ms = Date.now() - t;
  result.hf_requests_first = hf;
  let unzipOk = true;
  if (arch !== "none") {
    const dir = path.join(here, "golden-arch", arch);
    const want = fs.readFileSync(fs.existsSync(path.join(dir, "input.bin")) ? path.join(dir, "input.bin") : path.join(dir, "text.txt"));
    t = Date.now();
    await p.setInputFiles("#file", path.join(dir, "file.ilog"));
    const s3 = await waitFor(/Decompressed file\.ilog/, "decompress");
    result.unzip_ms = Date.now() - t;
    result.unzip = s3.split("\n").find((l) => l.startsWith("Decompressed"));
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#result a")]);
    const got = fs.readFileSync(await dl.path());
    result.unzip_saved_as = dl.suggestedFilename();
    result.unzip_identical = Buffer.compare(got, want) === 0;
    result.unzip_preview = (await p.locator("#preview").innerText()).slice(0, 80);
    unzipOk = result.unzip_identical && result.unzip_saved_as === "file";
  }
  // after a decompression, which leaves its archive's vocabulary in the engine
  t = Date.now();
  await p.click("#test");
  const s = await waitFor(/Self-test (passed|FAILED)/, "self-test");
  result.selftest_ms = Date.now() - t;
  result.selftest = s.split("\n").find((l) => l.startsWith("Self-test"));
  const hf1 = hf;
  await p.reload();
  t = Date.now();
  await p.click("#load");
  const s2 = await waitFor(/Model ready/, "second load");
  result.second_load_ms = Date.now() - t;
  result.second_from_cache = /from cache/.test(s2);
  result.hf_requests_second = hf - hf1;
  result.pass = /Self-test passed/.test(s) && unzipOk && result.second_from_cache && result.hf_requests_second === 0;
} catch (e) {
  result.error = e.message;
}
result.console_tail = lines.slice(-15);
result.page_text = await text().catch(() => null);
console.log(JSON.stringify(result, null, 1));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
srv.close();
process.exit(result.pass ? 0 : 1);
