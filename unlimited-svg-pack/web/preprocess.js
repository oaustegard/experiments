// Image -> the model's input tensor, as Unlimited-SVG's own code makes it (modeling_unlimitedsvg.py, README):
//
//   ImageOps.pad(flatten_alpha(ImageOps.exif_transpose(img)), (S, S), method=BICUBIC, color=(127, 127, 127))
//   then ToTensor() and Normalize(mean=0.5, std=0.5), i.e. (x / 255 - 0.5) / 0.5, in float32
//
//   const pixels = toPixels(source, 2048);          // Float32Array [3 * S * S], channel-first (c, y, x)
//   const pixels = toPixels(source, 512, { bf16: true });   // the model casts to bfloat16 after normalizing
//
// source: ImageBitmap, canvas, <img>, ImageData, or any { data: RGBA bytes, width, height }. EXIF orientation is
// the decoder's job: createImageBitmap(blob) and <img> apply it by default in current browsers, as
// exif_transpose does. Transparent pixels are composited onto white first, with PIL's integer blend. One
// difference from PIL: a canvas stores colour premultiplied by alpha, so on pixels that are only partly
// transparent the straight colour read back can be a level or two off; opaque and fully transparent pixels are
// exact.
//
// Resizing follows PIL's bicubic resample (support 2, a = -0.5, scaled by the downscale factor so that shrinking
// is antialiased, 8-bit fixed point with 22 fraction bits, horizontal pass then vertical, rounding to uint8 after
// each); the copy below is paddleocr-vl-pack/web/preprocess.js's, which matched PIL bit for bit.

export const GRAY = 127;   // int(0.5 * 255), the pad colour

// Python's round(): half to even.
export function pyRound(x) { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }

// --- PIL bicubic resample (uint8) --------------------------------------------------------------------
const PREC = 22;
function bicubic(x) {
  const a = -0.5;
  x = Math.abs(x);
  if (x < 1) return ((a + 2) * x - (a + 3)) * x * x + 1;
  if (x < 2) return (((x - 5) * x + 8) * x - 4) * a;
  return 0;
}

function coeffs(inSize, outSize) {
  const scale = inSize / outSize;
  const fscale = Math.max(scale, 1);
  const support = 2 * fscale;
  const ksize = Math.ceil(support) * 2 + 1;
  const bounds = new Int32Array(outSize * 2), kk = new Int32Array(outSize * ksize), pre = new Float64Array(ksize);
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale, ss = 1 / fscale;
    let xmin = Math.trunc(center - support + 0.5);
    if (xmin < 0) xmin = 0;
    let xmax = Math.trunc(center + support + 0.5);
    if (xmax > inSize) xmax = inSize;
    xmax -= xmin;
    let ww = 0;
    for (let x = 0; x < xmax; x++) { const w = bicubic((x + xmin - center + 0.5) * ss); pre[x] = w; ww += w; }
    for (let x = 0; x < ksize; x++) {
      const v = x < xmax ? (ww !== 0 ? pre[x] / ww : pre[x]) : 0;
      kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * (1 << PREC)) : Math.trunc(0.5 + v * (1 << PREC));
    }
    bounds[xx * 2] = xmin; bounds[xx * 2 + 1] = xmax;
  }
  return { ksize, bounds, kk };
}

const clip8 = (v) => Math.min(255, Math.max(0, Math.floor(v / (1 << PREC))));   // PIL: clip8_lookups[in >> PRECISION_BITS]

// One horizontal pass: rows [first, first + rows) of src (width sw) -> [rows, ow, 3]
function passH(src, sw, first, rows, H, ow) {
  const out = new Uint8Array(rows * ow * 3);
  for (let y = 0; y < rows; y++) {
    const ro = (y + first) * sw * 3;
    for (let xx = 0; xx < ow; xx++) {
      const xmin = H.bounds[xx * 2], xmax = H.bounds[xx * 2 + 1], ko = xx * H.ksize;
      let s0 = 1 << (PREC - 1), s1 = s0, s2 = s0;
      for (let x = 0; x < xmax; x++) {
        const k = H.kk[ko + x], p = ro + (x + xmin) * 3;
        s0 += src[p] * k; s1 += src[p + 1] * k; s2 += src[p + 2] * k;
      }
      const o = (y * ow + xx) * 3;
      out[o] = clip8(s0); out[o + 1] = clip8(s1); out[o + 2] = clip8(s2);
    }
  }
  return out;
}
// One vertical pass: src (width sw, whose first row is source row y0) -> [oh, sw, 3]
function passV(src, sw, y0, Vc, oh) {
  const out = new Uint8Array(oh * sw * 3);
  for (let yy = 0; yy < oh; yy++) {
    const ymin = Vc.bounds[yy * 2] - y0, ymax = Vc.bounds[yy * 2 + 1], ko = yy * Vc.ksize;
    for (let xx = 0; xx < sw; xx++) {
      let s0 = 1 << (PREC - 1), s1 = s0, s2 = s0;
      for (let y = 0; y < ymax; y++) {
        const k = Vc.kk[ko + y], p = ((y + ymin) * sw + xx) * 3;
        s0 += src[p] * k; s1 += src[p + 1] * k; s2 += src[p + 2] * k;
      }
      const o = (yy * sw + xx) * 3;
      out[o] = clip8(s0); out[o + 1] = clip8(s1); out[o + 2] = clip8(s2);
    }
  }
  return out;
}

