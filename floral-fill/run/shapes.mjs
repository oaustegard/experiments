// Test shapes as antialiased masks, without a canvas: each is a signed distance function sampled on a grid.
export const SHAPES = {
  disc: (x, y) => .44 - Math.hypot(x - .5, y - .5),
  ring: (x, y) => .13 - Math.abs(Math.hypot(x - .5, y - .5) - .31),
  bar: (x, y) => Math.min(.46 - Math.abs(x - .5), .045 - Math.abs(y - .5)),
  L: (x, y) => Math.max(Math.min(.09 - Math.abs(x - .2), .42 - Math.abs(y - .5)), Math.min(.33 - Math.abs(x - .45), .09 - Math.abs(y - .83))),
  comb: (x, y) => Math.max(Math.min(.42 - Math.abs(x - .5), .1 - Math.abs(y - .8)), ...[.15, .32, .5, .68, .85].map(c => Math.min(.05 - Math.abs(x - c), .35 - Math.abs(y - .5)))),
  two: (x, y) => Math.max(.2 - Math.hypot(x - .25, y - .3), .2 - Math.hypot(x - .72, y - .7)),
  spike: (x, y) => Math.min(y - .05, .95 - y, .45 * (y - .05) - Math.abs(x - .5)),
  dot: (x, y) => .03 - Math.hypot(x - .5, y - .5),
};
export function mask(name, n = 640) { const f = SHAPES[name], m = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) m[y * n + x] = Math.min(1, Math.max(0, f((x + .5) / n, (y + .5) / n) * n + .5)); return { m, w: n, h: n }; }
