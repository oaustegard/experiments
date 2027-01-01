// The church and the organ as a list of primitives for the ray tracer, plus a bounding-volume tree over them.
// Metres; x across the nave, y up, z along it. The organ stands on a gallery against the west wall (z = 0) and
// faces +z; the rose window is in the east wall (z = 44). The building's shell itself (floor, walls with arches,
// vault) is intersected analytically in the shader and is not in this list.
import { PIPES, PIPES_OF, STOPS, STOP, RANGE } from "./stops.js";

export const KIND = { BOX: 0, CONE: 1, SPHERE: 2, PLATE: 3, ROD: 4, PIPE: 5 };
export const MAT = { STONE: 0, FLOOR: 1, PLASTER: 2, WALNUT: 3, TIN: 4, LEAD: 5, OAK: 6, GOLD: 7, BRASS: 8, PORCELAIN: 9, EBONY: 10, BONE: 11, WAX: 12, VOID: 13, CARVING: 14, IRON: 15, PEW: 16, PAPER: 17, COPPER: 18 };
export const LAYER = { ROSE: 0, LANCET0: 1, LANCET1: 2, SHADE0: 3, SHADE1: 4, RAVEN: 5, CROWN: 6, WING: 7, STAR: 8, KNOBS: 9, PAGE: 10 };
// What a pixel belongs to, for the live part of the picture: a sounding pipe, a key, a drawknob.
export const TAG = { NONE: 0, PIPE: 1, KEY: 2, KNOB: 3 };

const G = 4.2;                                               // gallery floor
const seeded = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);

