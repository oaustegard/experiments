// Writes a Web Tile (.tile) in the browser: https://webtil.es/llms.txt, https://dasl.ing/tiles.md
//
// A .tile is a CAR file: varint(header length) + header, then one block per distinct resource,
// varint(36 + length) + CID + bytes. The header is the tile's MASL manifest encoded as DRISL
// (deterministic DAG-CBOR) with version 1 and empty roots; each resource's `src` is a CID link.
// CIDs are CIDv1, raw codec, SHA-256. This matches @dasl/tile-writer 2.0.3 byte for byte
// (tile_check.mjs compares the two).
//
//   const bytes = await tileBytes({ name, description, sizing }, [
//     { path: "/", type: "text/html", bytes: utf8(html) }, ...]);

const LINK = Symbol("cid");
const utf8 = (s) => new TextEncoder().encode(s);

function cborHead(major, n, out) {
  if (n < 24) out.push((major << 5) | n);
  else if (n < 0x100) out.push((major << 5) | 24, n);
  else if (n < 0x10000) out.push((major << 5) | 25, n >> 8, n & 255);
  else if (n < 0x100000000) out.push((major << 5) | 26, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255);
  else throw new Error("integer too large for this encoder");
}

// DRISL subset: maps with string keys, arrays, strings, safe integers, booleans, null and CID links.
// Map keys sort by encoded length, then bytewise, as DAG-CBOR requires. Floats are refused: a tile
// manifest has none, and DRISL would need them as 64-bit.
function drisl(v, out = []) {
  if (v === null) out.push(0xf6);
  else if (v === true) out.push(0xf5);
  else if (v === false) out.push(0xf4);
  else if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error(`not an integer: ${v}`);
    v >= 0 ? cborHead(0, v, out) : cborHead(1, -1 - v, out);
  } else if (typeof v === "string") {
    const b = utf8(v); cborHead(3, b.length, out); for (const x of b) out.push(x);
  } else if (Array.isArray(v)) {
    cborHead(4, v.length, out); for (const x of v) drisl(x, out);
  } else if (v[LINK]) {
    out.push(0xd8, 42); cborHead(2, v[LINK].length + 1, out); out.push(0); for (const x of v[LINK]) out.push(x);
  } else if (typeof v === "object") {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).map((k) => [k, utf8(k)]);
    keys.sort(([, a], [, b]) => {
      if (a.length !== b.length) return a.length - b.length;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    });
    cborHead(5, keys.length, out);
    for (const [k] of keys) { drisl(k, out); drisl(v[k], out); }
  } else throw new Error(`cannot encode ${typeof v}`);
  return out;
}

function varint(n, out = []) {
  while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
}

async function rawCid(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const c = new Uint8Array(36); c.set([0x01, 0x55, 0x12, 0x20]); c.set(h, 4);
  return c;
}

/** manifest: name, description, sizing, icons... (no resources); files: [{path, type, bytes}], "/" first. */
export async function tileBytes(manifest, files) {
  const resources = {}, blocks = [], seen = new Set();
  const ordered = [...files].sort((a, b) => (a.path === "/" ? -1 : b.path === "/" ? 1 : 0));
  for (const f of ordered) {
    const cid = await rawCid(f.bytes);
    resources[f.path] = { "content-type": f.type, src: { [LINK]: cid } };
    const key = cid.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    blocks.push(Uint8Array.from(varint(36 + f.bytes.length)), cid, f.bytes);
  }
  const header = Uint8Array.from(drisl({ ...manifest, resources, version: 1, roots: [] }));
  const parts = [Uint8Array.from(varint(header.length)), header, ...blocks];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** The tile's page: the animated SVG inline, scaled to whatever frame the host gives it. */
export function tileHTML(svg, title, background = "#111") {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
html, body { margin: 0; height: 100%; background: ${background}; }
body { display: grid; place-items: center; overflow: hidden; }
body > svg { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
${svg}
</body>
</html>
`;
}
