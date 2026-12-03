// Image -> resized patch rows, as PaddleOCRVLImageProcessor (PIL backend) makes them.
//
//   const pre = preprocess(rgb, width, height, { task: "ocr" });   // rgb: Uint8Array of width * height * 3
//   pre.gh, pre.gw      patch grid (14 px patches); the decoder sees gh/2 x gw/2 image tokens
//   pre.pixels          Float32Array [gh * gw, 592]: normalized pixels in conv-weight order (c, ky, kx), 4 zeros of padding
//
// smart_resize rounds each side to a multiple of 28 and scales the image into [min_pixels, max_pixels] (the model
// card uses max 1280 * 28 * 28, and 2048 * 28 * 28 for spotting). Resizing follows PIL's bicubic resample (support 2,
// a = -0.5, antialiased when shrinking, 8-bit fixed point with 22 fraction bits, horizontal pass then vertical,
// rounding to uint8 after each); the copy below is docling-v2-pack/web/preprocess.js's, which matched PIL bit for bit.

export const PATCH = 14, MERGE = 2, KPAD = 592;

export function smartResize(height, width, factor = 28, minPixels = 112896, maxPixels = 1003520) {
  if (height < factor) { width = Math.round((width * factor) / height); height = factor; }
  if (width < factor) { height = Math.round((height * factor) / width); width = factor; }
  let h = pyRound(height / factor) * factor, w = pyRound(width / factor) * factor;
  if (h * w > maxPixels) {
    const beta = Math.sqrt((height * width) / maxPixels);
    h = Math.max(factor, Math.floor(height / beta / factor) * factor);
    w = Math.max(factor, Math.floor(width / beta / factor) * factor);
  } else if (h * w < minPixels) {
    const beta = Math.sqrt(minPixels / (height * width));
    h = Math.ceil(height * beta / factor) * factor;
    w = Math.ceil(width * beta / factor) * factor;
  }
  return [h, w];
}
// Python's round(): half to even.
function pyRound(x) { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }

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

// rgb: Uint8Array [h, w, 3] -> Uint8Array [oh, ow, 3]
export function resizeBicubic(rgb, w, h, ow, oh) {
  if (ow === w && oh === h) return rgb.slice();
  const H = coeffs(w, ow), Vc = coeffs(h, oh);
  const yfirst = Vc.bounds[0], ylast = Vc.bounds[oh * 2 - 2] + Vc.bounds[oh * 2 - 1];
  let src = rgb, sw = w, sh = h, y0 = 0;
  if (ow !== w) {
    const rows = ylast - yfirst, tmp = new Uint8Array(rows * ow * 3);
    for (let y = 0; y < rows; y++) {
      const ro = (y + yfirst) * w * 3;
      for (let xx = 0; xx < ow; xx++) {
        const xmin = H.bounds[xx * 2], xmax = H.bounds[xx * 2 + 1], ko = xx * H.ksize;
        let s0 = 1 << (PREC - 1), s1 = s0, s2 = s0;
        for (let x = 0; x < xmax; x++) {
          const k = H.kk[ko + x], p = ro + (x + xmin) * 3;
          s0 += rgb[p] * k; s1 += rgb[p + 1] * k; s2 += rgb[p + 2] * k;
        }
        const o = (y * ow + xx) * 3;
        tmp[o] = clip8(s0); tmp[o + 1] = clip8(s1); tmp[o + 2] = clip8(s2);
      }
    }
    src = tmp; sw = ow; sh = rows; y0 = yfirst;
  }
  if (oh === h && ow !== w) return src;
  const out = new Uint8Array(oh * ow * 3);
  for (let yy = 0; yy < oh; yy++) {
    const ymin = Vc.bounds[yy * 2] - y0, ymax = Vc.bounds[yy * 2 + 1], ko = yy * Vc.ksize;
    for (let xx = 0; xx < ow; xx++) {
      let s0 = 1 << (PREC - 1), s1 = s0, s2 = s0;
      for (let y = 0; y < ymax; y++) {
        const k = Vc.kk[ko + y], p = ((y + ymin) * sw + xx) * 3;
        s0 += src[p] * k; s1 += src[p + 1] * k; s2 += src[p + 2] * k;
      }
      const o = (yy * ow + xx) * 3;
      out[o] = clip8(s0); out[o + 1] = clip8(s1); out[o + 2] = clip8(s2);
    }
  }
  return out;
}

// --- patches -----------------------------------------------------------------------------------------
export function preprocess(rgb, width, height, opts = {}) {
  const maxPixels = opts.maxPixels ?? (opts.task === "spotting" ? 2048 : 1280) * 28 * 28, minPixels = opts.minPixels ?? 112896;
  const [rh, rw] = smartResize(height, width, PATCH * MERGE, minPixels, maxPixels);
  const img = resizeBicubic(rgb, width, height, rw, rh);
  const gh = rh / PATCH, gw = rw / PATCH, pp = PATCH * PATCH;
  // the processor rescales (x / 255, rounded to float32) then normalizes ((x - 0.5) / 0.5) in float32
  const lut = Float32Array.from({ length: 256 }, (_, v) => Math.fround(Math.fround(Math.fround(v / 255) - 0.5) / 0.5));
  const pixels = new Float32Array(gh * gw * KPAD);
  for (let py = 0; py < gh; py++) for (let px = 0; px < gw; px++) {
    const o = (py * gw + px) * KPAD;
    for (let c = 0; c < 3; c++) for (let ky = 0; ky < PATCH; ky++) {
      const row = ((py * PATCH + ky) * rw + px * PATCH) * 3 + c, oo = o + c * pp + ky * PATCH;
      for (let kx = 0; kx < PATCH; kx++) pixels[oo + kx] = lut[img[row + kx * 3]];
    }
  }
  return { gh, gw, width: rw, height: rh, pixels, resized: img };
}
