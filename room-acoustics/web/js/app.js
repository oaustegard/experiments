import { h, render } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import htm from "htm";
import { ABSORB, BANDS, BESIDE, DEPTH, TRUST, beats, mapAt, runs, standAt, suggest, toWall, wallLength } from "./acoustics.js";
import { NEEDED, SWEEP, WIDE, bell, curveOf, cuts, unevenWith, wav } from "./sound.js";
import { Legend, Plan, rulers } from "./plan.js";
import { Chart, Table } from "./chart.js";
import { PhotoDialog } from "./measure.js";
import { Recorder } from "./recorder.js";
import * as Rooms from "./rooms.js";

const html = htm.bind(h), QUERY = new URLSearchParams(location.search);
const log = (m, d) => { console.info("[bass-map]", m, d ?? ""); globalThis.Relay?.log?.(m, d); };

// ---- the worker ----------------------------------------------------------------------------------------------------
const worker = new Worker(new URL(`./worker.js${QUERY.get("engine") ? `?engine=${QUERY.get("engine")}` : ""}`, import.meta.url), { type: "module" }), waiting = new Map(), heard = new Set(); let serial = 0, engine = null;
worker.onmessage = ({ data }) => {
  if (data.type === "log") return log(data.data.m, data.data); if (data.type) { if (data.type === "engine") engine = data.data; heard.forEach((f) => f(data.type, data.data)); return; }
  const w = waiting.get(data.id); waiting.delete(data.id); if (!w) return; if (data.error) { log(`${w.job} failed`, { error: data.error }); w.no(new Error(data.error)); } else { if (!data.skipped && w.job !== "map") log(w.job, { ms: data.ms, kind: data.kind }); w.yes(data.skipped ? null : { ...data, result: data.result }); }
};
worker.onerror = (e) => { log("worker failed", { error: e.message, at: `${e.filename}:${e.lineno}` }); heard.forEach((f) => f("dead", e.message)); };
const ask = (job, args, move = []) => new Promise((yes, no) => { waiting.set(++serial, { yes, no, job }); worker.postMessage({ id: serial, job, args }, move); });

