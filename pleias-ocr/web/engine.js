// The page reader: engine.py's predict_image, from a gray page to markdown and the document JSON. PLAN.md 4.11.
//
//   const ocr = await PleiasOCR.load(base, { log, fetchBytes, nets, budgetMB });
//     base        folder with the .onnx files, rel2_gemb.npy and the configs named in manifest.json
//     log         (text) => void
//     fetchBytes  async (url) => Uint8Array, to add progress or a cache; used for every file, uexc.json included
//     nets        another implementation of nets.d.ts (run/parity.mjs passes onnxruntime); WebGPU by default
//   const r = await ocr.read(gray, { script, handwriting, singleLine, furniture, regions });
//     gray        {w, h, data}, one byte per pixel: (R*9798 + G*19235 + B*3735 + 16384) >> 15
//     script      "auto" or a key of SCRIPT_ALIASES (rec.js)      handwriting, singleLine  "auto", true or false
//     furniture   keep running headers, footers and page numbers in the markdown
//     regions     also report images, signatures and barcodes in doc and blocks; never changes the markdown
//   -> markdown, doc          doc has upstream's keys, coordinates 0..1000 on the page as it came
//      lines                  [{text, conf, box}] in reading order, without those the layout calls noise
//      blocks                 [{label, box}], for an overlay
//      size, rotation         boxes of lines and blocks are pixels of the turned page: gray turned counterclockwise by
//                             rotation degrees, size [w, h]. vertical and skew are always false and 0
//      timings                ms per stage: orient, det (LineNet too), route, rec, math, layout, and total. Downloads
//                             that a stage waits for count. reduced: true when the device could not hold the detector's
//                             second, larger pass, so that small print was read without it, unlike Python
//
// One read at a time. The nets of rare pages (other scripts, handwriting, formulas) are fetched when first needed; if
// that fails, the read rejects with the failed file's error, and the next read tries again.
import { setExceptions } from "./uprops.js";
import { chars, isAlnum, strip } from "./pytext.js";
import { tightenStrip } from "./crops.js";
import { normalizeDark, turnUpright, detectPage, countTextRows, unrotate, argmax, boxKey } from "./det.js";
import { pyRound } from "./imgproc.js";
import { route } from "./route.js";
import { readPage, GROUPS, SCRIPT_ALIASES } from "./rec.js";
import { segmentPage } from "./hw.js";
import { MathReader } from "./math1d.js";
import { assemble } from "./layout.js";
import { toMarkdown } from "./markdown.js";

const CORE = ["orientPage", "orientLine", "det", "routeEnc", "routePage", "rec:base", "rel2"];
const NOISE = 23;                                                          // the layout net's class for specks, which doc leaves out

async function fetchPlain(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

const half = (h) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 31 ? (m ? NaN : s * Infinity) : s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
};
// a matrix saved by NumPy as float32 or float16, as float32
function parseNpy(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = 10 + view.getUint16(8, true);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, at)), type = /'descr': '<f([24])'/.exec(head)?.[1];
  if (!type || !head.includes("'fortran_order': False")) throw new Error("rel2_gemb.npy is not a float16 or float32 matrix");
  const data = bytes.slice(at).buffer;
  return type === "4" ? new Float32Array(data) : Float32Array.from(new Uint16Array(data), half);
}

// round(x, 3) in Python: toFixed is exact too, but takes a tie up where Python takes it to the even digit
const round3 = (x) => (Number.isInteger(x * 16) ? pyRound(x * 1000) / 1000 : +x.toFixed(3));

export class PleiasOCR {
  static async load(base, { log = () => {}, fetchBytes = fetchPlain, nets = null, budgetMB } = {}) {
    const root = String(base).replace(/\/$/, ""), t0 = performance.now();
    const file = (name) => fetchBytes(`${root}/${name}`), parse = (b) => JSON.parse(new TextDecoder().decode(b)), json = async (name) => parse(await file(name));
    const manifest = await json("manifest.json"), c = manifest.configs;
    const configs = Promise.all([json(c.vocabs), json(c.math_vocab), json(c.math_config), json(c.pregate), json(c.accept),
      file(manifest.models.rel2_gemb).then(parseNpy), fetchBytes(new URL("./uexc.json", import.meta.url).href).then(parse)]);
    const own = !nets;
    const ready = (async () => {
      nets ??= await (await import("./nets-gpu.js")).createGpuNets(root, { log, fetchBytes, ...(budgetMB ? { budgetMB } : {}) });
      await Promise.all(CORE.map((n) => nets.ensure(n)));
    })();
    try {
      const [[vocabs, mathVocab, mathConfig, pregate, accept, gemb, exceptions]] = await Promise.all([configs, ready]);
      setExceptions(exceptions);
      log(`ready in ${Math.round(performance.now() - t0)} ms`);
      return new PleiasOCR({ nets, log, cfg: manifest.defaults, vocabs, gemb, mathFiles: [mathVocab, mathConfig, pregate, accept] });
    } catch (e) {
      if (own) ready.catch(() => {}).then(() => nets?.destroy?.());
      throw e;
    }
  }

