// Cut a very tall or very wide page into slices an OCR engine can read without shrinking the text away.
//
//   const slices = planSlices(gray);                            // null when the page should be read whole
//   for (const s of slices) parts.push((await read(cutGray(gray, s))).markdown);     // or cutCanvas(canvas, s)
//   const markdown = joinMarkdown(parts, slices);
//
//   const page = await readSliced(gray, (g) => reader.read(g)); // the same for a reader that returns { markdown, lines,
//                                                               // blocks, size, rotation, timings }; whole or in slices
//
// gray is { w, h, data: Uint8Array }. An engine shrinks a page until its longest side fits its line detector, so a phone
// screenshot of a whole article reaches it as a thin strip. A page of ordinary proportions loses little and is read whole,
// because its layout is understood better in one piece.
//
// A cut is a path from one edge of the page to the other that crosses as little ink as possible, found by dynamic
// programming. It keeps the widest empty margin it can, so it falls between paragraphs before it falls between lines, and
// it may climb or drop, so it follows the lines of a tilted receipt and steps between columns. Each slice is the
// rectangle around its two paths, with whatever lies beyond a path painted over in the page's own colour there.
// So no line is in two slices, and the slices' texts only need joining.

export const PAGE_ASPECT = 1.42;       // a slice is at most this many times longer than the page is wide (A4 is 1.414)
export const OVER = 4;                 // slice a page more than this many times longer than wide (RESULTS.md)
export const MIN_LONG = 1280;          // and longer than this, which engines take without shrinking
const EDGE = 28;                       // gray levels between neighbours that count as ink
const CLEARANCES = [0.05, 0.03, 0.018, 0.01, 0.005, 0];   // empty margin on each side of a cut, as a share of the short side

// The slices of a page along its long side, or null to read it whole. Each: { vertical, from, to, x, y, w, h, start, end };
// start and end are the cut paths (one position per pixel across, null at the page's own edges).
export function planSlices(gray, { over = OVER, minLong = MIN_LONG, aspect = PAGE_ASPECT } = {}) {
  const vertical = gray.h >= gray.w, long = vertical ? gray.h : gray.w, short = vertical ? gray.w : gray.h;
  const size = Math.round(Math.max(aspect * short, minLong));
  if (long <= over * short || long <= 1.15 * size) return null;
  const cuts = [];
  for (let at = 0; long - at > 1.15 * size;) {
    // the last cut leaves two halves, not a page and a sliver
    const rest = long - at, aim = rest < 2 * size ? rest / 2 : 0.85 * size;
    const lo = Math.round(at + Math.max(0.5 * size, aim - 0.3 * size)), hi = Math.round(at + Math.min(size, aim + 0.3 * size));
    const path = findCut(gray, vertical, lo, Math.min(hi, long - 1), Math.round(at + aim));
    cuts.push(path);
    at = path.mid;
  }
  if (!cuts.length) return null;
  return [...cuts, null].map((end, i) => {
    const start = i ? cuts[i - 1] : null;
    const from = start ? start.min : 0, to = end ? end.max : long;
    return { vertical, from, to, x: vertical ? 0 : from, y: vertical ? from : 0, w: vertical ? gray.w : to - from, h: vertical ? to - from : gray.h,
      start: start?.path ?? null, end: end?.path ?? null, crossed: end?.crossed ?? 0, clearance: end?.clearance ?? null };
  });
}

// The least inked path across the page between positions lo and hi of the long side.
export function findCut(gray, vertical, lo, hi, aim) {
  const { w, h, data } = gray, across = vertical ? w : h, long = vertical ? h : w, rows = hi - lo;
  const sa = vertical ? 1 : w, sl = vertical ? w : 1;            // strides across and along
  const block = Math.max(2, Math.round(across / 320)), cols = Math.ceil(across / block);
  const maxPad = Math.round(CLEARANCES[0] * across), y0 = Math.max(0, lo - maxPad), y1 = Math.min(long - 1, hi + maxPad), H = y1 - y0;
  // ink per cell. A rule along the page (an edge that goes on for longer than any letter) is not ink: every cut crosses it.
  const ink = new Uint16Array(H * cols), rule = Math.max(40, Math.round(across * 0.12));
  for (let a = 0; a < across; a++) {
    const c = (a / block) | 0;
    let run = 0;
    for (let y = 0; y <= H; y++) {
      const p = a * sa + (y0 + y) * sl;
      if (y < H && Math.abs(data[p] - data[p + sl]) > EDGE) ink[y * cols + c]++;
      const side = y < H && a + 1 < across && Math.abs(data[p] - data[p + sa]) > EDGE;
      if (side) run++;
      else { if (run && run < rule) for (let k = y - run; k < y; k++) ink[k * cols + c]++; run = 0; }
    }
  }
  const sums = new Float64Array((H + 1) * cols);
  for (let y = 0; y < H; y++) for (let c = 0; c < cols; c++) sums[(y + 1) * cols + c] = sums[y * cols + c] + ink[y * cols + c];
  let best = null;
  for (const share of CLEARANCES) {
    const pad = Math.round(share * across);
    const r = cheapest(sums, H, cols, lo - y0, rows, pad, aim - lo, Math.max(1, Math.round(block / 4)));
    best = { ...r, clearance: pad };
    if (r.crossed <= cols * 0.004 * (2 * pad + 1)) break;        // specks and noise are not worth a narrower margin
  }
  const path = new Int32Array(across);
  for (let a = 0; a < across; a++) path[a] = lo + best.rows[(a / block) | 0];
  let min = Infinity, max = -Infinity;
  for (const v of path) { if (v < min) min = v; if (v > max) max = v; }
  return { path, min, max: max + 1, mid: Math.round((min + max) / 2), crossed: best.crossed, clearance: best.clearance };
}

