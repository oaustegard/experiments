// Two textures with writing on them: the porcelain faces of the drawknobs, and the open book on the music desk.
import { STOPS, keyFreq } from "./stops.js";

const surface = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext("2d")]; };

export function knobAtlas() {                                // 5 x 5 cells in the order of STOPS
  const n = 1280, cell = n / 5, [c, x] = surface(n, n); x.textAlign = "center"; x.textBaseline = "middle";
  STOPS.forEach((s, i) => {
    const cx = (i % 5 + 0.5) * cell, cy = (Math.floor(i / 5) + 0.5) * cell, red = /trumpet|posaune|krummhorn/.test(s.family), ink = red ? "#7d1d12" : "#22160d";
    x.strokeStyle = ink; x.lineWidth = 2.5; x.beginPath(); x.arc(cx, cy, cell * 0.435, 0, 7); x.stroke(); x.fillStyle = ink;
    const words = s.name.length > 10 && s.name.includes("bass") ? [s.name.replace("bass", "-"), "bass"] : s.name.length > 11 ? [s.name.slice(0, 6) + "-", s.name.slice(6)] : [s.name];
    let size = 62; x.font = `${size}px Fell, Georgia, serif`; const wide = Math.max(...words.map((w) => x.measureText(w).width)); if (wide > cell * 0.72) size *= cell * 0.72 / wide;
    x.font = `${size}px Fell, Georgia, serif`; const top = cy - (words.length - 1) * size * 0.45 - (s.feet ? size * 0.36 : 0); words.forEach((w, k) => x.fillText(w, cx, top + k * size * 0.9));
    if (s.feet) { x.font = `54px Fell, Georgia, serif`; x.fillText(s.feet, cx, cy + cell * 0.2 + (words.length - 1) * 8); }
  });
  return c;
}

export function musicPage(score) {                           // the opening bars of both preludes, drawn from the score itself
  const w = 1448, h = 1024, [c, x] = surface(w, h); x.fillStyle = "#e9dcbd"; x.fillRect(0, 0, w, h);
  const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "rgba(90,55,20,.28)"); g.addColorStop(0.06, "rgba(90,55,20,0)"); g.addColorStop(0.46, "rgba(90,55,20,0)"); g.addColorStop(0.5, "rgba(60,35,10,.55)"); g.addColorStop(0.54, "rgba(90,55,20,0)"); g.addColorStop(0.94, "rgba(90,55,20,0)"); g.addColorStop(1, "rgba(90,55,20,.28)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const step = (m) => [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][m % 12] + 7 * Math.floor(m / 12);
  (score?.pieces || []).forEach((p, pi) => {
    const x0 = pi * w / 2 + 70, W = w / 2 - 140; x.fillStyle = x.strokeStyle = "#2a190b"; x.textAlign = "center"; x.font = "44px Fell, Georgia, serif"; x.fillText(p.title, x0 + W / 2, 76);
    const sys = 4, span = (pi ? 6.4 : 9.5);
    for (let s = 0; s < sys; s++) {
      const y0 = 150 + s * 212, ref = [step(71), step(50), step(50)], ys = [y0, y0 + 66, y0 + 132]; x.lineWidth = 1.3;
      for (const y of ys) for (let l = 0; l < 5; l++) { x.beginPath(); x.moveTo(x0, y + l * 9); x.lineTo(x0 + W, y + l * 9); x.stroke(); } x.lineWidth = 2.5; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0, y0 + 168); x.stroke(); x.lineWidth = 1.3;
      for (const b of p.bars) { const u = (b - s * span) / span; if (u > 0 && u < 1) for (const y of ys) { x.beginPath(); x.moveTo(x0 + 40 + u * (W - 44), y); x.lineTo(x0 + 40 + u * (W - 44), y + 36); x.stroke(); } }
      for (const [on, off, m, div] of p.notes) {
        const u = (on - s * span) / span; if (u < 0 || u >= 1) continue; const st = div === 0 ? 2 : m >= 59 ? 0 : 1, nx = x0 + 46 + u * (W - 60), ny = ys[st] + 18 - (step(m) - ref[st]) * 4.5;
        x.beginPath(); x.ellipse(nx, ny, 6, 4.3, -0.4, 0, 7); if (off - on > 1.1) { x.lineWidth = 2; x.stroke(); x.lineWidth = 1.3; } else x.fill(); const up = ny > ys[st] + 18; x.beginPath(); x.moveTo(nx + (up ? 5.5 : -5.5), ny); x.lineTo(nx + (up ? 5.5 : -5.5), ny + (up ? -27 : 27)); x.stroke();
      }
    }
  });
  return c;
}