  constructor({ nets, log, cfg, vocabs, gemb, mathFiles }) {
    Object.assign(this, { nets, log, cfg, vocabs, gemb });
    this.math = new MathReader(nets, ...mathFiles, cfg);
    const readCrops = this.math.readCrops.bind(this.math);                  // called once the pregate has kept a line
    this.math.readCrops = (...a) => { this.fetchSoon(["mathEnc", "mathStep"]); return readCrops(...a); };
  }

  // Starts a download without waiting. An error is left to the call that needs the net, which tries again
  fetchSoon(names) { for (const n of names) this.nets.ensure(n).catch(() => {}); }

  // the recognizers that the routed lines will ask for
  fetchReaders(r, n, { forced, handwriting, hwPage }) {
    const names = new Set();
    for (let i = 0; i < n; i++) {
      const g = forced >= 0 ? forced : argmax(r.script, i * 4, i * 4 + 4);
      names.add(`rec:${GROUPS[g]}`);
      if (g === 0 && handwriting !== false && (handwriting === true || hwPage || r.hand[i] >= 0.5)) names.add("rec:hw_latin");
    }
    this.fetchSoon(names);
  }

  async read(input, { script = "auto", handwriting = "auto", singleLine = "auto", furniture = false, regions = false } = {}) {
    const { nets, cfg } = this, t0 = performance.now(), timings = { orient: 0, det: 0, route: 0, rec: 0, math: 0, layout: 0, total: 0 };
    const timed = async (stage, fn) => { const t = performance.now(); try { return await fn(); } finally { timings[stage] += performance.now() - t; } };
    let detCfg = cfg;
    // the detector, again without its larger pass when the device cannot hold that
    const detecting = (stage, fn) => timed(stage, async () => {
      try { return await fn(detCfg); } catch (e) {
        if (!["tensor-too-large", "out-of-memory"].includes(e?.code) || detCfg.adaptive === false) throw e;
        this.log(`detector: ${e.message}; reading without the larger pass`);
        detCfg = { ...cfg, adaptive: false };
        timings.reduced = true;
        return fn(detCfg);
      }
    });
    const forced = GROUPS.indexOf(SCRIPT_ALIASES[String(script).toLowerCase()] ?? "auto"), opts = { regions };

    // which way up, and where the lines are
    let gray = (cfg.norm_dark_microfilm ?? true) ? await timed("orient", () => normalizeDark(input)) : input;
    const { w, h } = gray, detect = (cache) => detecting("det", (c) => detectPage(nets, gray, c, cache, opts));
    let found = null, isStrip = singleLine === true, orient = null, rotK = 0;
    if (!isStrip && singleLine === "auto" && (cfg.single_line_guard ?? true) && h <= 420 && (w / Math.max(1, h) >= 1.8 || h <= 220)) {
      found = await detect(null);
      isStrip = countTextRows(found.boxes, w) <= 1;
    } else if (!isStrip) {
      const t = await detecting("orient", (c) => turnUpright(nets, gray, c, opts));
      ({ gray, rotK, orient } = t);
      found = await detect(t.cache);
    }
    if (isStrip) found = { boxes: [tightenStrip(gray, [0, 0, w, h])], qmap: new Map(), regs: [] };
    let { boxes } = found;
    const { qmap, regs } = found;

    // script, handwriting and math per line
    let r = await timed("route", () => route(nets, gray, isStrip ? [tightenStrip(gray, boxes[0])] : boxes));
    const { hwPage: pageHand, docMath } = r;
    let nonText = 0;
    if (!isStrip && forced < 0 && r.nonText.includes(1)) {
      const keep = boxes.flatMap((_, i) => (r.nonText[i] ? [] : [i]));
      nonText = boxes.length - keep.length;
      boxes = keep.map((i) => boxes[i]);
      r = { script: Float32Array.from(keep.flatMap((i) => [...r.script.subarray(i * 4, i * 4 + 4)])),
        math: Float32Array.from(keep, (i) => r.math[i]), hand: Float32Array.from(keep, (i) => r.hand[i]) };
    }
    const wantHand = !isStrip && handwriting !== false && (handwriting === true || (pageHand >= (cfg.hwdet_t ?? 0.5) && docMath < 0.5));
    if (wantHand) this.fetchSoon(["linenet"]);
    this.fetchReaders(r, boxes.length, { forced, handwriting, hwPage: wantHand });
    let hw = null;
    if (wantHand) {
      hw = await timed("det", () => segmentPage(nets, gray));
      if (hw?.boxes.length) {
        boxes = hw.boxes;
        r = await timed("route", () => route(nets, gray, boxes));
        this.fetchReaders(r, boxes.length, { forced, handwriting, hwPage: true });
      } else hw = null;
    }

    // Python's boxes are np.float64 when they come from the detector and plain floats otherwise, which changes how a
    // crop's corners are rounded
    const f64 = !isStrip && !hw && boxes.length > 0;
    const got = await timed("rec", () => readPage(nets, this.vocabs, gray, boxes, qmap, r, {
      f64, hwPage: !!hw, hwPoly: hw?.polys, strip: isStrip, script, handwriting, cfg }));
    const lines = [], reuse = new Map(), vertical = cfg.vertical ?? 3;
    for (const i of [...got.out.keys()].sort((a, b) => a - b)) {
      const { text, hw: hand, conf } = got.out.get(i), t = strip(text), [x0, y0, x1, y1] = boxes[i], q = qmap.get(boxKey(boxes[i]));
      if (!t) continue;
      const line = { bbox: boxes[i], quad: q ?? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], text: t, hw: hand, rconf: conf, pm: r.math[i],
        r5: r.math[i] >= 0.5 ? 4 : argmax(r.script, i * 4, i * 4 + 4), emb: got.embs.get(i) ?? null, ...(hw ? { ho: i } : {}) };
      lines.push(line);
      // the layout looks at the box's crop: the recognizer's is that one unless it followed a slanted or vertical line
      const byQuad = (vertical && y1 - y0 > vertical * (x1 - x0)) || (q && Math.abs(q[1][1] - q[0][1]) > 0.5);
      if (!byQuad && got.crops.has(i)) reuse.set(line, got.crops.get(i));
    }