// Dynamic programming over columns: the ink within pad rows of the path, plus a little for every row climbed and for
// distance from the place aimed at. step is how many rows the path may climb per column.
function cheapest(sums, H, cols, top, rows, pad, aim, step) {
  const cost = new Float64Array(rows * cols), from = new Int8Array(rows * cols), CLIMB = 0.05;
  const inkAt = (y, c) => sums[Math.min(H, top + y + pad + 1) * cols + c] - sums[Math.max(0, top + y - pad) * cols + c];
  for (let c = 0; c < cols; c++) for (let y = 0; y < rows; y++) {
    let b = 0, k = 0;
    if (c) {
      b = Infinity;
      for (let d = -step; d <= step; d++) {
        if (y + d < 0 || y + d >= rows) continue;
        const v = cost[(y + d) * cols + c - 1] + CLIMB * Math.abs(d);
        if (v < b || (v === b && Math.abs(d) < Math.abs(k))) { b = v; k = d; }
      }
    }
    cost[y * cols + c] = b + inkAt(y, c) + 0.02 * Math.abs(y - aim) / rows;
    from[y * cols + c] = k;
  }
  let y = 0;
  for (let i = 1; i < rows; i++) if (cost[i * cols + cols - 1] < cost[y * cols + cols - 1]) y = i;
  const out = new Int32Array(cols);
  let crossed = 0;
  for (let c = cols - 1; c >= 0; c--) { out[c] = y; crossed += inkAt(y, c); y += from[y * cols + c]; }
  return { rows: out, crossed };
}

// paint(channels, data, W, slice): the cut-off corners take the colour the page has on the path, column by column
function paint(px, data, s) {
  const { w, h, vertical, from } = s, across = vertical ? w : h, long = vertical ? h : w;
  const sa = (vertical ? 1 : w) * px, sl = (vertical ? w : 1) * px;
  for (const [path, before] of [[s.start, true], [s.end, false]]) {
    if (!path) continue;
    for (let a = 0; a < across; a++) {
      const at = Math.min(long - 1, Math.max(0, path[a] - from)), src = a * sa + at * sl;
      for (let l = before ? 0 : at + 1; l < (before ? at : long); l++) for (let c = 0; c < px; c++) data[a * sa + l * sl + c] = data[src + c];
    }
  }
}

export function cutGray(gray, s) {
  const data = new Uint8Array(s.w * s.h);
  for (let y = 0; y < s.h; y++) data.set(gray.data.subarray((s.y + y) * gray.w + s.x, (s.y + y) * gray.w + s.x + s.w), y * s.w);
  paint(1, data, s);
  return { w: s.w, h: s.h, data };
}

// The slice of a canvas as a new canvas. Set its width and height to 0 when done with it.
export function cutCanvas(canvas, s) {
  const out = typeof document === "undefined" ? new OffscreenCanvas(s.w, s.h) : Object.assign(document.createElement("canvas"), { width: s.w, height: s.h });
  const ctx = out.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
  const im = ctx.getImageData(0, 0, s.w, s.h);
  paint(4, im.data, s);
  ctx.putImageData(im, 0, 0);
  return out;
}

