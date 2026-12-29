import { h, render } from "preact";
import { useEffect, useRef, useState, useCallback } from "preact/hooks";
import htm from "htm";
import { KINDS, FitError, rescale } from "./fit.js";
import { SIDE, FRONT, judge, show, verdict, advice, moved } from "./advice.js";
import { Pose, fetchModel } from "./pose.js";
import { Capture, wakeVoice, wakeLean, say } from "./capture.js";
import { analyse } from "./analyse.js";
import { paint, card, crop, kneeAt } from "./draw.js";
import * as store from "./store.js";

const html = htm.bind(h), log = (m, d) => { console.info("[bike-fit]", m, d ?? ""); globalThis.Relay?.log?.(m, d); };
const QUERY = new URLSearchParams(location.search), CRANKS = [150, 155, 160, 165, 167.5, 170, 172.5, 175, 177.5, 180];
const keep = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("bike-fit:" + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("bike-fit:" + k, JSON.stringify(v)); } catch {} } };
const day = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const go = (to) => { location.hash = to; };

// ---- the joint model, fetched once when it is first needed ---------------------------------------------------------
let modelJob = null; const listeners = new Set(); let progress = 0;
function model() {
  modelJob ||= (async () => {
    const t = performance.now(), bytes = await fetchModel((p) => { progress = p; listeners.forEach((f) => f(p)); }, QUERY.get("model") || undefined), t1 = performance.now(), pose = await Pose.load(bytes, { force: QUERY.get("engine"), log });
    log("model ready", { kind: pose.kind, download: Math.round(t1 - t), start: Math.round(performance.now() - t1) }); listeners.forEach((f) => f(2)); progress = 2; return pose;
  })(); modelJob.catch((e) => { log("model failed", { error: String(e) }); modelJob = null; }); return modelJob;
}
const useModel = () => { const [p, set] = useState(progress); useEffect(() => { listeners.add(set); set(progress); return () => listeners.delete(set); }, []); return p; };

// ---- pieces --------------------------------------------------------------------------------------------------------
const Choice = ({ name, value, options, onChange, label }) => html`<fieldset class="choice"><legend class=${label ? "" : "unseen"}>${label || name}</legend><div>${options.map(([v, text]) => html`<label key=${v}><input type="radio" name=${name} checked=${v === value} onChange=${() => onChange(v)} /><span>${text}</span></label>`)}</div></fieldset>`;

// the value on a line from low to high, with the published range shaded; two values show a change
function Bar({ q, values, kind }) {
  const [a, b] = q.domain, at = (v) => `${Math.max(0, Math.min(100, (v - a) / (b - a) * 100))}%`, r = judge(q, values[0], kind).range;
  return html`<div class="bar" aria-hidden="true">${r && html`<i class="band" style=${{ left: at(r[0]), right: `calc(100% - ${at(r[1])})` }}></i>`}${values.map((v, i) => html`<i class=${`mark ${judge(q, v, kind).state} ${values.length > 1 && i === 0 ? "was" : ""}`} style=${{ left: at(v) }}></i>`)}</div>`;
}
const Measure = ({ q, v, kind }) => { const j = judge(q, v, kind); return html`<details class="measure" name="measure"><summary><span class="what">${q.name}</span><b class=${j.state}>${show(q, v)}</b><span class=${`verdict ${j.state}`}>${verdict(q, j)}</span><${Bar} q=${q} values=${[v]} kind=${kind} /></summary><p>${q.about}${j.range && html` The published range is ${j.range[0]} to ${j.range[1]}${q.unit}.`}${!j.range && " No published range fits this kind of bike."}</p></details>`; };