// ---- lengths -------------------------------------------------------------------------------------------------------
const FOOT = 0.3048, inches = (m) => Math.round(m / FOOT * 12), feet = (m) => { const n = inches(m); return n < 12 ? `${n}\u2033` : `${Math.floor(n / 12)}\u2032${n % 12 ? `\u00a0${n % 12}\u2033` : ""}`; };
const lengthIn = (unit) => (m) => (unit === "ft" ? feet(m) : `${m.toFixed(2)}\u00a0m`);
function lengthField(unit) {
  return function Length({ label, value, min, max, onChange }) {
    const split = (v) => (unit === "ft" ? [String(Math.floor(inches(v) / 12)), String(inches(v) % 12)] : [String(+v.toFixed(2))]), [text, setText] = useState(split(value)), mine = useRef(value), [bad, setBad] = useState(false);
    useEffect(() => { if (Math.abs(value - mine.current) > 1e-6) { mine.current = value; setText(split(value)); setBad(false); } }, [value]);
    const read = (t) => { const n = t.map((s) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")))); return unit === "ft" ? (n[0] + n[1] / 12) * FOOT : n[0]; }, fine = (v) => Number.isFinite(v) && (unit === "ft" ? inches(v) >= inches(min) && inches(v) <= inches(max) : v >= min - 1e-9 && v <= max + 1e-9);
    const type = (i) => (e) => { const t = text.slice(); t[i] = e.target.value; setText(t); const v = read(t); if (fine(v)) { mine.current = v; setBad(false); onChange(v); } }, leave = () => { const v = read(text); setBad(!fine(v)); };
    const box = (i, name, mode) => html`<input type="text" inputmode=${mode} autocomplete="off" enterkeyhint="done" aria-label=${`${label}, ${name}`} aria-invalid=${bad} value=${text[i]} onInput=${type(i)} onBlur=${leave} onFocus=${(e) => e.target.select()} />`;
    return html`<div class="field length" role="group" aria-label=${label}><span>${label}</span><div>${unit === "ft" ? html`${box(0, "feet", "numeric")}<i>ft</i>${box(1, "inches", "decimal")}<i>in</i>` : html`${box(0, "metres", "decimal")}<i>m</i>`}</div>${bad && html`<small class="wrong" role="alert">Between ${lengthIn(unit)(min)} and ${lengthIn(unit)(max)}</small>`}</div>`;
  };
}
const FIELD = { m: lengthField("m"), ft: lengthField("ft") };
const Choice = ({ name, label, value, options, onChange }) => html`<fieldset class="choice"><legend>${label}</legend><div>${options.map(([v, t]) => html`<label key=${v}><input type="radio" name=${name} checked=${value === v} onChange=${() => onChange(v)} /><span>${t}</span></label>`)}</div></fieldset>`;

const plain = (r) => ({ power: Array.from(r.power), wide: Array.from(r.wide), weight: r.weight, heard: r.heard, snr: Math.round(r.snr.reduce((a, b) => a + b, 0) / r.snr.length) });

// ---- recording one take --------------------------------------------------------------------------------------------
const WHY = {
  silent: "The microphone gave no sound. Check that this page may use it, and try again.", "no tone": "The test sound was not heard. Check that it is playing through the speaker, and turn it up.",
  weak: "The test sound came through, but its bass is weaker than the room's own noise. Turn the speaker up, or switch off fans and appliances.", partial: "Only part of the test sound was caught. Check that it is looping, and try again.", short: "The recording stopped too soon. Try again.",
};
let mic = null, idle = 0;
const release = () => { clearTimeout(idle); mic?.close(); mic = null; };
document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
/** Records until one whole test tone is in, at most `most` seconds. tell({ share, level, phase }) */
async function takeSound(tell, stopped, player) {
  clearTimeout(idle); if (!mic) { tell({ phase: "opening" }); mic = await Recorder.open(log); mic.onEnd = release; } player?.play();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), most = 2 * SWEEP.every + NEEDED + 1; tell({ phase: "still" }); await wait(1200); if (!mic) throw new Error("the microphone was closed"); mic.start(); let next = NEEDED + 0.3, r = null;
  while (!stopped()) {
    await wait(100); if (!mic) throw new Error("the microphone was closed"); tell({ phase: "recording", level: mic.level, share: Math.min(1, mic.seconds / (SWEEP.every + NEEDED)) });
    if (mic.seconds >= next) { const x = mic.samples(); r = (await ask("analyse", { samples: x, rate: mic.rate }, [x.buffer])).result; if (r.ok && (r.heard > 0.85 || mic.seconds > most - 5)) break; if (mic.seconds >= most) break; next = mic.seconds + 1.5; }
  }
  player?.pause(); if (mic) { mic.on = false; idle = setTimeout(release, 120000); } if (stopped()) return null;
  log("take", { ok: r?.ok, reason: r?.reason, heard: r?.heard, loops: r?.loops, clear: r?.clear && +r.clear.toFixed(0), seconds: r && +r.seconds.toFixed(1), peak: r && +r.peak.toFixed(4), clipped: r?.clipped, rate: mic?.rate, snr: r?.snr?.filter((_, i) => i % 7 === 0).map(Math.round) }); return r;
}
function useRecorder(source) {
  const [now, setNow] = useState(null), [problem, setProblem] = useState(null), stop = useRef(false);
  const record = async (id, done) => {
    if (now) { stop.current = true; return; } stop.current = false; setProblem(null); setNow({ id, phase: "opening", level: 0, share: 0 });
    try { const r = await takeSound((s) => setNow((n) => ({ ...n, ...s, id })), () => stop.current, source.current); if (r && !r.ok) setProblem({ id, text: WHY[r.reason] ?? WHY["no tone"] }); else if (r) { if (r.clipped) setProblem({ id, text: "The microphone was overloaded in places. If the result looks odd, turn the speaker down and record again." }); done(r); } }
    catch (e) { source.current?.pause(); release(); const no = /NotAllowed|Permission/i.test(`${e.name} ${e.message}`); log("recording failed", { error: String(e) }); setProblem({ id, text: no ? "This page is not allowed to use the microphone. Allow it in the browser's settings for this site, then try again." : `The microphone did not open (${e.message}). Close other apps that use it and try again.` }); }
    setNow(null);
  };
  return { now, problem, record };
}
const PHASE = { opening: "Opening the microphone", still: "Keep the phone still", recording: "Listening" };
const Meter = ({ now }) => html`<div class="meter" role="status"><span>${PHASE[now.phase]}</span><i style=${{ "--level": Math.min(1, Math.sqrt(now.level || 0)).toFixed(3) }}></i><progress max="1" value=${now.share || 0} aria-label="Recording"></progress></div>`;

// ---- the other device ----------------------------------------------------------------------------------------------
const soundUrl = (() => { let u; return () => (u ??= URL.createObjectURL(new Blob([wav(10)], { type: "audio/wav" }))); })();
function PlayPage() {
  const [on, setOn] = useState(false), a = useRef(); useEffect(() => { document.title = "Test sound for Bass Map"; }, []);
  return html`<main class="player"><h1>Test sound</h1><p class="lead">Connect this device to the speaker or speakers you want to place, start the sound and leave it looping. Then record with the other phone.</p>
    <audio ref=${a} src=${soundUrl()} loop controls onPlay=${() => { setOn(true); log("test sound on"); }} onPause=${() => { setOn(false); log("test sound off"); }}></audio>
    <div class="acts"><button type="button" class="main big" onClick=${() => { if (navigator.audioSession) navigator.audioSession.type = "playback"; return on ? a.current.pause() : a.current.play().catch((e) => log("play failed", { error: String(e) })); }}>${on ? "Stop" : "Play the test sound"}</button></div>
    <p>It is a hum that rises from 24 to 400 Hz in four and a half seconds, then a short pause. Set the volume you would use for music. A small speaker is silent at the start of each hum; do not turn it up to make up for that.</p>
    <p><a href=${soundUrl()} download="bass-map-test-sound.wav">Download the sound</a> as a WAV file of one minute, for a player without a browser.</p><p><a href="./">Back to the map</a></p></main>`;
}
function Source({ source, setSource, player, them }) {
  const url = new URL("?play", location.href.split(/[?#]/)[0]).href, [copied, setCopied] = useState("");
  const send = async () => { try { if (navigator.share) await navigator.share({ title: "Test sound for Bass Map", url }); else { await navigator.clipboard.writeText(url); setCopied("Copied"); } } catch (e) { if (e.name !== "AbortError") setCopied("Type the address in by hand"); } };
  return html`<${Choice} name="source" label="Test sound played by" value=${source} options=${[["other", "Another phone or computer"], ["this", "This device"]]} onChange=${setSource} />
    ${source === "other" ? html`<p>Open <a href="?play">${url.replace(/^https?:\/\//, "")}</a> on a device connected to ${them} and press play. <button type="button" class="link" onClick=${send}>${navigator.share ? "Send the address" : "Copy the address"}</button> <span role="status">${copied}</span></p>`
    : html`<p>The sound plays while you record. Use this on a computer or with a cable: an iPhone usually drops a Bluetooth or AirPlay speaker, or plays it at call quality, as soon as its microphone opens.</p>`}
    <audio ref=${player} src=${source === "this" ? soundUrl() : undefined} loop preload="none"></audio>`;
}

// ---- the page ------------------------------------------------------------------------------------------------------
const swing = (v) => (v == null || !Number.isFinite(v) ? "\u2013" : `${v.toFixed(1)} dB`), SIDES = ["top", "right", "bottom", "left"], KINDS = [["pair", "a pair"], ["one", "one speaker"], ["sub", "a subwoofer"]];
const round = (p) => p.map((v) => v.toFixed(3)).join(), sameRoom = (a, b) => !!a && a.every((v, i) => Math.abs(v / b[i] - 1) < 0.1);      // a size corrected by less than a tenth is still the room the recordings were made in
/** which room is shown, and which others there are; the page below starts afresh for each */
function Home() {
  const [room, setRoom] = useState(() => Rooms.first(/-(US|LR|MM)$/i.test(navigator.language ?? "") ? "ft" : "m")), [list, setList] = useState(() => Rooms.all().map(Rooms.brief)), [said, say] = useState(null), box = useRef();
  const show = (r, unit) => { setRoom({ ...r, unit }); setList(Rooms.all().map(Rooms.brief)); };
  const acts = {
    list, said, box, open: (id, unit) => { const r = Rooms.read(id); say(null); if (r) show(r, unit); else setList(Rooms.all().map(Rooms.brief)); },
    add: (unit) => { const r = Rooms.newRoom(Rooms.freeName("", Rooms.all().map((q) => q.name)), unit); say(null); log("room added"); show(r, unit); setTimeout(() => { box.current?.focus(); box.current?.select(); }); },
    drop: (id, unit) => { Rooms.remove(id); const r = Rooms.all()[0] ?? Rooms.newRoom("Room 1", unit); say(null); log("room deleted"); show(r, unit); },
    keep: (now) => { const rooms = [...Rooms.all().filter((r) => r.id !== now.id), now].sort((a, b) => a.made - b.made), a = document.createElement("a"); a.href = URL.createObjectURL(Rooms.toFile(rooms)); a.download = `bass-map-rooms-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); log("rooms to file", { rooms: rooms.length }); },
    take: async (file, unit) => {
      const r = file.size < 5e7 ? Rooms.fromFile(await file.text()) : null; log("rooms from file", r ? { added: r.added.length, same: r.same, full: r.full } : { refused: true }); if (!r) return say({ bad: true, text: "This is not a file of rooms saved from this page." });
      const names = r.added.map((q) => q.name || "a room without a name"); if (r.added.length) show(r.added[0], unit);
      say({ bad: r.full, text: [names.length && `Added ${LIST(names)}.`, r.same && `${r.same === 1 ? "One room was" : `${r.same} rooms were`} here already.`, r.full && "This browser has no space for the rest. Delete a room or some recordings, then load the file again."].filter(Boolean).join(" ") });
    },
  };
  return html`<${App} key=${room.id} first=${room} rooms=${acts} />`;
}
function RoomBar({ s, set, rooms, length, held }) {
  const file = useRef(), rows = [...rooms.list.filter((r) => r.id !== s.id), Rooms.brief(s)].sort((a, b) => a.made - b.made), n = s.takes.length + s.tune.length, title = (r) => `${r.name.trim() || "No name"}, ${r.size.slice(0, 2).map(length).join(" \u00d7 ")}`;
  return html`<div class="rooms">${rows.length > 1 && html`<label class="field"><span>Room</span><select value=${s.id} disabled=${held} onChange=${(e) => rooms.open(e.target.value, s.unit)}>${rows.map((r) => html`<option key=${r.id} value=${r.id}>${title(r)}</option>`)}</select></label>`}
    <label class="field"><span>Name of this room</span><input type="text" ref=${rooms.box} maxlength="60" autocomplete="off" enterkeyhint="done" value=${s.name} onInput=${(e) => set({ name: e.target.value })} /></label></div>
    <div class="acts"><button type="button" class="quiet" disabled=${held} onClick=${() => rooms.add(s.unit)}>New room</button><button type="button" class="link" disabled=${held} onClick=${() => { if (confirm(`Delete ${s.name.trim() || "this room"}${n ? ` and its ${n} recording${n > 1 ? "s" : ""}` : ""}?`)) rooms.drop(s.id, s.unit); }}>Delete this room</button></div>
    <details class="more"><summary>Keep a copy of your rooms</summary><p class="note">Rooms, with their furniture, openings and recordings, are saved in this browser as you go. Clearing the browser’s data deletes them, and Safari does so by itself after seven days of use without a visit here. A file keeps them safe, and moves them to another device.</p>
      <div class="acts"><button type="button" class="quiet" onClick=${() => rooms.keep(s)}>Save all rooms to a file</button><button type="button" class="quiet" disabled=${held} onClick=${() => file.current.click()}>Load rooms from a file</button><input type="file" ref=${file} accept=".json,application/json" hidden aria-label="File of rooms" onChange=${(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) rooms.take(f, s.unit); }} /></div></details>
    ${rooms.said && html`<p class=${rooms.said.bad ? "wrong" : "hint"} role="status">${rooms.said.text}</p>`}`;
}
function App({ first: begin, rooms }) {
  const [s, setS] = useState(begin), [unsaved, setUnsaved] = useState(false), [map, setMap] = useState(null), [busy, setBusy] = useState(true), [cpu, setCpu] = useState(engine === "cpu"), [dead, setDead] = useState(null), [chosen, setChosen] = useState("A"), [tap, setTap] = useState("speaker"), [photo, setPhoto] = useState(false), [judged, setJudged] = useState([]), [fitting, setFitting] = useState(null), [source, setSource] = useState("other"), player = useRef(), voice = useRecorder({ get current() { return source === "this" ? player.current : null; } });
  const set = (p) => setS((o) => ({ ...o, ...(typeof p === "function" ? p(o) : p) })), length = lengthIn(s.unit), Length = FIELD[s.unit], L = s.fitted?.L ?? s.size, gam = s.fitted?.gam ?? [ABSORB, ABSORB, ABSORB];
  useLayoutEffect(() => setUnsaved(!Rooms.save(s)), [s]);
  useEffect(() => { const f = (t, d) => { if (t === "engine") setCpu(d === "cpu"); if (t === "progress") setFitting((p) => (p == null ? p : d)); if (t === "dead") setDead(d); }; heard.add(f); return () => heard.delete(f); }, []);
  const { kind, find, seat, ear } = s, stand = s.stand[kind], pair = kind === "pair", sub = kind === "sub", forSeat = find === "seat", wall = !forSeat && !sub;
  const pieces = forSeat ? [] : s.pieces, openings = s.openings.map((o) => ({ ...o, ...fitHole(o, L) })), snap = (p) => standAt(p, L, s.off, s.pieces), speakers = s.at[kind].map((p) => (sub ? p : snap(p)));
  const ask0 = { L, gam, kind, find, seat, speakers: forSeat ? speakers : [], ear, stand, off: s.off, pieces, openings };
  useEffect(() => { let live = true; setBusy(true); ask("map", ask0).then((r) => { if (!r || !live) return; if (!map) log("first map", { ms: r.ms, kind: r.kind, best: +r.result.sorted[0].toFixed(2), typical: +r.result.sorted[r.result.sorted.length >> 1].toFixed(2) }); setMap(r.result); setBusy(false); }).catch((e) => setDead(e.message)); return () => { live = false; }; }, [JSON.stringify(ask0)]);
  // a recording belongs to the plan it was made in: what is placed, and where the other side stood
  const plan = `${kind}/${find}/${forSeat ? speakers.map(round).join("/") : round(seat)}`, ready = map && map.kind === kind && map.find === find ? map : null, now = forSeat ? [seat] : speakers, spread = (p, q) => Math.hypot((p[0] - q[0]) * L[0], (p[1] - q[1]) * L[1]);
  const here = s.takes.filter((t) => t.plan === plan && sameRoom(t.size, s.size) && (t.id !== "now" || t.at.map(round).join() === now.map(round).join())), key = here.map((t) => t.id + t.at.join() + t.n).join("/");
  useEffect(() => { let live = true; if (!here.length || !ready || busy) { if (!here.length) setJudged([]); return; } ask("judge", { L, gam, map: ready, takes: here, openings }).then((r) => live && r && setJudged(here.map((t, i) => ({ id: t.id, ...r.result[i] })))).catch(() => {}); return () => { live = false; }; }, [key, ready, busy]);
  const taken = here.filter((t) => t.id !== "now"), most = pair && !forSeat ? 3 : 5, fresh = ready ? suggest(ready, taken.length < most ? most - taken.length : 2, { taken: taken.map((t) => t.at) }) : [], used = new Set(taken.map((t) => t.id)), names = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((c) => !used.has(c));      // the places left keep their order, so they keep their letters
  const spots = [...taken.map((t) => ({ id: t.id, at: t.at, done: true, score: ready && mapAt(ready, t.at) })), ...fresh.map((f, i) => ({ id: names[i], at: f.at, score: f.score }))].sort((a, b) => (a.id < b.id ? -1 : 1));
  const showing = chosen === "now" || chosen === "seat" ? chosen : spots.some((p) => p.id === chosen) ? chosen : spots[0]?.id ?? "now", pick = spots.find((p) => p.id === showing) ?? spots[0], usable = pair ? true : !(forSeat ? speakers : [seat]).some((p) => spread(now[0], p) < 0.6), nowScore = ready && usable ? mapAt(ready, now) : null;
  const near = (at) => { const r = rulers(at, wall ? s.off : 0, L), far = (q) => `${q.from} wall ${length(q.m)}`; return r.length > 3 ? `one ${far(r[0])}, ${far(r[1])}; the other ${far(r[2])}, ${far(r[3])}` : r[0].wall == null ? r.map((q) => (q.between ? `${length(q.m)} between them` : `${q.from} wall ${length(q.m)}`)).join(", ") : at.length > 1 && r[0].wall !== r[1].wall ? r.map((q) => `${SIDES[q.wall]} wall ${length(q.m)} from the ${q.from}`).join(", ") : `${SIDES[r[0].wall]} wall, ${r.map((q) => `${length(q.m)} from the ${q.from}`).join(" and ")}`; };
  const move = (name, p, end) => {
    if (name === "seat") set({ seat: p }); else if (name.startsWith("piece")) { const i = +name.slice(5); set((o) => ({ pieces: o.pieces.map((q, j) => (j === i ? dropPiece(q, p, L) : q)) })); }
    else if (name.startsWith("gap")) { const t = toWall(p, L), i = +name.slice(3); hole(i, { wall: t.wall, u: t.along / wallLength(t.wall, L) }); }
    else { const i = +name.slice(7); set((o) => ({ at: { ...o.at, [kind]: o.at[kind].map((q, j) => (j === i ? (sub ? p : snap(p)) : q)) } })); }
    if (end) log(`${name} placed`, { at: p.map((v) => +v.toFixed(3)) });
  };
  const resize = (i, v) => set((o) => ({ size: o.size.map((q, j) => (j === i ? v : q)), fitted: null, ...(o.trust === "photo" && o.error ? { error: o.error.map((e, j) => (j === i ? 0.015 : e)) } : {}) })), piece = (i, q) => set((o) => ({ pieces: o.pieces.map((p, j) => (j === i ? fitPiece({ ...p, ...q }, L) : p)) })), putPiece = (i, w) => piece(i, w < 0 ? { wall: -1, at: [0.5, 0.5], turn: runs(s.pieces[i]) === 1 } : { wall: w, u: s.pieces[i].u ?? 0.5 });
  const hole = (i, q) => set((o) => ({ fitted: null, openings: o.openings.map((p, j) => { if (j !== i) return p; const n = { ...p, ...q }; return { ...n, u: fitHole(n, L).u }; }) })), addHole = (width, height) => set((o) => { const all = [...o.pieces, ...o.openings], spots = [0.5, 0.2, 0.8].flatMap((u) => [2, 1, 3, 0].map((wall) => ({ wall, u: fitHole({ wall, u, width, height }, L).u }))), at = spots.find((q) => !all.some((p) => p.wall === q.wall && Math.abs(p.u - q.u) * wallLength(q.wall, L) < (p.width + width) / 2)) ?? spots[0]; return { fitted: null, openings: [...o.openings, { ...at, width, height }] }; });
  const keepTake = (id, at) => (r) => {
    const up = (p, z) => [...p, z], t = { id, at, plan, kind, n: Date.now(), size: s.size, sources: forSeat ? speakers.map((p) => up(p, stand)) : pair ? at.map((p) => up(p, stand)) : [up(seat, ear)], phone: forSeat ? up(at[0], ear) : pair ? up(seat, ear) : up(at[0], stand), ...plain(r) };
    set((o) => ({ takes: [...o.takes.filter((q) => !(q.id === id && q.plan === plan && sameRoom(q.size, s.size))), t] })); setChosen(id);
  };
  const kept = s.takes.filter((t) => t.kind === kind && sameRoom(t.size, s.size)), stamp = kept.map((t) => t.n).join(), fitted = s.fitted?.key === stamp;
  const fit = async () => {
    setFitting(0); try {
      const r = await ask("fit", { L0: s.size, trust: s.trust === "photo" && s.error ? { scale: 0.01, axis: s.error.map((e) => Math.max(0.015, e)) } : TRUST[s.trust] ?? TRUST.guess, takes: kept, map: ask0, openings }), before = await ask("judge", { L: s.size, gam: [ABSORB, ABSORB, ABSORB], takes: kept, openings }), mean = (q) => q.reduce((a, b) => a + b.agree, 0) / q.length;
      const f = { L: r.result.L, gam: r.result.gam, agree: [mean(before.result), mean(r.result.places)], count: kept.length, key: stamp }; log("room corrected", { from: s.size, to: f.L.map((v) => +v.toFixed(3)), gam: f.gam.map((v) => +v.toFixed(4)), agree: f.agree.map((v) => +v.toFixed(3)), takes: kept.length }); set((o) => (o.size.join() === s.size.join() && JSON.stringify(o.openings) === JSON.stringify(s.openings) ? { fitted: f } : {}));
    } catch (e) { setDead(e.message); } setFitting(null);
  };
  const known = Object.fromEntries(judged.map((j) => [j.id, j])), have = new Set(here.map((t) => t.id)), rows = [...(usable ? [{ id: "now", at: now, score: nowScore }] : []), ...spots], ranked = judged.filter((j) => rows.some((r) => r.id === j.id)).sort((a, b) => a.score - b.score), best = ranked[0];
  const label = (id) => (id === "now" ? (forSeat ? "Your seat now" : pair ? "Where they are now" : "Where it is now") : id), them = pair ? "the speakers" : sub ? "the subwoofer" : "the speaker", pool = forSeat ? "seats in the room" : sub ? "places on the floor" : pair ? "pairs of places the page tried" : "places the page tried", high = forSeat || pair ? null : stand, first = spots[0];
  const unsure = ["width", "length", "height"].map((w, i) => (s.error?.[i] > 0.015 ? `${length(s.size[i] * s.error[i])} in ${w}` : null)).filter(Boolean);
  const change = (p) => { set(p); setChosen("A"); setTap((p.find ?? find) === "seat" ? "seat" : "speaker"); };
  if (dead) log("page stopped", { error: dead });
  return html`<main><header class="top"><h1>Bass Map</h1><p class="lead">A room makes some bass notes boom and swallows others, and moving a speaker changes which. This page simulates the sound waves in your room and shows where the bass is most even.</p></header>
    ${dead && html`<p class="error" role="alert">The simulation stopped: ${dead}. <button type="button" class="link" onClick=${() => location.reload()}>Reload the page</button></p>`}
    <div class="sheet"><section class="room" aria-labelledby="room"><div class="head"><h2 id="room">Your room</h2><${Choice} name="unit" label="Units" value=${s.unit} options=${[["m", "metres"], ["ft", "feet"]]} onChange=${(unit) => set({ unit })} /></div>
      <${RoomBar} s=${s} set=${set} rooms=${rooms} length=${length} held=${!!voice.now || fitting != null} />
      ${unsaved && html`<p class="wrong" role="alert">This browser did not save the last change: its storage is full or switched off. Save your rooms to a file before you close the page.</p>`}
      <div class=${`fields three ${s.unit}`}><${Length} key=${`w${s.unit}`} label="Width" value=${s.size[0]} min=${1.6} max=${16} onChange=${(v) => resize(0, v)} /><${Length} key=${`l${s.unit}`} label="Length" value=${s.size[1]} min=${1.6} max=${16} onChange=${(v) => resize(1, v)} /><${Length} key=${`h${s.unit}`} label="Height" value=${s.size[2]} min=${1.8} max=${6} onChange=${(v) => resize(2, v)} /></div>
      <div class="acts"><button type="button" onClick=${() => setPhoto(true)}>Measure from a photo</button></div>
      ${s.trust === "photo" ? html`<p class="note">Read from a photo${unsure.length ? `, give or take ${unsure.join(" and ")}` : ""}. The wall in the photo is the top wall of the plan.</p>` : html`<${Choice} name="trust" label="These sizes are" value=${s.trust} options=${[["tape", "measured"], ["guess", "a rough guess"]]} onChange=${(trust) => set({ trust, fitted: null })} />`}
      ${s.fitted && html`<p class="fitted">Corrected from ${s.fitted.count} recordings to <b>${s.fitted.L.map(length).join(" \u00d7 ")}</b>. <button type="button" class="link" onClick=${() => set({ fitted: null })}>Undo</button></p>`}
      <${Choice} name="kind" label="You are placing" value=${kind} options=${KINDS} onChange=${(k) => change({ kind: k })} />
      <${Choice} name="find" label="Find a place for" value=${find} options=${[["speaker", them], ["seat", "the seat"]]} onChange=${(f) => change({ find: f })} />
      <div class="where-to"><h3>Openings</h3><p class="note">Add doors you leave open, doorways without a door and wide openings to other rooms. A closed door counts as wall.</p>
        <ul class="furniture">${openings.map((o, i) => html`<li key=${i}><label class="field"><span>Opening ${i + 1}, wall</span><select value=${o.wall} onChange=${(e) => hole(i, { wall: +e.target.value })}>${SIDES.map((w, k) => html`<option value=${k}>${w}</option>`)}</select></label><${Length} key=${`ow${s.unit}`} label="Width" value=${o.width} min=${0.4} max=${16} onChange=${(width) => hole(i, { width })} /><${Length} key=${`oh${s.unit}`} label="Height" value=${o.height} min=${0.5} max=${6} onChange=${(height) => hole(i, { height })} /><button type="button" class="link" aria-label=${`Remove opening ${i + 1}`} onClick=${() => set((q) => ({ fitted: null, openings: q.openings.filter((_, j) => j !== i) }))}>Remove</button></li>`)}</ul>
        <div class="acts"><button type="button" class="quiet" onClick=${() => addHole(0.8, 2)}>Add a doorway</button><button type="button" class="quiet" onClick=${() => addHole(Math.min(2.4, 0.7 * L[0]), Math.min(2.4, L[2]))}>Add a wide opening</button></div></div>
      ${!forSeat && html`<div class="where-to"><h3>Furniture</h3><p class="note">${sub ? (pieces.length ? "The subwoofer is tried everywhere on the floor except where these pieces stand." : "The subwoofer is tried everywhere on the floor. Add furniture to keep those places out.") : pieces.length ? `Speakers are tried on these pieces and up to ${length(BESIDE)} beside them. Drag a piece anywhere in the room; near a wall it turns its back to it.` : "Speakers are tried along every wall. Add the furniture they can stand on or beside, against a wall or out in the room, to narrow that down."}</p>
        <ul class="furniture">${pieces.map((p, i) => html`<li key=${i}><label class="field"><span>Furniture ${i + 1}, place</span><select value=${p.wall} onChange=${(e) => putPiece(i, +e.target.value)}>${SIDES.map((w, k) => html`<option value=${k}>${w} wall</option>`)}<option value="-1">out in the room</option></select></label><${Length} key=${`f${s.unit}`} label="Length" value=${p.width} min=${0.3} max=${6} onChange=${(width) => piece(i, { width })} />${p.wall < 0 && html`<button type="button" class="link" aria-label=${`Turn furniture ${i + 1}`} onClick=${() => piece(i, { turn: !p.turn })}>Turn</button>`}<button type="button" class="link" aria-label=${`Remove furniture ${i + 1}`} onClick=${() => set((o) => ({ pieces: o.pieces.filter((_, j) => j !== i) }))}>Remove</button></li>`)}</ul>
        <div class="acts"><button type="button" class="quiet" onClick=${() => set((o) => { const free = [0, 2, 1, 3].find((w) => ![...o.pieces, ...o.openings].some((p) => p.wall === w)) ?? 0; return { pieces: [...o.pieces, { wall: free, u: 0.5, width: 1.2 }] }; })}>Add furniture</button></div></div>`}
      <details class="more"><summary>Heights and depth</summary><div class="fields"><${Length} key=${`e${s.unit}`} label="Your ears above the floor" value=${ear} min=${0.2} max=${2.2} onChange=${(v) => set({ ear: v })} /><${Length} key=${`s${kind}${s.unit}`} label=${`Middle of the ${sub ? "subwoofer" : "speaker"} above the floor`} value=${stand} min=${0.05} max=${2.4} onChange=${(v) => set((o) => ({ stand: { ...o.stand, [kind]: v } }))} />${!sub && html`<${Length} key=${`o${s.unit}`} label="Middle of the speaker to the wall behind it" value=${s.off} min=${0.08} max=${0.9} onChange=${(off) => set({ off })} />`}</div></details></section>
    <section class="where" aria-labelledby="where"><h2 id="where">${forSeat ? "Where to sit" : `Where to put ${them}`}</h2>
      <${Plan} size=${L} map=${ready} seat=${seat} speakers=${speakers} pieces=${pieces} openings=${openings} spots=${spots} chosen=${showing} wall=${wall} off=${s.off} sub=${kind === "sub"} tap=${tap} busy=${busy && cpu} stale=${busy || !ready} length=${length} onMove=${move} onChoose=${setChosen} />
      <${Legend} />
      ${ready && !spots.length ? html`<p class="note" role="status">${pair ? "No pair of places fits. A pair needs two places on one wall or one piece of furniture, 1 to 3.2 m apart and about equally far from your seat. Drag the seat to face the furniture, make the furniture longer, or move it out of any opening." : "No place fits. Move the furniture away from your seat and out of any opening."}</p>` : html`<${Choice} name="show" label=${forSeat ? "The best seats" : pair ? "The best pairs of places" : sub ? "The best places on the floor" : "The best places"} value=${showing} options=${[...spots.map((p) => [p.id, p.id]), ["now", "now"]]} onChange=${setChosen} />`}
      <div class="versus" aria-live="polite">${first && html`<div><h3>${pick.id === first.id && !pick.done ? `Place ${pick.id}, the best guess` : `Place ${pick.id}`}</h3><p class="num">${swing(pick.score)}</p><p>${near(pick.at)}</p></div>`}
        <div><h3>${label("now")}</h3><p class="num">${swing(nowScore)}</p><p>${nowScore != null && ready.sorted.length ? (beats(ready, nowScore) < 0.01 ? `the least even of the ${pool}` : `more even than ${Math.round(100 * beats(ready, nowScore))}% of the ${pool}`) : ""}</p></div></div>
      ${wall && first && nowScore != null && nowScore - first.score < 0.4 && html`<p class="hint">Moving ${them} makes little difference with the seat there. <button type="button" class="link" onClick=${() => change({ find: "seat" })}>Look for a better seat</button></p>`}
      <p class="note">The number says how much louder or quieter than even a typical bass note is, from 30 to 150 Hz. The loudest and quietest notes differ by much more. Lower is better.</p>
      ${wall && html`<p class="note">Distances run from the corner to the middle of the speaker, which is ${length(s.off)} out from the wall if it stands against one.</p>`}
      <p class="note">Drag ${LIST(["your seat", sub ? "the subwoofer" : "the speakers", ...(pieces.length ? ["the furniture"] : []), ...(openings.length ? ["the openings"] : [])])} to where they are now.${cpu ? " This browser gives the page no graphics processor, so each change takes a moment." : ""}</p>
      <${Choice} name="tap" label="A tap on the floor moves" value=${tap} options=${[["speaker", them], ["seat", "the seat"]]} onChange=${setTap} /></section></div>

    <section class="check" aria-labelledby="check"><h2 id="check">Check the places with a microphone</h2>
      <p>${forSeat ? `Leave ${them} in place. Play the test sound, carry the phone to each lettered place and record there at ear height.` : pair ? "Lay the phone where your head would be and play the test sound through both speakers. Record them where they are now, then move them to a lettered pair of places and record again." : html`Put ${them} <b>on your seat</b>, as near ear height as you can, and carry the phone to each lettered place. A sound takes the same path in both directions, so the phone picks up what you would hear with ${them} standing there, and you move ${sub ? "it" : "the speaker"} only once.`}</p>
      <${Source} source=${source} setSource=${setSource} player=${player} them=${them} />
      <ul class="spots">${rows.map((r) => { const j = known[r.id], n = voice.now?.id === r.id, p = voice.problem?.id === r.id; return html`<li key=${r.id} class=${best?.id === r.id && ranked.length > 1 ? "best" : ""}><button type="button" class="tag" onClick=${() => setChosen(r.id)} aria-label=${`Show ${label(r.id)} on the plan`}>${r.id === "now" ? "\u2022" : r.id}</button><div class="place"><b>${r.id === "now" ? label("now") : near(r.at)}</b><small>${r.id === "now" ? near(r.at) : high ? `${length(high)} above the floor` : ""}</small></div>
        <dl><div><dt>predicted</dt><dd>${swing(r.score)}</dd></div><div><dt>recorded</dt><dd>${j ? swing(j.score) : have.has(r.id) ? "\u2026" : "\u2013"}</dd></div></dl>
        <button type="button" class=${n ? "rec on" : "rec"} disabled=${(voice.now && !n) || fitting != null} onClick=${() => voice.record(r.id, keepTake(r.id, r.at))}>${n ? "Stop" : have.has(r.id) ? "Again" : "Record"}</button>${n && html`<${Meter} now=${voice.now} />`}${p && html`<p class="wrong" role="alert">${voice.problem.text}</p>`}
        ${j && html`<details class="more"><summary>What the phone heard</summary><${Chart} label=${`Level from 30 to 150 hertz, recorded and predicted, ${label(r.id)}`} from=${30} to=${150} lines=${[{ name: "recorded", kind: "first", hz: BANDS, db: j.measured, sure: j.weight }, { name: "predicted", kind: "second", hz: BANDS, db: j.modelled }]} /></details>`}</li>`; })}</ul>
      ${ranked.length > 1 && html`<p class="verdict">Most even so far: <b>${label(best.id)}</b>, ${swing(best.score)} recorded.</p>`}
      ${kept.length >= 3 && html`<div class="correct"><p>${fitted ? html`The simulated room now matches the recordings with a score of <b>${s.fitted.agree[1].toFixed(2)}</b>, up from ${s.fitted.agree[0].toFixed(2)} (1 is perfect).${s.fitted.agree[1] < 0.4 ? " That is a poor match: an opening missing from the plan, a room that is not a box or a mark in the wrong place can cause it. Trust the recordings more than the map." : ""}` : `${kept.length} recordings are enough to correct the room's size and how much its walls absorb. The map is then drawn again, and its numbers come closer to your room's. To choose a place, trust the recordings first.`}</p>
        ${!fitted && html`<button type="button" class="main" disabled=${fitting != null || !!voice.now} onClick=${fit}>${fitting != null ? "Correcting the room" : "Correct the room"}</button>`}${fitting != null && html`<progress max="1" value=${fitting} aria-label="Correcting the room"></progress>`}</div>`}
      ${s.takes.length > 0 && html`<div class="acts"><button type="button" class="link" onClick=${() => { if (confirm("Delete every recording of a place, for speakers, subwoofer and seats?")) { set({ takes: [], fitted: null }); setJudged([]); log("takes deleted"); } }}>Delete ${s.takes.length > 1 ? `all ${s.takes.length} recordings` : "the recording"}</button></div>`}</section>

    <${Tune} s=${s} set=${set} voice=${voice} them=${them} pair=${pair} where=${`${speakers.map(round).join("/")} ${round(seat)}`} blocked=${fitting != null} />
    <section class="about" aria-labelledby="about"><h2 id="about">How far to trust it</h2>
      <p>The method was tested on <a href="https://github.com/oaustegard/experiments/blob/main/room-acoustics/RESULTS.md">four measured rooms</a> in Denmark, which were closed, rectangular and nearly empty. The numbers are how uneven the bass was at the listener; lower is better. The listener’s ears were only 20 cm above the floor in those measurements, so ears at seat height are untested.</p>
      <div class="scroll"><table class="cuts"><thead><tr><th scope="col">Placing</th><th scope="col">Typical place</th><th scope="col">First suggestion</th><th scope="col">Best recorded</th><th scope="col">Best there is</th></tr></thead><tbody>${TESTED.map((r) => html`<tr><th scope="row">${r[0]}</th>${r.slice(1).map((v) => html`<td>${v}</td>`)}</tr>`)}</tbody></table></div>
      <p>\u201cBest recorded\u201d is the most even of the first five suggestions, or of the first three for a pair. A range runs from a room of known size to one with the errors in size a photo can give. Two speakers already even each other out, so a pair gains the least from moving.</p>
      <p>The simulation treats your room as a bare box with the openings you add. It ignores what furniture does to the sound, and an L-shaped room can make the map wrong. The space behind an opening is treated as large and open. That is close enough for a doorway, but behind a wide opening a small bare room or hallway would change the bass too. The recordings matter more in all these cases. Openings were tested against finer simulations only, because no measured room with one was available. No real phone or furnished room has been tested against it yet.</p>
      <p class="note">Rooms, photos and recordings stay on this device.</p></section>
    <${PhotoDialog} open=${photo} onClose=${() => setPhoto(false)} Length=${Length} show=${length} log=${log} onUse=${({ size, error }) => { set({ size: size.map((v, i) => Math.min(i < 2 ? 16 : 6, Math.max(i < 2 ? 1.6 : 1.8, v))), error, trust: "photo", fitted: null }); }} /></main>`;
}
const LIST = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`), hold = (v, half) => Math.min(1 - Math.min(0.5, half), Math.max(Math.min(0.5, half), v));
/** an opening no wider than its wall and no higher than the room, inside the wall's ends */
const fitHole = (o, L) => { const n = wallLength(o.wall, L), width = Math.min(o.width, n); return { width, height: Math.min(o.height, L[2]), u: hold(o.u, width / n / 2) }; };
/** furniture kept inside the room */
const fitPiece = (p, L) => { if (p.wall >= 0) return { ...p, u: hold(p.u, p.width / wallLength(p.wall, L) / 2) }; const a = runs(p); return { ...p, at: p.at.map((v, i) => hold(v, (i === a ? p.width : DEPTH) / 2 / L[i])) }; };
/** furniture let go at p: against the wall if it is close to one, or else out in the room, the way round it was */
const dropPiece = (q, p, L) => { const t = toWall(p, L), n = wallLength(t.wall, L), d = [p[1] * L[1], (1 - p[0]) * L[0], (1 - p[1]) * L[1], p[0] * L[0]][t.wall]; return fitPiece(d < DEPTH / 2 + 0.25 ? { wall: t.wall, u: t.along / n, width: q.width } : { wall: -1, at: p, turn: runs(q) === 1, width: q.width }, L); };
const TESTED = [["one speaker, against a wall", "3.4 dB", "2.5 dB", "2.1 dB", "1.8 dB"], ["a pair on one wall", "3.0 dB", "2.6\u20132.7 dB", "2.5\u20132.6 dB", "2.1 dB"], ["a subwoofer, anywhere", "3.6 dB", "2.5 dB", "2.1 dB", "1.7 dB"]];

// ---- tuning --------------------------------------------------------------------------------------------------------
function Tune({ s, set, voice, them, pair, where, blocked }) {
  const T = s.tune.filter((t) => t.kind === s.kind && sameRoom(t.size, s.size)), moved = T.some((t) => t.where !== where), powers = T.map((t) => t.wide), sure = WIDE.map((f) => { const i = BANDS.findIndex((b) => b >= f), w = (t) => t.weight[i < 0 ? BANDS.length - 1 : i]; return T.length ? Math.min(...T.map(w)) : 1; }), c = T.length ? curveOf(powers) : null, list = c ? cuts(c.db, c.trend, { weight: sure }) : [];
  const zero = c && c.trend.reduce((a, b) => a + b, 0) / c.trend.length, raw = c && c.db.map((v) => v - zero), after = raw && raw.map((v, i) => v + list.reduce((q, b) => q + bell(b, WIDE[i]), 0)), mean = (f) => T.reduce((a, t) => a + f(t), 0) / T.length, n = voice.now?.id === "tune", p = voice.problem?.id === "tune";
  const lines = c && [{ name: "as it is", kind: "first", hz: WIDE, db: raw, sure }, ...(list.length ? [{ name: "with the cuts", kind: "second", hz: WIDE, db: after, sure }] : [])];
  return html`<section class="tune" aria-labelledby="tune"><h2 id="tune">Tune the bass where you sit</h2>
    <p>Put ${them} in ${pair ? "their final places" : "its final place"}, play the test sound and record at your seat, with the phone where your head would be. One recording is enough for one seat. If several people listen, record at each seat, and the cuts become a compromise between them.</p>
    <div class="acts"><button type="button" class=${n ? "rec on" : "rec"} disabled=${(voice.now && !n) || blocked} onClick=${() => voice.record("tune", (r) => set((o) => ({ tune: [...o.tune, { ...plain(r), kind: s.kind, size: s.size, where }] })))}>${n ? "Stop" : T.length ? "Record another" : "Record at your seat"}</button>${T.length > 0 && html`<button type="button" class="link" onClick=${() => set((o) => ({ tune: o.tune.filter((t) => !T.includes(t)) }))}>Start again</button>`}</div>${moved && html`<p class="hint">Your seat or ${them} moved on the plan after ${T.length > 1 ? "these recordings were" : "this recording was"} made. If the real ones moved too, start again.</p>`}${n && html`<${Meter} now=${voice.now} />`}${p && html`<p class="wrong" role="alert">${voice.problem.text}</p>`}
    ${c && html`<${Chart} label="Level at your seat from 30 to 300 hertz, as it is and with the suggested cuts" from=${30} to=${300} lines=${lines} marks=${list.map((b, i) => ({ hz: b.f, text: String(i + 1) }))} />
      ${list.length ? html`<div class="scroll"><table class="cuts"><caption>Cuts for a parametric equaliser, from ${T.length} recording${T.length > 1 ? "s" : ""}</caption><thead><tr><th scope="col">Filter</th><th scope="col">Frequency</th><th scope="col">Gain</th><th scope="col">Q</th></tr></thead><tbody>${list.map((b, i) => html`<tr><th scope="row">${i + 1}</th><td>${b.f.toFixed(0)} Hz</td><td>${"\u2212"}${Math.abs(b.gain).toFixed(1)} dB</td><td>${b.q.toFixed(1)}</td></tr>`)}</tbody></table></div>
        <p>With these cuts the bass at your seat is uneven by <b>${swing(mean((t) => unevenWith(t.power, list, t.weight)))}</b> instead of ${swing(mean((t) => unevenWith(t.power, [], t.weight)))}. Quiet notes are left alone, because the sound cancels itself at your seat there and more power would not fill the gap. Moving ${them} can.</p>` : html`<p>No peak stands out enough to cut. The bass at your seat is uneven by <b>${swing(mean((t) => unevenWith(t.power, [], t.weight)))}</b>.</p>`}
      <${Table} lines=${lines} from=${30} to=${300} head="Hz" />`}</section>`;
}

render(QUERY.has("play") ? html`<${PlayPage} />` : html`<${Home} />`, document.getElementById("app"));
// a cached copy of an older build loads itself again, once
fetch("build.json", { cache: "no-store" }).then((r) => r.json()).then(({ build }) => { if (build !== globalThis.BUILD && sessionStorage.getItem("bass-map:reloaded") !== build) { log("newer build", { build, page: globalThis.BUILD }); sessionStorage.setItem("bass-map:reloaded", build); location.reload(); } }).catch(() => {});
log("page ready", { play: QUERY.has("play"), gpu: !!navigator.gpu, mic: !!navigator.mediaDevices?.getUserMedia, touch: navigator.maxTouchPoints });
