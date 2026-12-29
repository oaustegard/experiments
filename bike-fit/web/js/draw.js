// The skeleton on the picture, and the picture to share.
import { SIDE, FRONT, judge, show, verdict } from "./advice.js";
import { KINDS } from "./fit.js";

export const DOWN = "#3ddc84", UP = "#4aa8ff", BONE = "#fff", NODE = "#27b7ff";
const FACE = "Barlow Condensed, sans-serif-condensed, Arial Narrow, sans-serif";

/** The square of the picture to show: the rider and most of the bike, never past the edge. */
export function crop(view) {
  const { w, h, r } = view; let cx, cy, s;
  if (r.view === "side") { s = 1950 / r.mmPerPx; cx = r.bb[0] + 60 / r.mmPerPx * r.way; cy = r.bb[1] - 520 / r.mmPerPx; }
  else { const P = Object.values(view.flip.joints).flat(), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys); s = (y1 - y0) * 1.35; cx = (Math.min(...xs) + Math.max(...xs)) / 2; cy = (y0 + y1) / 2; }
  s = Math.min(s, w, h); return { x: Math.max(0, Math.min(w - s, cx - s / 2)), y: Math.max(0, Math.min(h - s, cy - s / 2)), s };
}
function line(x, pts, width, color) { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.lineWidth = width; x.strokeStyle = color; x.stroke(); }
function limb(x, pts, u) { line(x, pts, u * 1.9, "rgba(6,20,30,.55)"); line(x, pts, u, BONE); }
function nodes(x, pts, u) { for (const p of pts) { x.beginPath(); x.arc(p[0], p[1], u * 1.25, 0, 7); x.fillStyle = NODE; x.fill(); x.lineWidth = u * .5; x.strokeStyle = BONE; x.stroke(); } }
function tag(x, text, px, py, size, align = "left") { x.font = `600 ${size}px ${FACE}`; x.textAlign = align; x.textBaseline = "middle"; x.lineJoin = "round"; x.lineWidth = size * .28; x.strokeStyle = "rgba(6,20,30,.8)"; x.strokeText(text, px, py); x.fillStyle = "#fff"; x.fillText(text, px, py); }

/** Draws picture n of a view into the size x size square at (left, top). img: anything drawImage takes, or null for a plain ground. */
export function paint(x, img, view, n, size, { left = 0, top = 0, label = true, from = crop(view), flip = false, least = 0 } = {}) {
  const k = size / from.s, u = size * .0085, J = view.flip.joints, at = (p) => [(p[0] - from.x) * k, (p[1] - from.y) * k], P = (name) => at(J[name][n]);
  x.save(); x.beginPath(); x.rect(left, top, size, size); x.clip(); x.translate(left, top); if (flip) { x.translate(size, 0); x.scale(-1, 1); }
  x.fillStyle = "#1a2422"; x.fillRect(0, 0, size, size); if (img) { const s = (img.width || img.naturalWidth) / view.w; x.drawImage(img, from.x * s, from.y * s, from.s * s, from.s * s, 0, 0, size, size); }
  x.lineCap = x.lineJoin = "round"; let words = null;
  if (view.r.view === "side") {
    const [hip, knee, ankle] = ["hip", "knee", "ankle"].map(P), a = Math.atan2(hip[1] - knee[1], hip[0] - knee[0]), b = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]), turn = ((b - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI, R = size * .062;
    x.beginPath(); x.moveTo(...knee); x.arc(knee[0], knee[1], R, a, a + turn, turn < 0); x.closePath(); x.fillStyle = "rgba(39,183,255,.42)"; x.fill(); x.lineWidth = u * .6; x.strokeStyle = NODE; x.stroke();
    limb(x, ["shoulder", "elbow", "wrist"].map(P), u); limb(x, ["shoulder", "hip", "knee", "ankle"].map(P), u); limb(x, [P("ankle"), P("heel"), P("toe"), P("ankle")], u * .8); nodes(x, ["shoulder", "elbow", "wrist", "hip", "knee", "ankle", "toe"].map(P), u);
    const out = a + turn / 2 + Math.PI; words = [`${Math.round(Math.abs(turn) * 180 / Math.PI)}°`, knee[0] + Math.cos(out) * size * .075, knee[1] + Math.sin(out) * size * .06];
  } else {
    for (const s of ["L", "R"]) { limb(x, ["hip", "knee", "ankle", "toe"].map((p) => P(p + s)), u); nodes(x, ["hip", "knee", "ankle"].map((p) => P(p + s)), u); }
    const turn = view.flip.crank; for (const s of ["L", "R"]) { const K = J["knee" + s]; for (let i = 1; i < K.length; i++) { const c = (turn[i] + (s === "L" ? 180 : 0)) % 360; line(x, [at(K[i - 1]), at(K[i])], u * .75, c < 180 ? DOWN : UP); } }
  }
  x.restore(); if (words && label) { const px = flip ? size - words[1] : words[1]; tag(x, words[0], left + px, top + words[2], Math.max(size * .058, least), "center"); }
}
/** The knee angle on picture n of a side view. */
export function kneeAt(view, n) { const J = view.flip.joints, [a, b, c] = ["hip", "knee", "ankle"].map((p) => J[p][n]), u = Math.atan2(a[1] - b[1], a[0] - b[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]), d = Math.abs(u - v) * 180 / Math.PI; return d > 180 ? 360 - d : d; }