const isTable = (b) => /^<table[\s>]/i.test(b) || /^\|.*\n\|[\s:|-]+(\n|$)/.test(b);
const isProse = (b) => !isTable(b) && !/^(#{1,6} |[-*+] |\d+[.)] |>|```|\$\$|!\[|<|---)/.test(b);

// One markdown text from the slices' texts. A paragraph or a table that a cut went through becomes one again, and so does
// a single line of text cut between words.
export function joinMarkdown(parts, slices = null) {
  if (slices?.[0] && !slices[0].vertical && parts.every((p) => !(p ?? "").trim().includes("\n"))) return parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" ") + "\n";
  let out = "";
  for (const part of parts) {
    const text = (part ?? "").trim();
    if (!text) continue;
    if (!out) { out = text; continue; }
    const cutA = out.lastIndexOf("\n\n"), a = out.slice(cutA < 0 ? 0 : cutA + 2), head = cutA < 0 ? "" : out.slice(0, cutA + 2);
    const cutB = text.indexOf("\n\n"), b = cutB < 0 ? text : text.slice(0, cutB), rest = cutB < 0 ? "" : text.slice(cutB);
    const joined = joinBlocks(a, b);
    out = joined === null ? `${out}\n\n${text}` : head + joined + rest;
  }
  return out ? out + "\n" : "";
}
const htmlColumns = (t) => { const row = /<tr[^>]*>([\s\S]*?)<\/tr>/i.exec(t); return row ? [...row[1].matchAll(/<t[dh]([^>]*)>/gi)].reduce((n, m) => n + +(/colspan="?(\d+)/i.exec(m[1])?.[1] ?? 1), 0) : 0; };
const pipeColumns = (t) => t.split("\n")[0].replace(/\\\|/g, "").split("|").length - 2;
function joinBlocks(a, b) {
  if (isTable(a) && isTable(b)) {
    if (a[0] === "|" && b[0] === "|" && pipeColumns(a) === pipeColumns(b)) { const r = b.split("\n"); return [a, r[0], ...r.slice(2)].join("\n"); }
    if (a[0] === "<" && b[0] === "<" && /<\/table>$/i.test(a) && htmlColumns(a) === htmlColumns(b)) {
      const rows = b.replace(/<(\/?)th(?=[\s>])/gi, "<$1td").match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
      return a.replace(/(<\/tbody>)?\s*<\/table>$/i, (_, body) => `${rows.join("")}${body ?? ""}</table>`);
    }
    return null;
  }
  // a sentence that stops without a full stop and goes on in lower case
  if (isProse(a) && isProse(b) && /[\p{L}\d,;-]$/u.test(a) && /^\p{Ll}/u.test(b)) return /\p{Ll}-$/u.test(a) ? a.slice(0, -1) + b : `${a} ${b}`;
  return null;
}

// Reads with read(gray), whole or in slices, and returns one page in the reader's shape. A page read in slices also has
// slices (how many), order (the slices in reading order) and across (true when they sit side by side on the upright page).
// Other fields are the first slice's. onSlice(i, n) before each slice.
// Boxes are moved to the whole page's pixels, turned the way the reader turned it (rotation: degrees counterclockwise).
export async function readSliced(gray, read, { onSlice, ...options } = {}) {
  const slices = planSlices(gray, options);
  if (!slices) return read(gray);
  const pages = [];
  for (let i = 0; i < slices.length; i++) { onSlice?.(i, slices.length); pages.push(await read(cutGray(gray, slices[i]))); }
  const order = sliceOrder(pages), turned = order.turned, timings = {};
  for (const p of pages) for (const [k, v] of Object.entries(p.timings ?? {})) timings[k] = typeof v === "number" && typeof timings[k] === "number" ? timings[k] + v : timings[k] || v;
  const move = (list, i) => {
    const { x, y, w, h } = slices[i], right = gray.w - x - w, below = gray.h - y - h;
    const [dx, dy] = { 90: [y, right], 180: [right, below], 270: [below, x] }[turned] ?? [x, y];
    // a slice turned another way than the rest: its boxes have no place in this frame, so each gets the slice's own
    const same = (pages[i].rotation || 0) === turned, [sw, sh] = turned % 180 ? [h, w] : [w, h];
    return (list ?? []).map((o) => {
      const out = { ...o };
      for (const k of ["box", "bbox"]) if (o[k]) out[k] = same ? [o[k][0] + dx, o[k][1] + dy, o[k][2] + dx, o[k][3] + dy, ...o[k].slice(4)] : [dx, dy, dx + sw, dy + sh];
      return out;
    });
  };
  return { ...pages[0], markdown: joinMarkdown(order.map((i) => pages[i].markdown), [{ vertical: !(slices[0].vertical ? turned % 180 : !(turned % 180)) }]), lines: order.flatMap((i) => move(pages[i].lines, i)),
    blocks: order.flatMap((i) => move(pages[i].blocks, i)), size: turned % 180 ? [gray.h, gray.w] : [gray.w, gray.h], rotation: turned, skew: 0, timings, slices: slices.length,
    order: [...order], across: !!(slices[0].vertical ? turned % 180 : !(turned % 180)) };
}

// The order in which slices read, given each one's { rotation, lines }: a page scanned upside down starts at its last
// slice. turned is the rotation most of the text needed.
export function sliceOrder(pages) {
  const votes = new Map();
  for (const p of pages) if (p.lines?.length) votes.set(p.rotation || 0, (votes.get(p.rotation || 0) ?? 0) + p.lines.length);
  const turned = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0, order = pages.map((_, i) => i);
  if (turned === 180 || turned === 270) order.reverse();
  return Object.assign(order, { turned });
}
