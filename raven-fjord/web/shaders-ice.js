// WGSL for the ice age: glaciers grow on the first mountains, flow down the valleys, grind them deeper and melt.
// The ice lives on a coarse grid of 128 m cells. Its flow follows the virtual pipes often used for water: every cell keeps
// the four flows to its neighbours, so ice moves between cells and is never lost. Thin ice hardly moves, thick ice does.
import { GX, GZ } from "./shaders-land.js";

export const IX = 96, IZ = 129, ICE = 1600;       // cells, and steps in the whole ice age

const common = /* wgsl */`
const IX = ${IX}; const IZ = ${IZ};              // a cell: height of the rock, thickness of the ice, height of the rock at the start
`;

export const coarsePass = common + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.y >= ${IZ}u) { return; } var s = 0.; for (var j = 0u; j < 16u; j++) { for (var i = 0u; i < 16u; i++) { s += HR[(id.y * 16u + j) * ${GX}u + id.x * 16u + i]; } }
  iceW[id.y * ${IX}u + id.x] = vec4f(s / 256., 0., s / 256., 0.);
}`;

// Flows to the right, left, up and down the map, driven by the slope of the ice surface and held back by friction. Also how much
// of a too steep wall falls onto the ice in this step.
export const flowPass = common + /* wgsl */`
fn top(x: i32, y: i32, s: f32) -> f32 { if (y >= IZ) { return s; } if (x < 0 || x >= IX || y < 0) { return s - 6.; } let c = iceR[y * IX + x]; return c.x + c.y; }
fn rock(x: i32, y: i32) -> f32 { return iceR[clamp(y, 0, IZ - 1) * IX + clamp(x, 0, IX - 1)].x; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x); let y = i32(id.y); if (y >= IZ) { return; } let o = y * IX + x; let c = iceR[o]; let s = c.x + c.y;
  let k = c.y * c.y * c.y * 2.5e-7; let n = vec4f(top(x + 1, y, s), top(x - 1, y, s), top(x, y + 1, s), top(x, y - 1, s));
  var q = max(vec4f(0.), flowW[o] + .2 * (s - n)) * (k / (k + .2)); let all = q.x + q.y + q.z + q.w; q *= min(1., c.y * .6 / max(all, 1e-6)); flowW[o] = q;
  let low = min(min(rock(x - 1, y), rock(x + 1, y)), min(rock(x, y - 1), rock(x, y + 1))); fallW[o] = max(0., c.x - low - 256.) * .05;
}`;

// Move the ice, add snow above the snow line, melt below it, and grind the rock where the ice slides fast
export const grindPass = common + /* wgsl */`
fn inflow(x: i32, y: i32, k: i32) -> f32 { if (x < 0 || y < 0 || x >= IX || y >= IZ) { return 0.; } return flowR[y * IX + x][k]; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x); let y = i32(id.y); if (y >= IZ) { return; } let o = y * IX + x; let c = iceW[o]; let q = flowR[o];
  let cold = ss(0., .2, K.a) * (1. - ss(.68, .95, K.a)); let line = mix(1500., 300., cold); let snow = .12 * mix(8., 1., ss(.1, .3, K.a));
  let e = inflow(x + 1, y, 1); let w = inflow(x - 1, y, 0); let n = inflow(x, y + 1, 3); let s = inflow(x, y - 1, 2);
  let gain = clamp(.004 * (c.x + c.y - line), -mix(4., .1, cold), snow); let ice = max(0., c.y + e + w + n + s - q.x - q.y - q.z - q.w + gain);
  let v = length(vec2f(q.x - e + w - q.y, q.z - n + s - q.w)) * .5 / max(c.y, 40.);
  let dug = select(0., 5. * min(v, .12), c.y > 2.) * ss(-320., -128., c.x);       // little is dug far below sea level
  iceW[o] = vec4f(c.x - dug - fallR[o], ice, c.z, 0.);
}`;

// Back to the fine grid with smooth curves (cubic B-splines), first along x, then along z
const curve = /* wgsl */`
fn weights(u: f32) -> vec4f { let v = 1. - u; return vec4f(v * v * v, 3. * u * u * u - 6. * u * u + 4., 3. * v * v * v - 6. * v * v + 4., u * u * u) / 6.; }
`;
export const widenPass = common + curve + /* wgsl */`
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = (f32(id.x) + .5) / 16. - .5; let i = i32(floor(x)); let w = weights(x - floor(x)); var s = vec4f(0.);
  for (var k = 0; k < 4; k++) { s += w[k] * iceR[i32(id.y) * IX + clamp(i + k - 1, 0, IX - 1)]; } wideW[id.y * ${GX}u + id.x] = s;
}`;
const fine = common + curve + /* wgsl */`
fn fine(id: vec2u) -> vec2f {        // height of the rock, height of the ice
  let z = (f32(id.y) + .5) / 16. - .5; let j = i32(floor(z)); let w = weights(z - floor(z)); var s = vec4f(0.);
  for (var k = 0; k < 4; k++) { s += w[k] * wideR[clamp(j + k - 1, 0, IZ - 1) * ${GX} + i32(id.x)]; }
  return vec2f(s.x + (HR[id.y * ${GX}u + id.x] - s.z) * clamp(exp((s.x - s.z) / 150.), .12, 1.), s.x + s.y - 12. - 150. * exp(-s.y / 15.));      // ground rock is smoother; a thin film of ice does not show
}`;
export const showPass = fine + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let h = fine(id.xy); textureStore(nowOut, id.xy, vec4f(max(h.x, h.y), 0., 0., 1.)); textureStore(wasOut, id.xy, vec4f(h.x, 0., 0., 1.)); }`;
export const barePass = fine + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { HW[id.y * ${GX}u + id.x] = fine(id.xy).x; }`;