const load = async (view, n) => createImageBitmap(view.flip.pictures[n]);
const day = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
/** A picture of one fit, or of two side by side, 1080 wide, as a PNG blob. */
export async function card(fits) {
  await Promise.all(["600 40px Barlow Condensed", "400 30px Barlow", "600 30px Barlow"].map((f) => document.fonts.load(f))).catch(() => {});
  const two = fits.length === 2, W = 1080, M = 44, pic = two ? (W - 12) / 2 : W, rows = [...SIDE, ...FRONT].filter((q) => fits.every((f) => Number.isFinite((SIDE.includes(q) ? f.side : f.front)?.r.m[q.key]))), RH = 58, H = Math.round(96 + pic + 128 + rows.length * RH + 84);
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H }), x = c.getContext("2d"), text = (s, px, py, font, color, align = "left") => { x.font = font; x.fillStyle = color; x.textAlign = align; x.textBaseline = "middle"; x.fillText(s, px, py); };
  x.fillStyle = "#f4f7f6"; x.fillRect(0, 0, W, H); const ink = "#14201d", soft = "#5a6b66", ok = "#0a7a4b", off = "#b0410c";
  for (const [i, f] of fits.entries()) {
    const v = f.side || f.front, n = v.shots.straight, left = i * (pic + 12), img = await load(v, n); paint(x, img, v, n, pic, { left, top: 96, flip: two && i === 1 && fits[0].side && f.side && fits[0].side.r.way !== f.side.r.way }); img.close?.();
    text(f.label, left + M * .7, 50, `600 50px ${FACE}`, ink); text(day(f.date), left + pic - M * .7, 52, "400 28px Barlow, sans-serif", soft, "right");
    if (f.side) { const m = f.side.r.m, y = 96 + pic + 62, big = `600 ${two ? 60 : 76}px ${FACE}`, w = pic; text("KNEE", left + M * .7, y, `600 30px ${FACE}`, soft); text(`${Math.round(m.kneeMin)}°`, left + w * (two ? .40 : .42), y, big, ink, "center"); text("to", left + w * (two ? .55 : .53), y + 8, `600 34px ${FACE}`, soft, "center"); text(`${Math.round(m.kneeMax)}°`, left + w * (two ? .72 : .65), y, big, ink, "center"); }
  }
  let y = 96 + pic + 128; for (const q of rows) {
    x.fillStyle = "#d5dedb"; x.fillRect(M * .7, y, W - M * 1.4, 2); const val = (f) => (SIDE.includes(q) ? f.side : f.front).r.m[q.key], J = fits.map((f) => judge(q, val(f), f.kind)), col = (j) => (j.state === "in" ? ok : j.state === "out" ? off : ink);
    text(q.name, M * .7, y + RH / 2 + 2, "400 30px Barlow, sans-serif", ink);
    if (two) { text(show(q, J[0].v), W * .60, y + RH / 2 + 2, `600 40px ${FACE}`, col(J[0]), "right"); text("→", W * .66, y + RH / 2, "400 30px Barlow, sans-serif", soft, "center"); text(show(q, J[1].v), W * .80, y + RH / 2 + 2, `600 40px ${FACE}`, col(J[1]), "right"); const d = Math.round(J[1].v) - Math.round(J[0].v); text(d ? (d > 0 ? "+" : "−") + Math.abs(d) : "0", W - M * .7, y + RH / 2 + 2, "600 30px Barlow, sans-serif", soft, "right"); }
    else { text(show(q, J[0].v), W * .66, y + RH / 2 + 2, `600 42px ${FACE}`, col(J[0]), "right"); text(verdict(q, J[0]), W - M * .7, y + RH / 2 + 2, "400 28px Barlow, sans-serif", col(J[0]), "right"); }
    y += RH;
  }
  text(two ? "Green values are in the published range." : KINDS[fits[0].kind], M * .7, H - 42, "400 26px Barlow, sans-serif", soft); text("experiments.austegard.com/bike-fit/web", W - M * .7, H - 42, "400 26px Barlow, sans-serif", soft, "right");
  return new Promise((done) => c.toBlob(done, "image/png"));
}
