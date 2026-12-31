// Runs one copy of a COBOL program. A job is a name and up to eight numbers, written into COBOL's REQUEST-BLOCK.
let M, block, name, tables = [];
function call(job, args = []) {
  for (let i = 0; i < 8; i++) M.HEAPU8[block + i] = i < job.length ? job.charCodeAt(i) : 32;
  args.forEach((v, i) => { M.HEAP32[block / 4 + 2 + i] = v; });
  M["_" + name](block);
}
onmessage = async ({ data: m }) => {
  try {
    if (m.module) {
      name = m.name;
      const say = text => postMessage({ say: text });
      M = await self["make" + name]({ print: say, printErr: say,
        instantiateWasm(imports, done) { WebAssembly.instantiate(m.module, imports).then(i => done(i, m.module)); return {}; } });
      M._cob_init(0, 0);
      block = M._malloc(128);
      call("WHERE");
      for (let i = 1; i <= 10; i++) tables[i] = M.HEAPU32[(block + 40 + m.pointer * (i - 1)) / 4];
      return postMessage({ id: m.id });
    }
    for (const [table, offset, bytes] of m.write || []) M.HEAPU8.set(new Uint8Array(bytes), tables[table] + offset);
    const start = performance.now();
    if (m.job) call(m.job, m.args);
    const ms = performance.now() - start;
    const out = (m.read || []).map(([table, offset, size]) => M.HEAPU8.slice(tables[table] + offset, tables[table] + offset + size).buffer);
    postMessage({ id: m.id, ms, out }, out);
  } catch (error) { postMessage({ id: m.id, error: String(error && error.message || error) }); }
};