// down = true builds the same scene with every key pressed and every drawknob pulled. The page path-traces both
// and shows, key by key and knob by knob, whichever one is true at that moment.
export function buildScene(down = false) {
  const prims = [], candles = [], inner = [[], [], []], rnd = seeded(2026);
  const add = (kind, mat, a, ra, b, rb, c = [0, 0, 0], tag = 0, id = 0, layer = 0) => prims.push({ kind, mat, a, ra, b, rb, c, tag, id, layer });
  const box = (mat, x0, y0, z0, x1, y1, z1, o = {}) => {
    const yaw = o.yaw || 0;
    add(KIND.BOX, mat, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], Math.cos(yaw), [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2], Math.sin(yaw), [0, 0, 0], o.tag || 0, o.id || 0);
  };
  const cone = (mat, x, z, y0, y1, r0, r1, o = {}) => add(KIND.CONE, mat, [x, y0, z], r0, [x, y1, z], r1, [0, 0, 0], o.tag || 0, o.id || 0);
  const rod = (mat, a, b, r, o = {}) => add(KIND.ROD, mat, a, r, b, r, [0, 0, 0], o.tag || 0, o.id || 0, o.layer || 0);
  const ball = (mat, p, r) => add(KIND.SPHERE, mat, p, r, p, r);
  const plate = (layer, c, halfRight, halfUp, mat = MAT.CARVING) => add(KIND.PLATE, mat, c, 0, halfRight, 0, halfUp, 0, 0, layer);
  const turned = (mat, x, z, y, profile) => { for (let i = 0; i + 1 < profile.length; i++) if (profile[i][0] !== profile[i + 1][0]) cone(mat, x, z, y + profile[i][0], y + profile[i + 1][0], profile[i][1], profile[i + 1][1]); };
  const candle = (x, y, z, h = 0.2, power = 1, r = 0.014) => { cone(MAT.WAX, x, z, y, y + h, r, r * 0.92); candles.push([x, y + h + 0.032, z, power]); };

  // ---- pipes -------------------------------------------------------------------------------------------------
  const placed = new Set();
  const diam = (feet8, family) => {                           // Normalmensur: 155 mm at 8', halving on the 17th pipe
    const d = 0.155 * 2 ** (Math.log2(feet8 / 8) * 12 / 16);
    return d * ({ stopped: 1.08, chimney: 0.95, quintadena: 0.72, taper: 0.92, trumpet: 0.82, posaune: 0.8, krummhorn: 0.34 }[family] || 1);
  };
  // One pipe: a conical foot, then the body with its mouth on the side 'front'. flag 1 = facade pipe with gilded lips
  const pipe = (i, x, z, yFoot, footLen, bodyLen, r, front, mat, facade = 0, r1 = r) => {
    const tag = i >= 0 ? TAG.PIPE : 0, id = Math.max(i, 0), y = yFoot + footLen;
    add(KIND.PIPE, mat, [x, yFoot, z], r * 0.26, [x, y, z], r, [front[0], -1, front[1]], tag, id, facade);
    add(KIND.PIPE, mat, [x, y, z], r, [x, y + bodyLen, z], r1, [front[0], 1, front[1]], tag, id, facade);
    if (i >= 0) placed.add(i);
  };
  const len = (p) => 343 / (2 * p.freq);                      // open pipe: half a wavelength
  const pid = (stop, key) => PIPES_OF[stop][key]?.[0] ?? -1;

  // A half-round tower of facade pipes with turned mouldings below and above. Returns its outer radius.
  const tower = (cx, cz, y0, y1, ids, minR, o = {}) => {
    const n = ids.length, rs = ids.map((i) => Math.max(minR, diam(8 * 65.4 / PIPES[i].freq) / 2));
    const arc = Math.PI * (o.arc || 0.93), R = rs.reduce((s, r) => s + 2.1 * r, 0) / arc, out = R + Math.max(...rs) + 0.05;
    let ang = -arc / 2;
    ids.forEach((i, k) => {
      const half = (1.05 * rs[k]) / R; ang += half;
      const d = [Math.sin(ang), Math.cos(ang)], t = Math.abs(k - (n - 1) / 2) / ((n - 1) / 2);
      const foot = (o.foot || 0.4) * (1 + 0.5 * (o.vee ? t : 1 - t)), L = Math.min(len(PIPES[i]), y1 - y0 - foot + 0.1);
      pipe(i, cx + d[0] * R, cz + d[1] * R, y0, foot, Math.max(L, (y1 - y0 - foot) * 0.86 - 0.12 * t), rs[k], d, MAT.TIN, 1);
      ang += half;
    });
    const q = out;
    turned(MAT.WALNUT, cx, cz, y0, [[-0.62, q * 0.12], [-0.5, q * 0.3], [-0.34, q * 0.72], [-0.24, q * 0.86]]);
    turned(MAT.GOLD, cx, cz, y0, [[-0.66, 0.015], [-0.62, q * 0.14]]);
    turned(MAT.WALNUT, cx, cz, y0, [[-0.2, q * 0.98], [-0.13, q * 1.06], [-0.06, q * 1.06], [0, q * 1.0]]);
    cone(MAT.GOLD, cx, cz, y0 - 0.24, y0 - 0.2, q * 0.9, q * 0.96);
    turned(MAT.WALNUT, cx, cz, y1, [[0, q * 1.0], [0.1, q * 1.02], [0.14, q * 1.14], [0.2, q * 1.18], [0.24, q * 1.24], [0.3, q * 1.24]]);
    cone(MAT.GOLD, cx, cz, y1 + 0.1, y1 + 0.13, q * 1.05, q * 1.1); cone(MAT.GOLD, cx, cz, y1 + 0.3, y1 + 0.33, q * 1.18, q * 1.1);
    const w = q * 0.56, h = (o.shade || 0.42);
    for (const s of [-1, 0, 1]) {                             // carved fringe in front of the pipe tops
      const a = s * 1.02, r = q * 0.98;
      plate(s ? LAYER.SHADE0 : LAYER.SHADE1, [cx + Math.sin(a) * r, y1 - h * 0.5, cz + Math.cos(a) * r], [Math.cos(a) * w, 0, -Math.sin(a) * w], [0, h * 0.5, 0]);
    }
    return q;
  };
  // A flat field of facade pipes between x0 and x1, largest at the 'big' end
  const flat = (x0, x1, z, y0, y1, ids, big, o = {}) => {
    const n = ids.length, w = (x1 - x0) / n;
    ids.forEach((i, k) => {
      const u = (k + 0.5) / n, x = big < 0 ? x0 + (x1 - x0) * u : x1 - (x1 - x0) * u, r = w * 0.5 * (1.0 - 0.22 * u) * 0.94;
      const foot = (y1 - y0) * (0.2 + 0.16 * u), top = (y1 - y0) * (0.97 - 0.25 * u * (o.slope ?? 1));
      pipe(i, x, z, y0, foot, top - foot, r, [0, 1], MAT.TIN, 1);
    });
    const h = (y1 - y0) * (o.shade || 0.3);
    plate(o.layer ?? LAYER.SHADE0, [(x0 + x1) / 2, y1 - h / 2, z + 0.075], [(x1 - x0) / 2 + 0.01, 0, 0], [0, h / 2, 0]);
  };
  const cornice = (x0, x1, z0, z1, y, k = 1) => {             // a moulding in three steps with a gilded fillet
    box(MAT.WALNUT, x0 - 0.02 * k, y, z0, x1 + 0.02 * k, y + 0.07 * k, z1 + 0.03 * k);
    box(MAT.GOLD, x0 - 0.035 * k, y + 0.07 * k, z0, x1 + 0.035 * k, y + 0.085 * k, z1 + 0.045 * k);
    box(MAT.WALNUT, x0 - 0.06 * k, y + 0.085 * k, z0, x1 + 0.06 * k, y + 0.15 * k, z1 + 0.075 * k);
    box(MAT.WALNUT, x0 - 0.09 * k, y + 0.15 * k, z0, x1 + 0.09 * k, y + 0.19 * k, z1 + 0.105 * k);
  };
  const post = (x, z, y0, y1, w = 0.045) => {
    box(MAT.WALNUT, x - w, y0, z - 0.1, x + w, y1, z + 0.05);
    box(MAT.GOLD, x - w * 0.35, y0 + 0.1, z + 0.05, x + w * 0.35, y1 - 0.14, z + 0.058);
    box(MAT.GOLD, x - w * 1.25, y1 - 0.1, z - 0.1, x + w * 1.25, y1 - 0.05, z + 0.065);
  };

  const fz = 2.05;                                            // plane of the case front
  // Lower case with panels
  box(MAT.WALNUT, -2.12, G, 0.35, 2.12, 6.42, fz - 0.06);
  for (const s of [-1, 1]) for (const [a, b] of [[1.2, 1.58], [1.68, 2.06]]) for (const [c, d] of [[4.45, 5.3], [5.42, 6.3]]) {
    box(MAT.WALNUT, s * a, c, fz - 0.07, s * b, d, fz - 0.03); box(MAT.GOLD, s * (a + 0.045), c + 0.045, fz - 0.05, s * (b - 0.045), d - 0.045, fz - 0.026); box(MAT.WALNUT, s * (a + 0.06), c + 0.06, fz - 0.05, s * (b - 0.06), d - 0.06, fz - 0.018);
  }
  cornice(-2.14, 2.14, 0.35, fz - 0.04, 6.4, 1.1);
  // Case walls, roof and floors; the front stays open between the pipes so that light comes out
  for (const s of [-1, 1]) { box(MAT.WALNUT, s * 2.1, 6.6, 0.35, s * 2.14, 10.2, fz - 0.1); box(MAT.WALNUT, s * 1.56, 10.4, 0.35, s * 1.6, 12.75, fz - 0.1); }
  box(MAT.WALNUT, -2.14, 6.6, 0.3, 2.14, 12.8, 0.36);
  cornice(-2.14, 2.14, 0.35, fz - 0.04, 10.16, 1.15); cornice(-1.6, 1.6, 0.35, fz - 0.04, 12.72, 1.1);

  // Hauptwerk front: centre tower, two storeys of flats, side towers. Principal 8' stands here.
  const H = (k) => pid("hw-princ8", k);
  const q0 = tower(0, fz - 0.12, 6.78, 9.82, [42, 40, 38, 36, 37, 39, 41].map(H), 0, { foot: 0.42 });
  const q1 = 0.34;
  for (const s of [-1, 1]) {
    tower(s * 1.78, fz - 0.12, 6.72, 9.3, (s < 0 ? [51, 47, 43, 45, 49] : [50, 46, 44, 48, 52]).map(H), 0.052, { foot: 0.36, vee: 1, shade: 0.34 });
    const a = q0 + 0.06, b = 1.78 - q1 - 0.03, lo = [], hi = [];
    for (let k = 0; k < 9; k++) { lo.push(H(53 + 2 * k + (s > 0 ? 1 : 0))); hi.push(H(71 + 2 * k + (s > 0 ? 1 : 0))); }
    flat(s < 0 ? -b : a, s < 0 ? -a : b, fz - 0.04, 6.66, 8.14, lo, -s, { layer: LAYER.SHADE0 });
    box(MAT.WALNUT, s * a, 8.14, fz - 0.2, s * b, 8.24, fz + 0.03); box(MAT.GOLD, s * a, 8.17, fz, s * b, 8.2, fz + 0.045);
    flat(s < 0 ? -b : a, s < 0 ? -a : b, fz - 0.04, 8.24, 9.5, hi, s, { layer: LAYER.SHADE0, shade: 0.34 });
    box(MAT.WALNUT, s * a, 9.5, fz - 0.2, s * b, 10.16, fz - 0.02);
    plate(LAYER.SHADE1, [s * (a + b) / 2, 9.84, fz + 0.01], [(b - a) / 2 - 0.02, 0, 0], [0, 0.26, 0]);
    post(s * (a - 0.03), fz, 6.6, 10.16); post(s * (b + 0.03), fz, 6.6, 10.16);
  }
  // Oberwerk front: Principal 4'
  const O = (k) => pid("ow-princ4", k);
  const q2 = tower(0, fz - 0.14, 10.86, 12.5, [44, 40, 36, 38, 42].map(O), 0.045, { foot: 0.3, shade: 0.28 });
  for (const s of [-1, 1]) {
    tower(s * 1.3, fz - 0.14, 10.86, 12.3, (s < 0 ? [53, 45, 37, 41, 49] : [51, 43, 39, 47, 55]).map(O), 0.036, { foot: 0.26, vee: 1, shade: 0.26 });
    const a = q2 + 0.05, b = 1.3 - 0.25, ids = []; for (let k = 0; k < 8; k++) ids.push(O(56 + 2 * k + (s > 0 ? 1 : 0)));
    flat(s < 0 ? -b : a, s < 0 ? -a : b, fz - 0.06, 10.52, 12.6, ids, -s, { shade: 0.26, layer: LAYER.SHADE1 });
    post(s * (a - 0.02), fz - 0.02, 10.4, 12.72, 0.03); post(s * (b + 0.02), fz - 0.02, 10.4, 12.72, 0.03);
  }
  // Pedal towers: the 16' Principalbass, C side left, C sharp side right
  const P = (k) => pid("pd-princ16", k);
  for (const s of [-1, 1]) {
    const cx = s * 3.3, ids = (s < 0 ? [46, 42, 38, 36, 40, 44, 48] : [47, 43, 39, 37, 41, 45, 49]).map(P);
    box(MAT.WALNUT, cx - 0.62, G, 0.4, cx + 0.62, 6.0, 1.75);
    for (const [c, d] of [[4.42, 5.15], [5.25, 5.85]]) { box(MAT.GOLD, cx - 0.4, c, 1.74, cx + 0.4, d, 1.765); box(MAT.WALNUT, cx - 0.38, c + 0.02, 1.74, cx + 0.38, d - 0.02, 1.78); }
    cornice(cx - 0.64, cx + 0.64, 0.4, 1.72, 5.98);
    const q = tower(cx, fz - 0.42, 6.5, 12.3, ids, 0, { foot: 0.66, shade: 0.7 });
    box(MAT.WALNUT, cx - q * 1.02, 6.2, 0.36, cx - q * 0.97, 12.4, 1.55); box(MAT.WALNUT, cx + q * 0.97, 6.2, 0.36, cx + q * 1.02, 12.4, 1.55);
    box(MAT.WALNUT, cx - q, 6.2, 0.3, cx + q, 12.5, 0.36); cornice(cx - q, cx + q, 0.36, 1.5, 12.3);
    plate(LAYER.WING, [s * (3.3 + q * 1.02 + 0.3), 9.6, 1.45], [s * 0.34, 0, 0], [0, 2.1, 0]);
    plate(LAYER.RAVEN, [cx, 13.42, fz - 0.42 + 0.1], [-s * 0.95, 0, 0.12], [0, 0.82, 0]);
    cone(MAT.WALNUT, cx, fz - 0.42, 12.62, 12.72, 0.42, 0.3);
    // Linking field between tower and Hauptwerk, with silent pipes as many old cases have
    const a = 2.16, b = 3.3 - q * 1.05;
    if (b - a > 0.12) { flat(s < 0 ? -b : a, s < 0 ? -a : b, fz - 0.3, 6.7, 8.7, [-1, -1, -1, -1], s, { shade: 0.24 }); box(MAT.WALNUT, s * a, G, 0.9, s * b, 6.7, fz - 0.25); box(MAT.WALNUT, s * a, 8.7, 0.9, s * b, 8.85, fz - 0.2); plate(LAYER.WING, [s * (2.16 + 0.17), 9.55, fz - 0.24], [s * 0.19, 0, 0], [0, 0.8, 0]); }
  }
  for (const s of [-1, 1]) { plate(LAYER.WING, [s * 1.98, 11.55, fz - 0.16], [s * 0.34, 0, 0], [0, 1.1, 0]); plate(LAYER.CROWN, [s * 1.3, 13.0, fz - 0.05], [0.42, 0, 0], [0, 0.24, 0]); }
  plate(LAYER.CROWN, [0, 13.42, fz + 0.02], [0.95, 0, 0], [0, 0.56, 0]);

  // Ranks inside the case, on their windchests: one row per rank, big pipes outside, small ones in the middle
  const TOP = { stopped: 0.5, chimney: 0.52, quintadena: 0.5, principal: 1, taper: 0.97, trumpet: 0.95, posaune: 0.9, krummhorn: 0.48 };
  const matOf = { stopped: MAT.OAK, chimney: MAT.LEAD, quintadena: MAT.LEAD, principal: MAT.TIN, taper: MAT.LEAD, trumpet: MAT.TIN, posaune: MAT.OAK, krummhorn: MAT.BRASS };
  const chest = (div, cx, halfW, y, z0, z1, room, keyFilter) => {
    const rows = []; for (const st of STOPS) if (st.div === div && st.ranks.length) { const n = PIPES_OF[st.id][RANGE[div][0]].length; for (let r = 0; r < n; r++) rows.push([st, r]); }
    rows.sort((a, b) => (PIPES[PIPES_OF[b[0].id][36][b[1]]].feet * TOP[b[0].family]) - (PIPES[PIPES_OF[a[0].id][36][a[1]]].feet * TOP[a[0].family]));
    const keys = []; for (let k = RANGE[div][0]; k <= RANGE[div][1]; k++) if (!keyFilter || keyFilter(k)) keys.push(k);
    rows.forEach(([st, r], ri) => {
      const zr = z0 + (z1 - z0) * (ri + 0.5) / rows.length;
      keys.forEach((k, ki) => {
        const i = PIPES_OF[st.id][k][r]; if (placed.has(i)) return;
        const p = PIPES[i], side = keyFilter ? 0 : ki % 2 ? 1 : -1, u = ki / (keys.length - 1);
        const x = keyFilter ? cx + (u * 2 - 1) * halfW * 0.92 * Math.sign(-cx) : cx + side * halfW * (1 - 0.97 * u ** 0.72);
        const rad = Math.min(Math.max(diam(8 * 65.4 / p.freq, st.family) / 2 * 0.72, 0.0045), 0.082), foot = 0.2, L = Math.min(len(p) * TOP[st.family], room - foot);
        const zz = zr + (rad > 0.03 ? ((ki >> 1) % 2 ? 0.022 : -0.022) : 0);
        const reed = st.family === "trumpet" || st.family === "posaune";
        if (st.family === "stopped" && p.freq < 300) { pipe(i, x, zz, y, foot * 0.6, L, rad, [0, 1], MAT.OAK); }
        else pipe(i, x, zz, y, foot, L, reed ? rad * 0.4 : rad, [0, 1], matOf[st.family], 0, reed ? rad * 1.15 : st.family === "taper" ? rad * 0.6 : rad);
      });
    });
    box(MAT.OAK, cx - halfW - 0.05, y - 0.1, z0 - 0.05, cx + halfW + 0.05, y - 0.005, z1 + 0.05);
  };
  chest(1, 0, 1.98, 6.72, 0.46, 1.72, 3.3);
  chest(2, 0, 1.46, 10.5, 0.46, 1.66, 2.15);
  chest(0, -3.3, 0.55, 6.5, 0.45, 1.2, 5.6, (k) => k % 2 === 0); chest(0, 3.3, 0.55, 6.5, 0.45, 1.2, 5.6, (k) => k % 2 === 1);
  for (const x of [-1.5, -0.5, 0.5, 1.5]) { inner[0].push([x, 7.0, 1.79, 1]); inner[0].push([x * 0.8, 9.3, 1.74, 1]); }
  for (const x of [-1.1, 0, 1.1]) { inner[1].push([x, 10.75, 1.72, 1]); inner[1].push([x * 0.8, 12.3, 1.7, 0.8]); }
  for (const s of [-1, 1]) for (const y of [6.9, 9.3, 11.9]) inner[2].push([s * 3.3, y, 1.38, 1.2]);

  // ---- console ------------------------------------------------------------------------------------------------
  const cz = fz - 0.06, W = 0.0235;
  box(MAT.WALNUT, -0.56, 4.84, cz, 0.56, 4.93, cz + 0.52); box(MAT.GOLD, -0.57, 4.862, cz, 0.57, 4.87, cz + 0.526);
  for (const s of [-1, 1]) { box(MAT.WALNUT, s * 0.4, 4.93, cz, s * 0.47, 5.075, cz + 0.5); box(MAT.WALNUT, s * 0.5, G, cz + 0.02, s * 0.56, 4.84, cz + 0.48); }
  box(MAT.VOID, -0.4, 5.1, cz - 0.01, 0.4, 5.17, cz + 0.012); box(MAT.WALNUT, -0.47, 5.165, cz, 0.47, 5.215, cz + 0.07);
  const isSharp = (k) => [1, 3, 6, 8, 10].includes(k % 12);
  const naturals = (k0, k) => { let n = 0; for (let j = k0; j < k; j++) if (!isSharp(j)) n++; return n; };
  for (const [div, y, zf] of [[1, 4.975, cz + 0.46], [2, 5.05, cz + 0.34]]) {
    for (let k = RANGE[div][0]; k <= RANGE[div][1]; k++) {
      const id = (div - 1) * 54 + k - 36 + 30, n = naturals(36, k), x = (n - 16) * W, dy = down ? -0.0095 : 0, o = { tag: TAG.KEY, id };
      if (isSharp(k)) box(MAT.BONE, x - 0.0058, y - 0.005 + dy, zf - 0.155, x + 0.0058, y + 0.0115 + dy, zf - 0.05, o);
      else box(MAT.EBONY, x + 0.0006, y - 0.02 + dy, zf - 0.155, x + W - 0.0006, y + dy, zf, o);
    }
    box(MAT.WALNUT, -0.4, y - 0.055, zf - 0.16, 0.4, y - 0.03, zf + 0.012);
  }
  for (let k = 36; k <= 65; k++) {                            // pedalboard
    const n = naturals(36, k), x = (n - 9) * 0.064, dy = down ? -0.014 : 0, o = { tag: TAG.KEY, id: k - 36 };
    if (isSharp(k)) box(MAT.EBONY, x - 0.013, 4.35 + dy, cz + 0.2, x + 0.013, 4.395 + dy, cz + 0.42, o); else box(MAT.OAK, x + 0.018, 4.3 + dy, cz + 0.2, x + 0.046, 4.335 + dy, cz + 0.95, o);
  }
  box(MAT.OAK, -0.62, G, cz + 0.16, 0.66, 4.28, cz + 1.0);
  // Stop jambs: twelve drawknobs on each side, names on porcelain
  const jamb = { L: ["hw-bord16", "hw-princ8", "hw-rohr8", "hw-oct4", "hw-quint", "hw-oct2", "hw-mix", "hw-tromp8", "pd-sub16", "pd-princ16", "pd-oct8", "couple"], R: ["ow-ged8", "ow-quint8", "ow-princ4", "ow-nasat", "ow-gems2", "ow-sesq", "ow-cymb", "ow-krumm8", "pd-chor4", "pd-tromp8", "pd-pos16", "zimbel"] };
  for (const s of [-1, 1]) {
    box(MAT.WALNUT, s * 0.5, 4.96, cz, s * 1.02, 5.86, cz + 0.03); box(MAT.GOLD, s * 0.512, 4.972, cz + 0.02, s * 1.008, 5.848, cz + 0.034); box(MAT.WALNUT, s * 0.522, 4.982, cz + 0.02, s * 0.998, 5.838, cz + 0.04);
    (s < 0 ? jamb.L : jamb.R).forEach((id, j) => {
      const col = j % 3, row = (j / 3) | 0, x = s < 0 ? -0.92 + col * 0.158 : 0.604 + col * 0.158, y = 5.73 - row * 0.212, z = cz + 0.04, d = (down ? 0.13 : 0.045);
      const o = { tag: TAG.KNOB, id: STOP[id].index };
      rod(MAT.BRASS, [x, y, z], [x, y, z + 0.006], 0.024); rod(MAT.EBONY, [x, y, z], [x, y, z + d], 0.0115, o);
      rod(MAT.EBONY, [x, y, z + d], [x, y, z + d + 0.022], 0.045, o); rod(MAT.PORCELAIN, [x, y, z + d + 0.02], [x, y, z + d + 0.026], 0.0405, { ...o, layer: LAYER.KNOBS });
    });
  }
  // Music desk with the two preludes, two candles, the bench
  plate(LAYER.PAGE, [0, 5.43, cz + 0.085], [0.27, 0, 0], [0, 0.19, -0.05], MAT.PAPER); box(MAT.WALNUT, -0.34, 5.21, cz + 0.03, 0.34, 5.235, cz + 0.17);
  box(MAT.WALNUT, -0.3, 5.235, cz, 0.3, 5.66, cz + 0.02);
  for (const s of [-1, 1]) { rod(MAT.BRASS, [s * 0.415, 5.33, cz], [s * 0.415, 5.33, cz + 0.2], 0.007); cone(MAT.BRASS, s * 0.415, cz + 0.2, 5.315, 5.345, 0.012, 0.04); candle(s * 0.415, 5.345, cz + 0.2, 0.15, 0.35, 0.011); }
  box(MAT.OAK, -0.6, 4.72, cz + 1.02, 0.6, 4.765, cz + 1.34); for (const s of [-1, 1]) box(MAT.OAK, s * 0.56, G, cz + 1.05, s * 0.6, 4.72, cz + 1.31);

  // ---- gallery, pews, lights ------------------------------------------------------------------------------------
  box(MAT.PEW, -6.2, 3.9, 0, 6.2, G, 5.5); box(MAT.GOLD, -6.2, 3.96, 5.48, 6.2, 3.985, 5.52); box(MAT.PEW, -6.2, G, 5.3, 6.2, 4.3, 5.52);
  box(MAT.PEW, -6.2, 5.08, 5.28, 6.2, 5.17, 5.56);
  for (let i = 0; i < 42; i++) turned(MAT.PEW, -6.05 + i * 0.295, 5.41, 4.3, [[0, 0.05], [0.1, 0.05], [0.14, 0.028], [0.34, 0.062], [0.56, 0.026], [0.68, 0.05], [0.78, 0.05]]);
  for (const s of [-1, 1]) turned(MAT.STONE, s * 2.7, 5.0, 0, [[0, 0.34], [0.25, 0.34], [0.32, 0.25], [3.45, 0.22], [3.6, 0.24], [3.9, 0.4]]);
  for (let i = 0; i < 8; i++) { const x = -5.25 + i * 1.5; cone(MAT.BRASS, x, 5.42, 5.17, 5.2, 0.07, 0.045); candle(x, 5.2, 5.42, 0.16 + 0.1 * rnd(), 1.2, 0.018); }
  for (let b = 0; b < 8; b++) for (const s of [-1, 1]) {      // shafts on the piers
    const z = 5.5 + 5.5 * b - 0; if (z > 43) continue;
    turned(MAT.STONE, s * 6.18, z, 0, [[0, 0.5], [0.3, 0.5], [0.42, 0.36], [9.5, 0.33], [9.62, 0.36], [9.9, 0.56], [10.05, 0.56]]);
  }
  for (let r = 0; r < 24; r++) for (const s of [-1, 1]) {
    const z = 9.5 + r * 1.12; if (r === 11 || r === 12) continue;
    box(MAT.PEW, s * 0.95, 0.42, z, s * 5.3, 0.46, z + 0.38); box(MAT.PEW, s * 0.95, 0.42, z + 0.4, s * 5.3, 0.95, z + 0.435);
    box(MAT.PEW, s * 0.9, 0, z - 0.04, s * 0.96, 1.02, z + 0.46); box(MAT.PEW, s * 5.28, 0, z - 0.04, s * 5.34, 0.98, z + 0.46);
    if (r % 3 === 1) { const x = s * 0.93, cz2 = z + 0.2; rod(MAT.BRASS, [x, 1.0, cz2], [x, 1.42, cz2], 0.009); cone(MAT.BRASS, x, cz2, 1.4, 1.44, 0.016, 0.05); candle(x, 1.44, cz2, 0.2, 0.55, 0.014); }
  }
  for (const [X, y, z] of [[-3.7, 7.6, 11.6], [3.7, 7.6, 11.6], [0, 7.4, 27]]) {      // brass chandeliers
    rod(MAT.IRON, [X, y + 0.5, z], [X, 10 + Math.sqrt(6.2 ** 2 - X * X), z], 0.012); ball(MAT.BRASS, [X, y - 0.25, z], 0.17); ball(MAT.BRASS, [X, y + 0.1, z], 0.09); cone(MAT.BRASS, X, z, y - 0.1, y + 0.55, 0.05, 0.025);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a), R = k % 2 ? 0.95 : 0.78, dy = k % 2 ? 0 : 0.28;
      rod(MAT.BRASS, [X + c * 0.05, y - 0.12 + dy, z + sn * 0.05], [X + c * R * 0.6, y - 0.24 + dy, z + sn * R * 0.6], 0.012); rod(MAT.BRASS, [X + c * R * 0.6, y - 0.24 + dy, z + sn * R * 0.6], [X + c * R, y + dy, z + sn * R], 0.011);
      cone(MAT.BRASS, X + c * R, z + sn * R, y + dy, y + dy + 0.03, 0.02, 0.055); candle(X + c * R, y + dy + 0.03, z + sn * R, 0.14, 0.8, 0.013);
    }
  }
  return { prims, candles, inner, ...bvh(prims) };
}