const joint = (s, p) => s[p].join(","), head = (s) => { const a = Math.atan2(s.shoulder[1] - s.hip[1], s.shoulder[0] - s.hip[0]) - .25; return [s.shoulder[0] + 235 * Math.cos(a), s.shoulder[1] + 235 * Math.sin(a)]; };
/** Stick figures in millimetres around the bottom bracket. figures: [[stroke, class]], step: 0..71 of a turn. */
function Stick({ figures, step, way = 1, title }) {
  return html`<svg class="stick" viewBox="-560 -1500 1330 1760" role="img" aria-label=${title}><g transform=${way < 0 ? "translate(210 0) scale(-1 1)" : ""}><circle class="ring" r=${Math.hypot(...figures[0][0][18].pedal)} />${figures.map(([st, cls]) => { const s = st[step]; return html`<g class=${cls}><line x1="0" y1="0" x2=${s.pedal[0]} y2=${s.pedal[1]} class="crank" /><polyline points=${["shoulder", "elbow", "wrist"].map((p) => joint(s, p)).join(" ")} /><polyline points=${["shoulder", "hip", "knee", "ankle", "heel", "toe", "ankle"].map((p) => joint(s, p)).join(" ")} />${["shoulder", "elbow", "wrist", "hip", "knee", "ankle"].map((p) => html`<circle cx=${s[p][0]} cy=${s[p][1]} r="17" />`)}<circle class="head" cx=${head(s)[0]} cy=${head(s)[1]} r="98" /></g>`; })}</g></svg>`;
}
// the way of each knee seen from ahead, as the rider's front view shows it: the rider's right knee on the left
function KneePaths({ r }) {
  const all = [...r.path.L, ...r.path.R], reach = Math.max(...all.map((p) => Math.abs(p[1]))) + 25;
  const one = (s) => { const P = r.path[s], sign = s === "L" ? 1 : -1, mean = P.reduce((a, p) => a + p[0], 0) / P.length, pt = (p) => `${(sign * (p[0] - mean)).toFixed(1)},${p[1]}`; return html`<figure><svg viewBox=${`${-reach * .5} ${-reach} ${reach} ${reach * 2}`} role="img" aria-label=${`Path of the ${s === "L" ? "left" : "right"} knee`}><line class="plumb" x1="0" x2="0" y1=${-reach} y2=${reach} /><polyline class="up" points=${[...P.slice(36), P[0]].map(pt).join(" ")} /><polyline class="down" points=${P.slice(0, 37).map(pt).join(" ")} /></svg><figcaption>${s === "L" ? "Left" : "Right"} knee</figcaption></figure>`; };
  return html`<div class="paths">${one("R")}${one("L")}<p class="key"><span class="down">pushing down</span><span class="up">coming up</span></p></div>`;
}

/** The pictures of one view: three stills, a slider through the turn, and slow motion. */
function Viewer({ view, compact, still = "straight", flip }) {
  const SHOTS = view.r.view === "side" ? [["straight", "Leg straight"], ["bent", "Knee bent"], ["forward", "Crank forward"], ["moving", "Slow motion"]] : [["straight", "Right leg down"], ["bent", "Left leg down"], ["forward", "Cranks level"], ["moving", "Slow motion"]], canvas = useRef(), now = useRef(), slider = useRef(), busy = useRef(false), want = useRef(0), [mode, setMode] = useState(still), n = view.flip.pictures.length, sideways = view.r.view === "side";
  const draw = useCallback(async (i) => {
    want.current = i; if (busy.current) return; busy.current = true;
    try { for (let at = -1; at !== want.current;) { at = want.current; const c = canvas.current; if (!c) break; const img = await createImageBitmap(view.flip.pictures[at]), size = Math.round(Math.min(1080, (c.clientWidth || 360) * Math.min(2.5, devicePixelRatio || 1))); if (c.width !== size) c.width = c.height = size; paint(c.getContext("2d"), img, view, at, size, { flip, least: 17 * size / (c.clientWidth || size) }); img.close(); if (now.current) now.current.textContent = `${Math.round(kneeAt(view, at))}°`; if (slider.current) slider.current.value = at; } } catch (e) { log("draw failed", { error: String(e) }); }
    busy.current = false;
  }, [view, flip]);
  useEffect(() => { if (mode === "moving") { let go = true, t0 = performance.now(), last = -1; const T = view.flip.t, step = (t) => { if (!go) return; const s = (t - t0) / 1000 * .4 % T.at(-1); let i = 0; while (i < n - 1 && T[i + 1] <= s) i++; if (i !== last) draw(last = i); requestAnimationFrame(step); }; requestAnimationFrame(step); return () => { go = false; }; } if (mode in view.shots) draw(view.shots[mode]); }, [mode, view, draw]);
  useEffect(() => { if (still !== mode && compact) setMode(still); }, [still]);
  useEffect(() => { const o = new ResizeObserver(() => draw(want.current)); o.observe(canvas.current); return () => o.disconnect(); }, [draw]);
  const label = sideways ? `Side view with the joints drawn in. The knee goes from ${Math.round(view.r.m.kneeMin)} to ${Math.round(view.r.m.kneeMax)} degrees.` : "Front view with the paths of the knees drawn in.";
  return html`<div class="viewer"><canvas ref=${canvas} role="img" aria-label=${label}></canvas>
    ${sideways && !compact && html`<dl class="read"><div><dt>Min</dt><dd>${Math.round(view.r.m.kneeMin)}°</dd></div><div class="now"><dt>Knee now</dt><dd ref=${now}></dd></div><div><dt>Max</dt><dd>${Math.round(view.r.m.kneeMax)}°</dd></div></dl>`}
    ${!compact && html`<${Choice} name=${"shot-" + view.r.view} value=${mode} onChange=${setMode} options=${SHOTS} /><label class="scrub"><span class="unseen">Move through the turn</span><input ref=${slider} type="range" min="0" max=${n - 1} step="1" onInput=${(e) => { setMode("scrub"); draw(+e.target.value); }} /></label>`}</div>`;
}

