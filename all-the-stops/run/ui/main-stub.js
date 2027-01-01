import { mountUI } from "./ui.js";
const c = document.getElementById("view"), g = c.getContext("2d");
const draw = () => { const W = (c.width = innerWidth), H = (c.height = innerHeight);
  const bg = g.createRadialGradient(W / 2, H * .45, 10, W / 2, H * .45, Math.max(W, H) * .6); bg.addColorStop(0, "#6b4a28"); bg.addColorStop(.5, "#2b1b10"); bg.addColorStop(1, "#0c0806"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const s = Math.min(W, H) / 900; for (let i = -14; i <= 14; i++) { const h = (420 - Math.abs(Math.abs(i) % 9 - 4) * 40) * s, x = W / 2 + i * 24 * s, y = H * .62; const t = g.createLinearGradient(x - 10 * s, 0, x + 10 * s, 0); t.addColorStop(0, "#574b3d"); t.addColorStop(.35, "#d9cdb4"); t.addColorStop(1, "#3a2f25"); g.fillStyle = t; g.fillRect(x - 10 * s, y - h, 20 * s, h); } };
draw(); addEventListener("resize", draw);
window.log = []; const names = ["onRecital", "onStop", "onAllStops", "onKey", "onDivision", "onSeat", "onShot", "onEnd", "onPlay"];
window.ui = mountUI(document.getElementById("ui"), Object.fromEntries(names.map((n) => [n, (...a) => log.push([n, ...a])])));
