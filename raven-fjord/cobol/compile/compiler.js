// Runs in a worker. It holds both compilers. The parts it uses come first in the same script: xzwasm (unpacking), cobc.js (the
// GnuCOBOL compiler's own start-up code) and YoWASP's bundle.js (the same for Clang and its linker).
const text = b => new TextDecoder().decode(b), say = line => postMessage({ say: line });

// The archive is one XZ stream: small files first, and Clang last, so that the browser can compile Clang while it is unpacking
async function unpack(packed, index) {
  const reader = new xzwasm.XzReadableStream(new Blob([packed]).stream()).getReader();
  let rest = new Uint8Array(0);
  const files = {}, more = async () => { const { done, value } = await reader.read(); return done ? null : value; };
  const last = index.length - 1;
  for (const [name, size] of index.slice(0, last)) {
    const file = new Uint8Array(size);
    let at = 0;
    while (at < size) {
      if (!rest.length) rest = await more();
      const n = Math.min(size - at, rest.length);
      file.set(rest.subarray(0, n), at); at += n; rest = rest.subarray(n);
    }
    files[name] = file;
  }
  const body = new ReadableStream({
    start(c) { if (rest.length) c.enqueue(rest); },
    async pull(c) { const chunk = await more(); chunk ? chunk.length && c.enqueue(chunk) : c.close(); if (chunk && !chunk.length) return this.pull(c); },
  }, { highWaterMark: 4 });
  const modules = {};
  const clang = WebAssembly.compileStreaming(new Response(body, { headers: { "Content-Type": "application/wasm" } }));
  for (const name in files) if (name.endsWith(".wasm")) { modules[name] = await WebAssembly.compile(files[name]); delete files[name]; }
  modules[index[last][0]] = await clang;
  return { modules, files };
}

// COBOL to C
async function cobolToC(name, source, { modules, files }) {
  const messages = [], keep = line => messages.push(line);
  const M = await makeCobc({
    print: keep, printErr: keep, preRun: [M => { M.ENV.COB_CONFIG_DIR = "/config"; M.ENV.TMPDIR = "/tmp"; }],
    instantiateWasm(imports, done) { WebAssembly.instantiate(modules["cobc.wasm"], imports).then(i => done(i, modules["cobc.wasm"])); return {}; } });
  M.FS.mkdir("/config"); M.FS.mkdir("/work"); M.FS.chdir("/work");
  const config = JSON.parse(text(files["config.json"]));
  for (const file in config) M.FS.writeFile("/config/" + file, config[file]);
  M.FS.writeFile(name + ".cob", source);
  const failed = M.callMain(["-C", "-O2", "-fmachine-arithmetic", "-fperform-functions", "-o", name + ".c", name + ".cob"]);
  if (failed) throw new Error(messages.join("\n") || "the COBOL compiler stopped with code " + failed);
  return Object.fromEntries(["", ".h", ".l.h"].map(end => [`${name}.c${end}`, M.FS.readFile(`${name}.c${end}`)]));
}

// One run of Clang or its linker. Throws whatever the tool complained about.
async function tool(args, files) {
  let messages = "";
  const keep = bytes => { if (bytes) messages += text(bytes); };
  try { return await runLLVM(args, files, { stdout: keep, stderr: keep, fetchProgress() {} }); }
  catch (error) { throw new Error(messages.trim() || `${args[0]} stopped: ${error.message}`); }
}
const CLANG = ("clang -cc1 -triple wasm32-unknown-emscripten -O2 -emit-obj -disable-free -mrelocation-model static -mframe-pointer=none " +
  "-ffp-contract=on -fno-rounding-math -target-cpu generic -fvisibility=hidden -I cob -internal-isystem sys/compat -internal-isystem clang " +
  "-internal-isystem sys -w -fgnuc-version=4.2.1 -fignore-exceptions -vectorize-loops -vectorize-slp " +
  "-mllvm -combiner-global-alias-analysis=false -mllvm -enable-emscripten-sjlj -mllvm -disable-lsr").split(" ");
const EXPORTS = "cob_init malloc __rodata_start __rodata_end _emscripten_stack_alloc setThrew __wasm_call_ctors emscripten_stack_get_current _emscripten_stack_restore".split(" ");
const LINK = ("--allow-undefined -Bstatic --export-table -z stack-size=65536 --max-memory=2147483648 --no-entry --no-stack-first --table-base=1 --global-base=1024").split(" ");

async function build(name, source, memory, tools) {
  let start = performance.now();
  const lap = what => { const now = performance.now(); say(`${name.padEnd(9)}${((now - start) / 1000).toFixed(2).padStart(6)} s  ${what}`); start = now; };
  const lines = b => { let n = 0; for (const v of b) n += v === 10; return n.toLocaleString("en"); };
  const c = await cobolToC(name, source, tools);
  lap(`cobc: ${lines(new TextEncoder().encode(source))} lines of COBOL became ${lines(c[name + ".c"])} lines of C`);
  self.CLANG_MODULES = tools.modules;
  const headers = JSON.parse(text(tools.files["headers.json"]));
  const object = (await tool([...CLANG, "-main-file-name", name + ".c", "-o", name + ".o", "-x", "c", name + ".c"], { ...headers, ...c }))[name + ".o"];
  lap("clang: C to WebAssembly instructions");
  const out = await tool(["wasm-ld", "-o", name + ".wasm", ...LINK, `--initial-memory=${memory << 20}`, ...[name, ...EXPORTS].map(e => "--export=" + e),
    name + ".o", "runtime.a"], { [name + ".o"]: object, "runtime.a": tools.files["runtime.a"] });
  const wasm = out[name + ".wasm"].slice();
  lap(`wasm-ld: added the COBOL runtime library, ${Math.round(wasm.length / 1000).toLocaleString("en")} kB in all`);
  return { wasm, c: text(c[name + ".c"]) };
}

onmessage = async ({ data: m }) => {
  try {
    if (m.packed) postMessage({ done: await unpack(m.packed, m.index) });
    else postMessage({ done: await build(m.name, m.source, m.memory, m.tools) });
  } catch (error) { postMessage({ failed: String(error && error.message || error) }); }
};