    const nMath = lines.length && handwriting !== true ? await timed("math", () => this.math.apply(gray, lines)) : 0;

    // reading order, tables, document
    let doc, ordered = lines;
    if (isStrip) {
      const box = [0, 0, 1000, 1000], quad = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
      doc = { page: { width: 1000, height: 1000, audit: { rel2_noise_dropped: 0, truncated_maxl: 0 } }, elements: lines.slice(0, 1).map(({ text, hw: hand }) => ({
        id: "e0", type: "paragraph", bbox: box, text, lines: [{ bbox: [...box], quad, text }], ink: hand ? "handwritten" : "printed" })) };
    } else {
      const trace = {};
      const out = await timed("layout", () => assemble(nets, gray, lines, regs, { gemb: this.gemb, cfg, math: this.math, hwPage: !!hw, crops: reuse, f64, trace }));
      doc = out.doc;
      ordered = out.order.filter((i) => trace.cls[i] !== NOISE).map((i) => out.lines[i]);
    }
    const junk = lines.filter(({ text, rconf }) => {
      const c = chars(text);
      return c.length <= 3 && c.filter((x) => isAlnum(x)).length <= c.length >> 1 && rconf < 0.75;
    }).length;
    Object.assign(doc.page.audit, { route_non_text_dropped: nonText, crop_dropped: got.dropped, junk_lines_detected: junk });
    if (orient) {
      doc.page.orient2 = { page_k: orient.pk, page_p: round3(orient.pp), lines: orient.nl, p180_mean: round3(orient.mean), p180_share: round3(orient.share), flip: orient.flip };
    }
    const size = [gray.w, gray.h], blocks = doc.elements.map((e) => ({ label: e.type, box: e.bbox.map((v, i) => v * size[i & 1] / 1000) }));
    if (rotK) {
      unrotate(doc.elements, rotK);
      doc.page.rotation = 90 * rotK;
    }
    doc.page.math_lines = nMath;
    const markdown = toMarkdown(doc, furniture);
    timings.total = performance.now() - t0;
    return { markdown, doc, lines: ordered.map(({ text, rconf, bbox }) => ({ text, conf: rconf, box: bbox })), blocks,
      size, rotation: 90 * rotK, vertical: false, skew: 0, timings };
  }
}
