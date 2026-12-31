// Runs the WebAssembly COBOL compiler outside a browser: node cobc_node.cjs FOLDER PROGRAM turns PROGRAM.cob into PROGRAM.c
const fs = require("fs"), path = require("path"), [folder, name] = process.argv.slice(2);
const make = require(path.resolve(folder, "cobc.js"));
(async () => {
  const M = await make({ wasmBinary: fs.readFileSync(path.join(folder, "cobc.wasm")), preRun: [M => { M.ENV.COB_CONFIG_DIR = "/config"; }] });
  M.FS.mkdir("/config"); M.FS.mkdir("/work"); M.FS.chdir("/work");
  const config = path.join(folder, "../native/share/gnucobol/config");
  for (const f of ["default.conf", "runtime.cfg", "default.ttbl"]) M.FS.writeFile("/config/" + f, fs.readFileSync(path.join(config, f)));
  M.FS.writeFile(name + ".cob", fs.readFileSync(path.join(folder, name + ".cob")));
  const code = M.callMain(["-C", "-O2", "-fmachine-arithmetic", "-fperform-functions", "-o", name + ".c", name + ".cob"]);
  if (code) process.exit(code);
  for (const f of M.FS.readdir("/work")) if (f.startsWith(name + ".c.") || f === name + ".c") fs.writeFileSync(path.join(folder, f), M.FS.readFile(f));
})();
