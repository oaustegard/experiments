// A pedalling rider with known joint positions, drawn with the bodies of ../../../rider-bodies.
// window.rig(o) sets the scene, window.shot(t) draws the moment t and returns every joint in 3D and on the picture.
import * as T from "../../../rider-bodies/web/vendor/three-lite.js";
import { U, mat } from "../../../rider-bodies/web/js/glsl.js";
import { scene } from "../../../rider-bodies/web/js/world.js";
import { setSky, noiseTexture } from "../../../rider-bodies/web/js/sky.js";
import { Cyclist, FRAMES } from "../../../rider-bodies/web/js/bike.js";
import { V3 } from "../../../rider-bodies/web/js/figures.js";
import { embody, bones, BONES } from "../../../rider-bodies/web/js/body.js";

const canvas = document.querySelector("#c"), gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: true });
const R = new T.WebGLRenderer({ canvas, context: gl }); R.autoClear = false; U.uNoise.value = noiseTexture();
const dot = (v) => Object.assign(new T.DataTexture(new Uint8Array(v), 1, 1, T.RGBAFormat), { needsUpdate: true });
U.uGB.value = dot([0, 0, 255, 255]); U.uLamp.value = dot([0, 0, 0, 0]); if (U.uPiste) U.uPiste.value = dot([0, 0, 0, 0]);
setSky([.35, -.75, .55], 0, .2); U.uCloud.value = 0; U.uShadowOn.value = 0;
const cam = new T.PerspectiveCamera(46, 1, .1, 100); cam.up.set(0, 0, 1);

// a room: a pale back wall with a few dark pictures and tool boards, and a grey floor
const flat = (w, h, color, place) => {
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array([-w / 2, 0, 0, w / 2, 0, 0, w / 2, 0, h, -w / 2, 0, h]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new T.Mesh(g, mat("in vec3 position; out vec3 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vR = w.xyz - cameraPosition; gl_Position = project(vR); }",
    "in vec3 vR; uniform vec3 uC; void main(){ outC = vec4(uC, 1.); }", { uC: { value: new T.Vector3(...color) } }, { side: T.DoubleSide }));
  m.matrixAutoUpdate = false; place(m.matrix); m.matrixWorld.copy(m.matrix); m.frustumCulled = false; scene.add(m); return m;
};
const at = (x, y, z) => (M) => M.makeTranslation(x, y, z);
const room = [flat(30, 6, [.80, .80, .78], at(0, 1.6, 0)), flat(1.1, .8, [.15, .16, .2], at(-1.4, 1.58, 1.2)), flat(.5, .6, [.55, .35, .2], at(1.2, 1.58, 1.3)), flat(.9, .7, [.1, .3, .5], at(-2.4, 1.58, .5)),
  flat(30, 12, [.33, .34, .36], (M) => M.makeRotationX(Math.PI / 2).setPosition(0, 6, 0))];

let f = null, o = {};
window.rig = async (q) => {
  o = { w: 960, h: 540, dist: 3.4, height: .95, yaw: 0, roll: 0, fov: 40, rpm: 88, saddle: -.03, back: 0, tuck: .1, woman: 0, look: {}, front: false, ...q };
  FRAMES.road.seat = FRAMES.road.low = [-.27 - o.back, .98 + o.saddle];
  if (f) f.show(false); f = embody(new Cyclist("road"), "road", { shape: o.woman, top: 0x5a2a55, ...o.look }, { base: "../../../rider-bodies/web/data/", fail: (e) => { throw e; } });
  await f.ready; f.show(true); R.setPixelRatio(1); R.setSize(o.w, o.h, false); canvas.style.width = o.w + "px"; canvas.style.height = o.h + "px";
};
const deg = (a, b, c) => { const u = a.clone().sub(b), v = c.clone().sub(b); return Math.acos(u.dot(v) / u.length() / v.length()) * 180 / Math.PI; };
window.shot = (t) => {
  const p = f.pose; p.crank = t * o.rpm / 60 * 2 * Math.PI; p.roll = t * 20; p.tuck = o.tuck; p.lean = p.turn = p.stand = 0;
  f.draw(V3(0, 0, 0), V3(1, 0, 0), V3(0, 0, 1), V3(0, 0, 1), 0);
  // yaw: how far the camera is from square to the bike; front: from ahead instead of from the right
  const a = (o.front ? 0 : -Math.PI / 2) + o.yaw * Math.PI / 180; cam.fov = o.fov; cam.aspect = o.w / o.h;
  cam.position.set(Math.cos(a) * o.dist, Math.sin(a) * o.dist, o.height); cam.up.set(0, 0, 1); cam.lookAt(o.aim || 0, 0, o.look_z ?? .85);
  if (o.roll) cam.rotateZ(o.roll * Math.PI / 180); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  room.forEach((m, i) => { m.visible = !o.front; });
  R.setRenderTarget(null); gl.clearColor(.8, .8, .78, 1); R.clear(); R.render(scene, cam);
  const M = bones(f, "road"), P = (n) => new T.Vector3().setFromMatrixPosition(M[BONES.indexOf(n)]), J = {}, out = { t, px: {}, deg: {} };
  ["R", "L"].forEach((s, i) => {
    J["shoulder" + s] = P("upper" + i); J["elbow" + s] = P("fore" + i); J["wrist" + s] = P("hand" + i); J["hip" + s] = P("thigh" + i); J["knee" + s] = P("shin" + i); J["ankle" + s] = new T.Vector3().setFromMatrixPosition(f.part.shin[i].matrix);
    J["pedal" + s] = new T.Vector3().setFromMatrixPosition(f.part.pedal[i].matrix);
    out.deg["knee" + s] = deg(J["hip" + s], J["knee" + s], J["ankle" + s]); out.deg["hip" + s] = deg(J["shoulder" + s], J["hip" + s], J["knee" + s]);
    out.deg["elbow" + s] = deg(J["shoulder" + s], J["elbow" + s], J["wrist" + s]); out.deg["shoulder" + s] = deg(J["hip" + s], J["shoulder" + s], J["elbow" + s]);
    const d = J["shoulder" + s].clone().sub(J["hip" + s]); out.deg["torso" + s] = Math.atan2(d.z, Math.abs(d.x)) * 180 / Math.PI;
  });
  J.bb = V3(FRAMES.road.bb[0], 0, FRAMES.road.bb[1]);
  for (const k in J) { const v = J[k].clone().project(cam); out.px[k] = [(v.x * .5 + .5) * o.w, (.5 - v.y * .5) * o.h]; }
  out.crank = (p.crank * 180 / Math.PI) % 360; out.kneeAhead = (J.kneeR.x - J.pedalR.x) * 1000; return out;
};
window.ready = true;
