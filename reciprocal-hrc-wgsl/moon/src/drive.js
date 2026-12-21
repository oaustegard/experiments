// The rover you drive: a kinematic bicycle model (front wheels steer, so it cannot turn on the spot) that collides
// with the base's footprints. Pure functions over plain objects, so node can test them without a GPU.
//
// World frame: x right, z toward the camera's start, heading measured from +x toward +z. Forward is
// (cos h, sin h); the driver's left is (sin h, -cos h), so turning left decreases the heading.

export const ROVER = {
  wheelbase: 2.4,      // m between axles
  maxSteer: 0.55,      // rad at the front wheels
  steerRate: 2.2,      // rad/s the wheels turn toward the input
  steerFade: 6,        // m/s: full lock shrinks as 1 / (1 + speed / steerFade), so it is not twitchy at speed
  accel: 4,            // m/s^2 under throttle
  brake: 11,           // m/s^2 when the input opposes the motion, or the brake is held
  vMax: 9,             // m/s forward
  vRev: 4,             // m/s in reverse
  drag: 0.9,           // 1/s: speed lost per second with no input, as a fraction
  roll: 0.6,           // m/s^2 rolling resistance with no input
  probes: [-0.85, 0.85], // centres of the two circles that stand in for the 3.6 x 2.2 m body, along its length
  probeR: 1.15,
};

export function newRover(x, z, heading) { return { x, z, heading, v: 0, steer: 0 }; }

// input: { throttle: -1..1, steer: -1..1 (positive = right), brake: bool }
export function step(r, input, dt, obstacles, lim) {
  const P = ROVER;
  const th = input.throttle || 0;
  if (input.brake || (th !== 0 && Math.sign(th) !== Math.sign(r.v) && Math.abs(r.v) > 0.05)) {
    const dv = P.brake * dt;
    r.v = Math.abs(r.v) <= dv ? 0 : r.v - Math.sign(r.v) * dv;
  } else if (th !== 0) {
    r.v += th * P.accel * dt;
  } else {
    r.v *= Math.exp(-P.drag * dt);
    const dv = P.roll * dt;
    r.v = Math.abs(r.v) <= dv ? 0 : r.v - Math.sign(r.v) * dv;
  }
  r.v = Math.max(-P.vRev, Math.min(P.vMax, r.v));
  const want = ((input.steer || 0) * P.maxSteer) / (1 + Math.abs(r.v) / P.steerFade), ds = P.steerRate * dt;
  r.steer += Math.max(-ds, Math.min(ds, want - r.steer));
  r.heading += (r.v / P.wheelbase) * Math.tan(r.steer) * dt;
  r.x += Math.cos(r.heading) * r.v * dt;
  r.z += Math.sin(r.heading) * r.v * dt;
  return resolve(r, obstacles, lim, dt);
}

// push the rover out of every obstacle it overlaps. Contact friction scales with the cube of how head-on it is, per
// second rather than per push: a head-on hit stops the rover in a few frames, a glancing one lets it slide along.
export function resolve(r, obstacles, lim, dt = 1 / 60) {
  let hit = false, headOn = 0;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    const c = Math.cos(r.heading), s = Math.sin(r.heading);
    for (const f of ROVER.probes) {
      const px = r.x + c * f, pz = r.z + s * f;
      for (const o of obstacles) {
        const n = o.hx === undefined ? pushCircle(px, pz, ROVER.probeR, o) : pushBox(px, pz, ROVER.probeR, o);
        if (!n) continue;
        r.x += n[0]; r.z += n[1]; moved = hit = true;
        const len = Math.hypot(n[0], n[1]) || 1;
        headOn = Math.max(headOn, Math.abs((n[0] * c + n[1] * s) / len));
        break;   // the probe moved: recompute positions before testing the next obstacle
      }
      if (moved) break;
    }
    if (!moved) break;
  }
  if (hit) r.v *= Math.exp(-30 * headOn ** 3 * dt);
  if (lim) {
    const x = Math.max(-lim, Math.min(lim, r.x)), z = Math.max(-lim, Math.min(lim, r.z));
    if (x !== r.x || z !== r.z) { r.x = x; r.z = z; r.v *= 0.2; hit = true; }
  }
  return hit;
}

function pushCircle(px, pz, pr, o) {
  const dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz), need = pr + o.r;
  if (d >= need) return null;
  if (d < 1e-6) return [need, 0];
  return [(dx / d) * (need - d), (dz / d) * (need - d)];
}

// o: { x, z, hx, hz, ang }: centre, half-extents along its own axes, and the angle of its x axis from world +x toward +z
function pushBox(px, pz, pr, o) {
  const c = Math.cos(o.ang), s = Math.sin(o.ang);
  const dx = px - o.x, dz = pz - o.z;
  const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const qx = Math.max(-o.hx, Math.min(o.hx, lx)), qz = Math.max(-o.hz, Math.min(o.hz, lz));
  let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), push;
  if (d > 1e-6) {
    if (d >= pr) return null;
    push = [(ex / d) * (pr - d), (ez / d) * (pr - d)];
  } else {   // centre inside the box: leave by the nearest face
    const ox = o.hx - Math.abs(lx), oz = o.hz - Math.abs(lz);
    push = ox < oz ? [Math.sign(lx || 1) * (ox + pr), 0] : [0, Math.sign(lz || 1) * (oz + pr)];
  }
  return [push[0] * c - push[1] * s, push[0] * s + push[1] * c];
}