function WhatIf({ fit }) {
  const [up, setUp] = useState(0), [back, setBack] = useState(0), r = fit.side.r, m = moved(r.stroke, { up, back }), keys = ["kneeMax", "kneeMin", "kneeAhead", "hipMin", "torso"], mm = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} mm`;
  return html`<section class="whatif"><h2>Try a saddle position</h2><p>This moves the saddle on the drawing, keeps hands and feet where they are, and works out the angles.</p>
    <div class="two"><${Stick} figures=${[[r.stroke, "was"], [m.stroke, "is"]]} step=${36} way=${r.way} title="Stick figure with the saddle moved" />
    <div><label class="slide"><span>Saddle height <b>${mm(up)}</b></span><input type="range" min="-40" max="40" step="1" value=${up} onInput=${(e) => setUp(+e.target.value)} /></label>
    <label class="slide"><span>Saddle back <b>${mm(back)}</b></span><input type="range" min="-30" max="30" step="1" value=${back} onInput=${(e) => setBack(+e.target.value)} /></label>
    <table><tbody>${keys.map((k) => { const q = SIDE.find((x) => x.key === k), a = judge(q, r.m[k], fit.kind), b = judge(q, m.m[k], fit.kind); return html`<tr><th scope="row">${q.name}</th><td class=${a.state}>${show(q, a.v)}</td><td class="to" aria-label="becomes">→</td><td class=${b.state}><b>${show(q, b.v)}</b></td></tr>`; })}</tbody></table>
    <button class="quiet" type="button" disabled=${!up && !back} onClick=${() => { setUp(0); setBack(0); }}>Reset</button></div></div></section>`;
}

async function shareCard(fits) {
  const blob = await card(fits), file = new File([blob], `bike-fit-${fits.map((f) => f.label).join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}.png`, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const ShareButton = ({ fits }) => { const [busy, set] = useState(false); return html`<button type="button" disabled=${busy} onClick=${async () => { set(true); try { await shareCard(fits); } catch (e) { log("share failed", { error: String(e) }); } set(false); }}>${busy ? "Drawing the picture" : "Save as picture"}</button>`; };

const Setup = () => html`<svg class="plan" viewBox="0 0 640 250" role="img" aria-label="Seen from above: the camera stands 3 metres to the side of the bike, square to it, level with the pedals.">
  <g class="bike"><line x1="150" y1="60" x2="490" y2="60" /><rect x="120" y="54" width="130" height="12" rx="6" /><rect x="390" y="54" width="130" height="12" rx="6" /><path d="M440 28v64M250 48q34 12 0 24" /><path d="M318 38h26M306 82h26" /></g>
  <g class="ray"><line x1="320" y1="204" x2="320" y2="88" /><path d="M320 204L104 24M320 204L536 24" /></g><g class="cam"><rect x="296" y="206" width="48" height="12" rx="4" /></g>
  <text x="332" y="150">3 m</text><text x="356" y="218">camera, at hip height</text><text x="530" y="64">front</text></svg>`;

// ---- screens -------------------------------------------------------------------------------------------------------
function Home() {
  const [fits, set] = useState(null), [pick, setPick] = useState([]); useEffect(() => { store.all().then(set, (e) => { log("store failed", { error: String(e) }); set([]); }); }, []);
  const toggle = (id) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)));
  return html`<main class="home"><header><h1>Bike Fit</h1><p class="lead">Film yourself pedalling on a trainer. This page finds your joints in the video, measures the angles that a bike fitter looks at, and compares before with after.</p>
    <p class="acts"><a class="button main" href="#/new">Record a fit</a><a class="button" href="#/compare/example-before/example-after">See an example</a></p><p class="note">The video stays on this device. Nothing is uploaded.</p>${fits?.length === 0 && html`<img class="hero" src="example/hero.jpg" width="720" height="720" alt="A drawn rider on a bike with the joints marked. The knee is at 147 degrees." />`}</header>
    ${fits?.length > 0 && html`<section><h2>Your fits</h2><ul class="fits">${fits.map((f) => html`<li key=${f.id}><a href=${"#/fit/" + f.id}><${Thumb} fit=${f} /><span><b>${f.label}</b><small>${day(f.date)}</small></span><span class="num">${f.side ? `${Math.round(f.side.r.m.kneeMin)}–${Math.round(f.side.r.m.kneeMax)}°` : ""}</span></a>${fits.length > 1 && f.side && html`<label class="pick"><input type="checkbox" checked=${pick.includes(f.id)} onChange=${() => toggle(f.id)} />Compare</label>`}</li>`)}</ul>
      ${fits.filter((f) => f.side).length > 1 && html`<button type="button" disabled=${pick.length !== 2} onClick=${() => { const p = fits.filter((f) => pick.includes(f.id)); go(`/compare/${p[0].id}/${p[1].id}`); }}>${pick.length === 2 ? "Compare these two" : "Tick two fits to compare"}</button>`}</section>`}
    <section class="how"><h2>What you need</h2><${Setup} /><ol><li>The bike on a trainer, so that it stays in one place.</li><li>The phone or laptop about 3 metres to the side, at hip height, pointing straight at the pedals.</li><li>Clothes that show the knee and hip, and nothing between the camera and your near leg.</li></ol><p>Recording starts by itself once you pedal, and a voice tells you what to do. It takes 12 seconds. A second recording from the front shows whether the knees swing sideways.</p></section>
    <section class="how"><h2>How far to trust it</h2><p>Compare two recordings rather than trust one number. On videos of a drawn rider whose angles are known, the knee read 5 to 7° too straight, but the difference between two saddle heights was right within 1°. Differences under 2° may be chance. The camera must stand in the same place both times: turning it 15° away from square changed the knee angle by up to 4°. No real rider has been measured against laboratory equipment yet.</p>
      <p>The ranges come from two papers: <a href="https://doi.org/10.1136/bmjsem-2021-001096">reference values of the Retül motion capture system</a>, printed in a study of mountain bikers, and <a href="https://doi.org/10.1016/j.smhs.2021.02.007">Holliday and Swart's review of road bike fitting</a>. People ride well outside them. If something hurts, see a bike fitter or a physiotherapist.</p>
      <p>The joints are found by <a href="https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose">RTMPose</a>, an open model that runs in this browser. <a href="https://github.com/oaustegard/experiments/tree/main/bike-fit">Code and test results</a></p></section></main>`;
}
function Thumb({ fit }) { const c = useRef(); useEffect(() => { let on = true; const v = fit.side || fit.front; createImageBitmap(v.flip.pictures[v.shots.straight]).then((img) => { if (on && c.current) { c.current.width = c.current.height = 144; paint(c.current.getContext("2d"), img, v, v.shots.straight, 144, { label: false }); } img.close(); }).catch(() => {}); return () => { on = false; }; }, [fit]); return html`<canvas ref=${c} class="thumb" aria-hidden="true"></canvas>`; }

/** Setting up, filming and measuring: one screen after the other. into: a fit that gets another view. */
function New({ into, view = "side" }) {
  const [fit, setFit] = useState(null), [kind, setKind] = useState(keep.get("kind", "road")), [crank, setCrank] = useState(keep.get("crank", 172.5)), [label, setLabel] = useState(""), [stage, setStage] = useState("setup"), [film, setFilm] = useState(null), [error, setError] = useState(""), [before, setBefore] = useState(null), p = useModel(), file = useRef();
  useEffect(() => { (async () => { if (into) { const f = await store.get(into); if (!f) return go("/"); setFit(f); setKind(f.kind); setCrank(f.crank); setLabel(f.label); } const all = await store.all().catch(() => []); if (!into) setLabel(all.length === 0 ? "Before" : all.length === 1 ? "After" : `Fit ${all.length + 1}`); setBefore(all.filter((f) => f.id !== into && f[view]).at(-1) || null); })(); }, [into, view]);
  const start = () => { wakeVoice(); wakeLean(); model().catch(() => {}); keep.set("kind", kind); keep.set("crank", crank); setError(""); setStage("camera"); };
  const chosen = (f) => { if (!f) return; model().catch(() => {}); keep.set("kind", kind); keep.set("crank", crank); setError(""); log("file", { type: f.type, mb: +(f.size / 1e6).toFixed(1) }); setFilm({ blob: f, roll: 0, source: "file" }); setStage("measure"); };
  const done = async (v) => {
    const f = fit ? { ...fit, [view]: v } : { id: Date.now().toString(36), label: label.trim() || day(Date.now()), date: Date.now(), kind, crank, [view]: v };
    try { await store.put(f); } catch (e) { log("save failed", { error: String(e) }); setError("The result could not be saved in this browser: " + e.message); setStage("setup"); return; } location.replace("#/fit/" + f.id);
  };
  const failed = (e) => { log("failed", { error: String(e), stack: e instanceof FitError ? undefined : String(e?.stack).slice(0, 600) }); setError(e?.name === "NotAllowedError" ? "The browser did not allow the camera. Allow it in the site settings, or use a video from this device." : e?.name === "NotFoundError" ? "No camera was found. You can use a video from this device." : e?.message || String(e)); setStage("setup"); };
  if (stage === "camera") return html`<${Camera} view=${view} before=${before} onDone=${(f) => { setFilm({ ...f, source: "camera" }); setStage("measure"); }} onFail=${failed} onCancel=${() => setStage("setup")} />`;
  if (stage === "measure") return html`<${Measuring} film=${film} view=${view} crank=${crank} onDone=${done} onFail=${failed} onCancel=${() => setStage("setup")} />`;
  return html`<main class="new"><p class="back"><a href=${into ? "#/fit/" + into : "#/"}>Back</a></p><h1>${view === "front" ? "Film from the front" : "Film from the side"}</h1>
    ${error && html`<p class="error" role="alert">${error}</p>`}
    ${view === "side" ? html`<${Setup} />` : html`<p>Put the camera straight ahead of the front wheel, about 3 metres away and at knee height. Both knees must be visible the whole time.</p>`}
    ${!fit && html`<form onSubmit=${(e) => { e.preventDefault(); start(); }}><label class="field"><span>Name</span><input type="text" value=${label} maxlength="40" onInput=${(e) => setLabel(e.target.value)} autocomplete="off" /></label>
      <${Choice} name="kind" label="Kind of riding" value=${kind} onChange=${setKind} options=${Object.entries(KINDS)} />
      <label class="field"><span>Crank length</span><select value=${crank} onChange=${(e) => setCrank(+e.target.value)}>${CRANKS.map((c) => html`<option value=${c} selected=${c === crank}>${c} mm</option>`)}</select></label><p class="note">It is printed on the inside of the crank arm. The page uses it as its ruler; angles do not depend on it.</p></form>`}
    <p class="acts"><button class="main" type="button" onClick=${start}>Open the camera</button><button type="button" onClick=${() => file.current.click()}>Use a video</button><input ref=${file} type="file" accept="video/*" hidden onChange=${(e) => { chosen(e.target.files[0]); e.target.value = ""; }} /></p>
    <p class="note">${p >= 2 ? "The joint model is ready." : p > 0 ? `Loading the joint model: ${Math.round(Math.min(1, p) * 100)}%` : "The first time, the page loads a 28 MB model that finds the joints."} A video from the camera app works too: 15 seconds of steady pedalling, not in slow motion.</p></main>`;
}

function Camera({ view, before, onDone, onFail, onCancel }) {
  const video = useRef(), lines = useRef(), cap = useRef(), [s, set] = useState({ phase: "opening" }), [user, setUser] = useState(keep.get("user", false)), [ghost, setGhost] = useState(!!before), ghostRef = useRef(), p = useModel();
  useEffect(() => {
    const c = (cap.current = new Capture(video.current, { view, pose: null, log, done: onDone, fail: (e) => { c.close(); onFail(e); }, on: (q) => { set(q); if (q.joints !== undefined || q.phase === "record") sketch(lines.current, q.joints, q.w, q.h); } }));
    model().then((m) => { m.reset(); c.pose = m; }, (e) => { c.close(); onFail(e); }); return () => c.close();
  }, []);
  useEffect(() => { keep.set("user", user); cap.current.open(user).catch((e) => { if (!cap.current.closed) { cap.current.close(); onFail(e); } }); }, [user]);
  useEffect(() => { if (!before || !ghost) return; const v = before[view], n = v.shots.straight; createImageBitmap(v.flip.pictures[n]).then((img) => { const c = ghostRef.current; if (!c) return; c.width = v.w; c.height = v.h; c.getContext("2d").drawImage(img, 0, 0, v.w, v.h); img.close(); }); }, [ghost, before]);
  const recording = s.phase === "record", text = recording ? "Keep pedalling" : s.phase === "opening" ? "Opening the camera" : s.hint || "";
  return html`<div class=${`stage ${user ? "mirror" : ""}`}><video ref=${video} muted playsinline></video>${before && ghost && !recording && html`<canvas ref=${ghostRef} class="ghost" aria-hidden="true"></canvas>`}<canvas ref=${lines} class="lines" aria-hidden="true"></canvas>
    <div class="say" role="status"><p class=${s.phase}>${text}</p>${recording && html`<b class="count">${Math.ceil(s.left)}</b>`}${!recording && p < 2 && html`<progress max="1" value=${Math.min(1, p)} aria-label="Loading the joint model"></progress>`}${!recording && s.lean != null && Math.abs(s.lean) > 3 && html`<small>The phone leans ${Math.round(Math.abs(s.lean))}°. The angles are corrected for it.</small>`}</div>
    <div class="tools"><button type="button" onClick=${onCancel}>Cancel</button>${!recording && html`<button type="button" onClick=${() => setUser(!user)}>${user ? "Back camera" : "Front camera"}</button>${before && html`<button type="button" aria-pressed=${ghost} onClick=${() => setGhost(!ghost)}>Show last fit</button>`}<button type="button" disabled=${s.phase === "opening"} onClick=${() => cap.current.record()}>Record now</button>`}</div></div>`;
}
// the joints as they are found, over the live picture
const BONES = [[5, 7], [7, 9], [6, 8], [8, 10], [5, 6], [11, 12], [5, 11], [6, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 24], [24, 20], [20, 15], [16, 25], [25, 21], [21, 16]];
function sketch(c, k, w, h) { if (!c) return; if (!k) { c.getContext("2d").clearRect(0, 0, c.width, c.height); return; } if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext("2d"), u = Math.max(w, h) / 260; x.clearRect(0, 0, w, h); x.lineCap = "round"; for (const [col, wd] of [["rgba(6,20,30,.5)", u * 1.9], ["#fff", u]]) { x.strokeStyle = col; x.lineWidth = wd; x.beginPath(); for (const [a, b] of BONES) if (k[a][2] > .3 && k[b][2] > .3) { x.moveTo(k[a][0], k[a][1]); x.lineTo(k[b][0], k[b][1]); } x.stroke(); } x.fillStyle = "#27b7ff"; for (const i of new Set(BONES.flat())) if (k[i][2] > .3) { x.beginPath(); x.arc(k[i][0], k[i][1], u * 1.1, 0, 7); x.fill(); } }

function Measuring({ film, view, crank, onDone, onFail, onCancel }) {
  const video = useRef(), canvas = useRef(), stop = useRef(new AbortController()), [share, set] = useState(0), [tap, setTap] = useState(null), p = useModel();
  useEffect(() => {
    let wake; navigator.wakeLock?.request("screen").then((w) => { wake = w; }, () => {});
    model().then((pose) => analyse(video.current, film.blob, pose, { view, crank, roll: film.roll, seconds: film.seconds, stop: stop.current.signal, log, blocked: () => new Promise((ok) => setTap(() => () => { video.current.play().catch(() => {}); setTap(null); ok(); })), onFrame: (c, k, s) => { const q = canvas.current; if (!q) return; if (q.width !== c.width || q.height !== c.height) { q.width = c.width; q.height = c.height; } sketch(q, k || [], c.width, c.height); const x = q.getContext("2d"); if (!k) x.clearRect(0, 0, q.width, q.height); x.globalCompositeOperation = "destination-over"; x.drawImage(c, 0, 0); x.globalCompositeOperation = "source-over"; set(s); } }))
      .then((v) => { v.source = film.source; if (film.source === "camera") say("Your fit is ready."); onDone(v); }).catch((e) => { if (e.name !== "AbortError") onFail(e); });
    return () => { stop.current.abort(); wake?.release?.().catch(() => {}); };
  }, []);
  return html`<div class="stage measuring"><video ref=${video} muted playsinline></video><canvas ref=${canvas} class="film" aria-hidden="true"></canvas><div class="say" role="status"><p>${tap ? "Tap Start to measure" : p < 2 ? "Loading the joint model" : "Finding the joints"}</p><progress max="1" value=${p < 1 ? p : share} aria-label="Progress"></progress></div><div class="tools">${tap && html`<button type="button" onClick=${tap}>Start</button>`}<button type="button" onClick=${onCancel}>Cancel</button></div></div>`;
}

function Fit({ id }) {
  const [fit, set] = useState(undefined), [others, setOthers] = useState([]), sure = useRef(); useEffect(() => { set(undefined); store.get(id).then((f) => set(f || null), () => set(null)); store.all().then((a) => setOthers(a.filter((f) => f.id !== id && f.side)), () => {}); }, [id]);
  if (fit === undefined) return null; if (!fit) return html`<main><h1>Not found</h1><p>This fit is not in this browser. <a href="#/">All fits</a></p></main>`;
  const save = (f) => { set(f); if (!f.example) store.put(f).catch((e) => log("save failed", { error: String(e) })); }, tips = advice(fit), s = fit.side, f = fit.front;
  const setCrank = (c) => save({ ...fit, crank: c, ...(s && { side: { ...s, r: rescale(s.r, c) } }), ...(f && { front: { ...f, r: rescale(f.r, c) } }) });
  return html`<main class="fit"><p class="back"><a href="#/">All fits</a></p><header><h1>${fit.example ? fit.label : html`<input class="title" aria-label="Name" value=${fit.label} maxlength="40" onChange=${(e) => save({ ...fit, label: e.target.value.trim() || fit.label })} />`}</h1><p class="note">${fit.example ? "An example with a drawn rider" : day(fit.date)}${s && html` · ${Math.round(s.r.m.cadence)} rpm`}</p></header>
    <div class="sheet"><div class="pictures">${s && html`<${Viewer} view=${s} />`}${!s && f && html`<${Viewer} view=${f} />`}</div>
    <div class="numbers">${s && html`<section><h2>What to change</h2>${tips.length ? html`<ol class="tips">${tips.map((t) => html`<li><b>${t.head}</b><p>${t.text}</p></li>`)}</ol>` : html`<p>Everything measured is in its range or close to it.</p>`}</section>
      <section><h2>Measured</h2><${Choice} name="fit-kind" value=${fit.kind} onChange=${(k) => save({ ...fit, kind: k })} options=${Object.entries(KINDS)} />${SIDE.map((q) => html`<${Measure} key=${q.key} q=${q} v=${s.r.m[q.key]} kind=${fit.kind} />`)}<label class="field inline"><span>Crank length</span><select value=${fit.crank} onChange=${(e) => setCrank(+e.target.value)}>${CRANKS.map((c) => html`<option value=${c} selected=${c === fit.crank}>${c} mm</option>`)}</select></label></section>`}</div></div>
    ${s && html`<${WhatIf} fit=${fit} key=${fit.crank} />`}
    ${f && html`<section class="front"><h2>Knees from the front</h2><div class="two">${s ? html`<${Viewer} view=${f} />` : null}<div><${KneePaths} r=${f.r} />${FRONT.map((q) => html`<${Measure} key=${q.key} q=${q} v=${f.r.m[q.key]} kind=${fit.kind} />`)}</div></div></section>`}
    <section class="next"><h2>Next</h2><p class="acts">${!fit.example && html`<a class="button" href=${`#/new/${id}/front`}>${f ? "Film the front again" : "Add the front view"}</a>`}${!fit.example && html`<a class="button" href="#/new">Record another fit</a>`}<${ShareButton} fits=${[fit]} />${!fit.example && html`<button type="button" onClick=${() => sure.current.showModal()}>Delete</button>`}</p>
    ${s && others.length > 0 && !fit.example && html`<p>Compare with ${others.map((o, i) => { const [a, b] = o.date < fit.date ? [o, fit] : [fit, o]; return html`${i ? ", " : ""}<a href=${`#/compare/${a.id}/${b.id}`}>${o.label}</a>`; })}</p>`}</section>
    <dialog ref=${sure} closedby="any"><form method="dialog"><p>Delete “${fit.label}”? Its pictures and numbers are only on this device.</p><p class="acts"><button value="no">Keep it</button><button class="danger" value="yes" onClick=${async () => { await store.remove(id); go("/"); }}>Delete</button></p></form></dialog></main>`;
}

function Compare({ a, b }) {
  const [fits, set] = useState(undefined), [still, setStill] = useState("straight"); useEffect(() => { set(undefined); Promise.all([store.get(a), store.get(b)]).then((f) => set(f.every((x) => x?.side) ? f : null), () => set(null)); }, [a, b]);
  if (fits === undefined) return null; if (!fits) return html`<main><h1>Not found</h1><p>One of these fits is not in this browser. <a href="#/">All fits</a></p></main>`;
  const [A, B] = fits, step = { straight: 36, bent: 0, forward: 18 }[still], both = A.front && B.front, change = (q, x, y) => { const d = Math.round(y) - Math.round(x); return Math.abs(y - x) < q.same ? "same" : `${d > 0 ? "+" : "−"}${Math.abs(d)}${q.unit}`; }, rows = [...SIDE.map((q) => [q, A.side.r.m[q.key], B.side.r.m[q.key]]), ...(both ? FRONT.map((q) => [q, A.front.r.m[q.key], B.front.r.m[q.key]]) : [])];
  return html`<main class="compare"><p class="back"><a href="#/">All fits</a></p><h1>${A.label} and ${B.label}</h1>${A.example && html`<p>An example with a drawn rider whose saddle was 40 mm too low. The numbers are what the page measured in the two videos.</p>`}
    <div class="pair">${fits.map((f, i) => html`<figure><${Viewer} compact view=${f.side} still=${still} flip=${i === 1 && A.side.r.way !== B.side.r.way} /><figcaption><a href=${"#/fit/" + f.id}>${f.label}</a>${!f.example && html`<small>${day(f.date)}</small>`}<span class="num">${Math.round(f.side.r.m.kneeMin)}–${Math.round(f.side.r.m.kneeMax)}°</span></figcaption></figure>`)}</div>
    <${Choice} name="still" value=${still} onChange=${setStill} options=${[["straight", "Leg straight"], ["bent", "Knee bent"], ["forward", "Crank forward"], ["moving", "Slow motion"]]} />
    <div class="two"><section><h2>What changed</h2><table class="changes"><thead><tr><th scope="col"><span class="unseen">Measure</span></th><th scope="col">${A.label}</th><th scope="col">${B.label}</th><th scope="col">Change</th></tr></thead><tbody>${rows.map(([q, x, y]) => html`<tr><th scope="row">${q.name}<${Bar} q=${q} values=${[x, y]} kind=${B.kind} /></th><td class=${judge(q, x, B.kind).state}>${show(q, x)}</td><td class=${judge(q, y, B.kind).state}><b>${show(q, y)}</b></td><td class="delta">${change(q, x, y)}</td></tr>`)}</tbody></table><p class="note">Green is inside the published range for this kind of riding (${KINDS[B.kind].toLowerCase()}). Orange is well outside it. “Same” means that the difference is smaller than the error of a recording.</p></section>
    <section><h2>Positions laid over each other</h2><${Stick} figures=${[[A.side.r.stroke, "was"], [B.side.r.stroke, "is"]]} step=${step ?? 36} way=${B.side.r.way} title="Two stick figures around the same bottom bracket" /><p class="key"><span class="was">${A.label}</span><span class="is">${B.label}</span></p><p class="note">Both are drawn around the bottom bracket at the same scale.</p></section></div>
    <p class="acts"><${ShareButton} fits=${fits} />${A.example && html`<a class="button main" href="#/new">Record your own</a>`}</p></main>`;
}

// ---- routes --------------------------------------------------------------------------------------------------------
function App() {
  const [at, set] = useState(location.hash); useEffect(() => { const f = () => { set(location.hash); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const [, page, a, b] = at.split("/"); useEffect(() => { log("screen", { page: page || "home" }); }, [page]);
  if (page === "new") return html`<${New} key=${at} into=${a} view=${b === "front" ? "front" : "side"} />`; if (page === "fit") return html`<${Fit} id=${a} />`; if (page === "compare") return html`<${Compare} a=${a} b=${b} />`; return html`<${Home} />`;
}
document.getElementById("app").textContent = ""; render(html`<${App} />`, document.getElementById("app"));
globalThis.bikeFit = { store };      // for the tests