// rgb: Uint8Array [h, w, 3] -> Uint8Array [oh, ow, 3]. Pass order as Pillow's ImagingResampleInner: horizontal first,
// unless the height shrinks by more than twice what the width does (then vertical first, to make the other pass cheaper);
// each pass rounds to uint8.
export function resizeBicubic(rgb, w, h, ow, oh) {
  if (ow === w && oh === h) return rgb;
  const horizontalFirst = !((h - oh) > 0 && (h - oh) > (w - ow) * 2);
  const H = ow !== w ? coeffs(w, ow) : null, Vc = oh !== h ? coeffs(h, oh) : null;
  if (!horizontalFirst) return H ? passH(passV(rgb, w, 0, Vc, oh), w, 0, oh, H, ow) : passV(rgb, w, 0, Vc, oh);
  if (!H) return passV(rgb, w, 0, Vc, oh);
  // the horizontal pass only needs the source rows the vertical pass will read
  const yfirst = Vc ? Vc.bounds[0] : 0, ylast = Vc ? Vc.bounds[oh * 2 - 2] + Vc.bounds[oh * 2 - 1] : h;
  const tmp = passH(rgb, w, yfirst, ylast - yfirst, H, ow);
  return Vc ? passV(tmp, ow, yfirst, Vc, oh) : tmp;
}

// --- flatten_alpha, ImageOps.contain / pad ------------------------------------------------------------
// white.paste(rgba, mask=alpha): PIL blends with DIV255(white * (255 - a) + c * a), DIV255(v) = ((v + 128) + ((v + 128) >> 8)) >> 8.
// rgba: Uint8Array | Uint8ClampedArray [h, w, 4] -> Uint8Array [h, w, 3]
export function flattenAlpha(rgba, w, h) {
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0, n = w * h * 4; i < n; i += 4, j += 3) {
    const a = rgba[i + 3];
    if (a === 255) { rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2]; continue; }
    const wa = 255 * (255 - a) + 128;
    for (let c = 0; c < 3; c++) { const t = wa + rgba[i + c] * a; rgb[j + c] = (t + (t >> 8)) >> 8; }
  }
  return rgb;
}

// ImageOps.contain's target size: [new width, new height], same float arithmetic and rounding as Python.
export function containSize(w, h, S) {
  const im = w / h;   // dest_ratio is 1
  if (im !== 1) {
    if (im > 1) { const nh = pyRound(h / w * S); return [S, nh]; }
    const nw = pyRound(w / h * S);
    return [nw, S];
  }
  return [S, S];
}

// ImageOps.pad(image, (S, S), BICUBIC, color=(127, 127, 127)), centred; rgb: Uint8Array [h, w, 3] -> Uint8Array [S, S, 3]
export function padRGB(rgb, w, h, S) {
  const [nw, nh] = containSize(w, h, S);
  const gray = () => new Uint8Array(S * S * 3).fill(GRAY);
  if (nw < 1 || nh < 1) return gray();   // PIL: an image more than 2 S times wider than tall contains to zero rows, and the pad stays gray
  const r = resizeBicubic(rgb, w, h, nw, nh);
  if (nw === S && nh === S) return r;
  const out = gray();
  if (nw !== S) {
    const x = pyRound((S - nw) * 0.5);
    for (let y = 0; y < nh; y++) out.set(r.subarray(y * nw * 3, (y + 1) * nw * 3), (y * S + x) * 3);
  } else {
    const y = pyRound((S - nh) * 0.5);
    out.set(r, y * S * 3);
  }
  return out;
}

// --- normalize -----------------------------------------------------------------------------------------
// torch: ToTensor divides by 255 in float32, Normalize subtracts the mean and divides by the std, each rounded to
// float32 (x / 0.5 is exact). bf16: round to bfloat16, nearest even, as .to(torch.bfloat16) does.
export function bf16Round(x) {
  const f = new Float32Array([x]), u = new Uint32Array(f.buffer);
  if (!Number.isFinite(x)) return x;
  u[0] = (u[0] + 0x7fff + ((u[0] >>> 16) & 1)) & 0xffff0000;
  return f[0];
}
export function normalizeLUT(bf16 = false) {
  return Float32Array.from({ length: 256 }, (_, v) => {
    const x = Math.fround(Math.fround(Math.fround(v / 255) - 0.5) / 0.5);
    return bf16 ? bf16Round(x) : x;
  });
}

// rgb: Uint8Array [S, S, 3] -> Float32Array [3, S, S]
export function normalizeCHW(rgb, S, bf16 = false) {
  const lut = normalizeLUT(bf16), n = S * S, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { const j = i * 3; out[i] = lut[rgb[j]]; out[n + i] = lut[rgb[j + 1]]; out[2 * n + i] = lut[rgb[j + 2]]; }
  return out;
}

// RGBA bytes [h, w, 4] -> Float32Array [3, S, S]. Pure (no DOM), so Node can run it.
export function pixelsFromRGBA(rgba, w, h, S, opts = {}) {
  return normalizeCHW(padRGB(flattenAlpha(rgba, w, h), w, h, S), S, !!opts.bf16);
}

// --- sources -------------------------------------------------------------------------------------------
export function rgbaOf(source) {
  if (source && source.data && source.width > 0 && source.height > 0 && typeof source.getContext !== "function")
    return { data: source.data, width: source.width, height: source.height };   // ImageData or look-alike
  const w = source.naturalWidth || source.videoWidth || source.width, h = source.naturalHeight || source.videoHeight || source.height;
  if (!(w > 0 && h > 0)) throw new Error("preprocess: the image has no size");
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0);
  const d = ctx.getImageData(0, 0, w, h);
  return { data: d.data, width: w, height: h };
}

export function toPixels(source, S, opts = {}) {
  const { data, width, height } = rgbaOf(source);
  return pixelsFromRGBA(data, width, height, S, opts);
}
