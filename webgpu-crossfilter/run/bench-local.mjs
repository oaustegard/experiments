// run/bench.js in this machine's Chromium. With no GPU the shaders run on SwiftShader, so only the JavaScript and DuckDB
// times mean anything:  SAMPLES=DIR DUCKDB_DIST=DIR node run/bench-local.mjs OUT.json [taxi-1m,taxi-3m] [threads,...]
import fs from "node:fs";
import { open } from "./browser.mjs";
const [out, samples = "taxi-1m,taxi-3m,taxi-13m", threads = "1,4"] = process.argv.slice(2), b = await open({});
await b.page.goto(b.url + "/blank"); b.page.on("console", (m) => console.log(m.text().slice(0, 700)));
const r = await b.page.evaluate(async ([s, t]) => (await import("/run/bench.js")).bench({ samples: s.split(","), threads: t.split(",").map(Number), onRow: (r) => console.log(JSON.stringify(r)) }), [samples, threads]);
fs.writeFileSync(out, JSON.stringify(r, null, 1)); await b.close(); console.log(r.adapter, r.cores, "cores", r.errors);
