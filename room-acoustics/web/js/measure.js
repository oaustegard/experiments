// The dialog that reads a room's size off one photo of its far wall.
import { h } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import htm from "htm";
import { focal35, wallFromCorners } from "./photo.js";
const html = htm.bind(h), NAMES = ["top left", "top right", "bottom right", "bottom left"], LENSES = [[13, "Ultra-wide (0.5\u00d7)"], [26, "Normal (1\u00d7)"], [52, "2\u00d7"], [77, "3\u00d7"]];

/** Length is the page's own length field, so that the units match. onUse({ size: [w, l, h], error: [w, l, h] }) */
export function PhotoDialog({ open, onClose, onUse, Length, show, log }) {
  const dialog = useRef(), stage = useRef(), image = useRef(), loupe = useRef(), drag = useRef(null), [pic, setPic] = useState(null), [corners, setCorners] = useState(null), [active, setActive] = useState(null), [mm, setMm] = useState(26), [fromFile, setFromFile] = useState(false), [side, setSide] = useState("height"), [known, setKnown] = useState(2.5), [gap, setGap] = useState(0.4), [bad, setBad] = useState("");
  useEffect(() => { const d = dialog.current; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const take = async (file) => {
    if (!file) return; setBad("");
    try {
      const f = focal35(await file.slice(0, 262144).arrayBuffer()), url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode(); if (pic) URL.revokeObjectURL(pic.url);
      const w = img.naturalWidth, t = img.naturalHeight; setPic({ url, w, h: t, img }); setCorners([[0.25, 0.3], [0.75, 0.3], [0.75, 0.7], [0.25, 0.7]].map(([x, y]) => [x * w, y * t])); setFromFile(!!f); setMm(f ?? 26); log("photo", { w, h: t, mm: f });
    } catch (e) { setBad("This file did not open as a picture. A JPEG or PNG photo works."); log("photo failed", { error: String(e) }); }
  };
  const pad = 0.12, box = pic && { x: -pad * pic.w, y: -pad * pic.h, w: pic.w * (1 + 2 * pad), h: pic.h * (1 + 2 * pad) };       // room for corners just outside the picture
  const r = pic && corners && known > 0 ? wallFromCorners({ corners, width: pic.w, height: pic.h, mm, lens: fromFile ? 0.05 : 0.08, known: { side, metres: known } }) : null, crossed = r && r.miss > 3, size = r && [r.width, r.distance + gap, r.height];
  const point = (e) => { const b = stage.current.getBoundingClientRect(); return [box.x + (e.clientX - b.left) / b.width * box.w, box.y + (e.clientY - b.top) / b.height * box.h]; }, keepIn = ([x, y]) => [Math.min(box.x + box.w, Math.max(box.x, x)), Math.min(box.y + box.h, Math.max(box.y, y))], put = (i, p) => setCorners((c) => c.map((q, j) => (j === i ? keepIn(p) : q)));
  useEffect(() => {      // the magnifier shows what the finger covers
    const c = loupe.current; if (!c || active == null || !pic) return; const g = c.getContext("2d"), n = c.width, span = pic.w / 14, [x, y] = corners[active]; g.fillStyle = "#1b2022"; g.fillRect(0, 0, n, n); g.drawImage(pic.img, x - span / 2, y - span / 2, span, span, 0, 0, n, n); g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(n / 2, n * 0.3); g.lineTo(n / 2, n * 0.7); g.moveTo(n * 0.3, n / 2); g.lineTo(n * 0.7, n / 2); g.stroke(); g.strokeStyle = "#d3321d"; g.lineWidth = 1.2; g.stroke();
  }, [active, corners, pic]);
  const grip = (i) => ({
    onPointerDown: (e) => { if (e.button) return; const p = point(e); drag.current = { i, off: [corners[i][0] - p[0], corners[i][1] - p[1]] }; e.currentTarget.setPointerCapture(e.pointerId); setActive(i); }, onPointerMove: (e) => { const d = drag.current; if (d?.i === i) { const p = point(e); put(i, [p[0] + d.off[0], p[1] + d.off[1]]); } }, onLostPointerCapture: () => { drag.current = null; setActive(null); },
    onFocus: () => setActive(i), onBlur: () => setActive(null), onKeyDown: (e) => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!by) return; e.preventDefault(); const k = pic.w * (e.shiftKey ? 0.02 : 0.002); put(i, [corners[i][0] + by[0] * k, corners[i][1] + by[1] * k]); },
  });
  return html`<dialog class="photo" ref=${dialog} onClose=${onClose} aria-labelledby="photo-title"><header><h2 id="photo-title">Room size from a photo</h2><button type="button" class="quiet" onClick=${() => dialog.current.close()}>Close</button></header>
    <ol class="steps"><li>Stand with your back to the middle of one wall and photograph the wall opposite, with all four of its corners in the picture.</li><li>Drag the marks onto those corners. Where furniture hides one, put it where the edges would meet.</li><li>Enter one real length. The rest follows from the perspective.</li></ol>
    <label class=${`button ${pic ? "quiet" : "main"}`}>${pic ? "Use another photo" : "Take or choose a photo"}<input class="unseen" type="file" accept="image/*" onChange=${(e) => take(e.target.files[0])} /></label>${bad && html`<p class="error" role="alert">${bad}</p>`}
    ${pic && html`<div class="stage" ref=${stage} style=${{ aspectRatio: `${box.w} / ${box.h}` }}><img ref=${image} src=${pic.url} alt="Your photo of the far wall" draggable=${false} style=${{ left: `${100 * pad / (1 + 2 * pad)}%`, top: `${100 * pad / (1 + 2 * pad)}%`, width: `${100 / (1 + 2 * pad)}%` }} />
      <svg viewBox=${`${box.x} ${box.y} ${box.w} ${box.h}`} aria-hidden="true"><polygon class="under" points=${corners.join(" ")} /><polygon points=${corners.join(" ")} /></svg>
      ${corners.map((c, i) => html`<button type="button" class="corner" key=${i} aria-label=${`The wall's ${NAMES[i]} corner. Drag, or use the arrow keys`} style=${{ left: `${100 * (c[0] - box.x) / box.w}%`, top: `${100 * (c[1] - box.y) / box.h}%` }} ...${grip(i)}></button>`)}
      <canvas ref=${loupe} class=${`loupe ${active === 0 || active === 3 ? "right" : ""}`} width="220" height="220" hidden=${active == null} aria-hidden="true"></canvas></div>
    <div class="fields"><fieldset class="choice"><legend>The length you know</legend><div>${[["height", "Ceiling height"], ["width", "Width of this wall"]].map(([v, t]) => html`<label key=${v}><input type="radio" name="side" checked=${side === v} onChange=${() => { setSide(v); setKnown(v === "height" ? 2.5 : 4); }} /><span>${t}</span></label>`)}</div></fieldset>
      <${Length} label=${side === "height" ? "Ceiling height" : "Width of this wall"} value=${known} min=${1.5} max=${15} onChange=${setKnown} /><${Length} label="Phone to the wall behind you" value=${gap} min=${0} max=${5} onChange=${setGap} />
      ${!fromFile && html`<label class="field"><span>Lens. The photo does not say which</span><select value=${mm} onChange=${(e) => setMm(+e.target.value)}>${LENSES.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select></label>`}</div>
    ${size && !crossed ? html`<dl class="sizes">${[["Width", size[0], r.error.width], ["Length", size[1], r.error.distance], ["Height", size[2], r.error.height]].map(([t, v, e]) => html`<div><dt>${t}</dt><dd>${show(v)}</dd><dd class="note">${e ? `\u00b1 ${show(v * e)}` : "as entered"}</dd></div>`)}</dl><div class="acts"><button type="button" class="main" onClick=${() => { log("photo used", { size: size.map((v) => +v.toFixed(3)), error: r.error, mm, focal: r.focal, miss: r.miss, side }); onUse({ size, error: [r.error.width, r.error.distance, r.error.height] }); dialog.current.close(); }}>Use this size</button></div>` : html`<p class="note">These four marks do not look like a flat wall yet. Drag each one to its own corner.</p>`}`}</dialog>`;
}
