// Plants one bug at a time in the shaders and runs the GPU check on it: every one must fail.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { execFile } from "node:child_process";
import { ROOT } from "./browser.mjs";
const BUGS = [
  ["escape carry dropped at a block edge", "return vec2u(code ^ (B | e), (code & B) >> 31u);", "return vec2u(code ^ (B | e), 0u);"],
  ["scalar run dropped at a lane edge", "run = select(1u, 0u, structural(byte(l * ${LANE}u - 1u)));", "run = 0u;"],
  ["tree descends to the first child", "select(select(select(0u, 1u, lt.y), 2u, lt.z), 3u, lt.w)", "select(select(select(3u, 2u, lt.z), 1u, lt.y), 0u, lt.x)"],
  ["siblings not compared", "else { ok = claim(last) == select(ARRAY, OBJECT, key); }", ""],
  ["last separator not carried", "let last = select(a.x & 3u, b.x & 3u, (b.x & 3u) != 0u);", "let last = b.x & 3u;"],
];
const src = fs.readFileSync(path.join(ROOT, "web/shaders.js"), "utf8");
const res = await Promise.all(BUGS.map(async ([name, a, b]) => {
  if (src.split(a).length !== 2) return [name, `pattern found ${src.split(a).length - 1} times`];
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gj-"));
  fs.cpSync(path.join(ROOT, "web"), path.join(d, "web"), { recursive: true });
  fs.cpSync(path.join(ROOT, "run"), path.join(d, "run"), { recursive: true });
  fs.writeFileSync(path.join(d, "web/shaders.js"), src.replace(a, () => b));
  const code = await new Promise((r) => execFile("node", [path.join(d, "run/check_gpu.mjs"), "--fuzz", "40", "--members", "3"], { timeout: 170000 }, (e, out) => r([e?.code ?? 0, out])));
  fs.rmSync(d, { recursive: true });
  return [name, code[0] === 1 && /; [1-9]\d* failures/.test(code[1]) ? "caught" : `MISSED: exit ${code[0]}`];
}));
for (const r of res) console.log(r.join(": "));
process.exit(res.every((r) => r[1] === "caught") ? 0 : 1);
