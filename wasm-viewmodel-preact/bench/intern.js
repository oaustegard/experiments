// Does JSON.parse share repeated short string values? Compare heap for 91k rows of repeated vs unique strings.
const N = 91054;
function weigh(make) {
  gc(); const h0 = process.memoryUsage().heapUsed;
  let text = JSON.stringify(Array.from({ length: N }, (_, i) => make(i)));
  const rows = JSON.parse(text); text = null;
  gc(); const h1 = process.memoryUsage().heapUsed;
  globalThis.keep = rows;
  return +((h1 - h0) / 1e6).toFixed(2);
}
const pool = Array.from({ length: 1600 }, (_, i) => "Name" + String(i).padStart(6, "x"));
// node --expose-gc bench/intern.js > results/intern.json
const repeated = weigh((i) => [pool[i % 1600], pool[(i * 7) % 1600]]);
const unique = weigh((i) => ["Name" + String(i).padStart(6, "x"), "Name" + String(i * 7).padStart(6, "y")]);
console.log(JSON.stringify({ node: process.version, rows: N, strings: 2 * N, repeated_mb: repeated, unique_mb: unique,
  saved_mb: +(unique - repeated).toFixed(2) }, null, 1));