function bounds(p) {
  const { a, b, c, ra, rb } = p;
  if (p.kind === KIND.BOX) { const ex = Math.abs(ra) * b[0] + Math.abs(rb) * b[2], ez = Math.abs(rb) * b[0] + Math.abs(ra) * b[2]; return [a[0] - ex, a[1] - b[1], a[2] - ez, a[0] + ex, a[1] + b[1], a[2] + ez]; }
  if (p.kind === KIND.PLATE) { const e = [0, 1, 2].map((i) => Math.abs(b[i]) + Math.abs(c[i]) + 0.002); return [a[0] - e[0], a[1] - e[1], a[2] - e[2], a[0] + e[0], a[1] + e[1], a[2] + e[2]]; }
  const r = Math.max(ra, rb), v = p.kind === KIND.CONE || p.kind === KIND.PIPE ? 0 : r;
  return [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - v, Math.min(a[2], b[2]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + v, Math.max(a[2], b[2]) + r];
}

function bvh(prims) {                                        // binned surface-area heuristic, two primitives a leaf
  const n = prims.length, bb = prims.map(bounds), order = Uint32Array.from({ length: n }, (_, i) => i), nodes = [];
  const area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const empty = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  const grow = (b, c) => { for (let i = 0; i < 3; i++) { if (c[i] < b[i]) b[i] = c[i]; if (c[i + 3] > b[i + 3]) b[i + 3] = c[i + 3]; } return b; };
  const mid = (i, ax) => (bb[i][ax] + bb[i][ax + 3]) * 0.5;
  const build = (me, lo, hi) => {
    const box = empty(); for (let k = lo; k < hi; k++) grow(box, bb[order[k]]);
    const node = nodes[me]; node.box = box;
    const count = hi - lo; let best = count * area(box), bax = -1, bcut = 0;
    if (count > 2) for (let ax = 0; ax < 3; ax++) {
      let mn = 1e9, mx = -1e9; for (let k = lo; k < hi; k++) { const c = mid(order[k], ax); if (c < mn) mn = c; if (c > mx) mx = c; }
      if (mx - mn < 1e-6) continue;
      const B = 16, bins = Array.from({ length: B }, () => ({ b: empty(), n: 0 })), sc = B / (mx - mn);
      for (let k = lo; k < hi; k++) { const q = bins[Math.min(B - 1, ((mid(order[k], ax) - mn) * sc) | 0)]; q.n++; grow(q.b, bb[order[k]]); }
      const la = [], ln = []; let acc = empty(), c = 0;
      for (let i = 0; i < B - 1; i++) { grow(acc, bins[i].b); c += bins[i].n; la.push(area(acc)); ln.push(c); }
      acc = empty(); c = 0;
      for (let i = B - 1; i > 0; i--) { grow(acc, bins[i].b); c += bins[i].n; const cost = la[i - 1] * ln[i - 1] + area(acc) * c; if (ln[i - 1] && c && cost < best) { best = cost; bax = ax; bcut = mn + i / sc; } }
    }
    if (bax < 0 && count > 4) { bax = 0; for (let ax = 1; ax < 3; ax++) if (box[ax + 3] - box[ax] > box[bax + 3] - box[bax]) bax = ax; bcut = NaN; }
    if (bax < 0) { node.first = lo; node.count = count; return; }
    let m = lo;
    if (bcut === bcut) for (let k = lo; k < hi; k++) { if (mid(order[k], bax) < bcut) { const t = order[k]; order[k] = order[m]; order[m++] = t; } }
    if (m === lo || m === hi) { order.subarray(lo, hi).sort((i, j) => mid(i, bax) - mid(j, bax)); m = (lo + hi) >> 1; }
    const l = nodes.length; nodes.push({}, {}); node.first = l; node.count = 0;
    build(l, lo, m); build(l + 1, m, hi);
  };
  nodes.push({}); build(0, 0, n);
  const nb = new ArrayBuffer(nodes.length * 32), nf = new Float32Array(nb), nu = new Uint32Array(nb);
  nodes.forEach((d, i) => { const e = 1e-4; for (let k = 0; k < 3; k++) { nf[i * 8 + k] = d.box[k] - e; nf[i * 8 + 4 + k] = d.box[k + 3] + e; } nu[i * 8 + 3] = d.first; nu[i * 8 + 7] = d.count; });
  const pb = new ArrayBuffer(n * 64), pf = new Float32Array(pb), pu = new Uint32Array(pb);
  order.forEach((src, i) => {
    const p = prims[src], o = i * 16; pf.set([...p.a, p.ra, ...p.b, p.rb, ...p.c], o);
    pu[o + 11] = p.kind | (p.mat << 8) | (p.tag << 16); pu[o + 12] = p.id; pu[o + 13] = p.layer;
  });
  return { nodeData: nb, primData: pb, nodeCount: nodes.length };
}
