// ---- Running the programs
// The page that includes this supplies programs(), which returns { RAVEN, DARKROOM } as compiled modules, and POINTER, the
// number of bytes in which its COBOL compiler keeps an address.
let modules, stopped = false, turn = 0, crew = [];
// Drops a picture in progress: its programs end, so render() never gets another answer from them
function abandon() { turn++; for (const p of crew) p.worker.terminate(); crew = []; }
const jobLog = [], log = line => { jobLog.push(line); $("jobs").textContent = jobLog.join("\n"); $("jobs").scrollTop = 1e6; note(line); };
const line = (job, ms, more = "") => log(`${job.padEnd(9)}${(ms / 1000).toFixed(2).padStart(7)} s  ${more}`.trimEnd());

class Program {
  constructor(name) {
    this.name = name; this.waiting = new Map(); this.next = 1;
    const url = URL.createObjectURL(new Blob([source(name.toLowerCase() + "-js"), "\n", source("worker-js")], { type: "text/javascript" }));
    this.worker = new Worker(url);
    this.worker.onmessage = ({ data }) => {
      if (data.say !== undefined) return log("           " + data.say.trim());
      const { ok, no } = this.waiting.get(data.id); this.waiting.delete(data.id);
      data.error ? no(new Error(data.error)) : ok(data);
    };
    this.worker.onerror = e => { for (const { no } of this.waiting.values()) no(new Error(e.message || "a program could not start")); };
  }
  send(message, move = []) { return new Promise((ok, no) => { const id = this.next++; this.waiting.set(id, { ok, no }); this.worker.postMessage({ id, ...message }, move); }); }
  start() { return this.send({ name: this.name, module: modules[this.name], pointer: POINTER }); }
  run(job, args, read, write) { return this.send({ job, args, read, write }, (write || []).map(w => w[2])); }
}
const TABLE = { LAND: 1, SHADE: 2, OPEN: 3, SKY: 4, VERTEX: 5, TRIANGLE: 6, NODE: 7, COUNTS: 8, STRIP: 9 };
const copy = async (from, to, table, size) => { const { out } = await from.run("", [], [[table, 0, size]]); await to.run("", [], [], [[table, 0, out[0]]]); };

// Hands the tasks to the programs one at a time, so that a fast one gets more of them
async function share(programs, tasks, work) {
  let next = 0;
  await Promise.all(programs.map(async p => { while (next < tasks.length && !stopped) await work(p, tasks[next++]); }));
}
const steps = (from, to, by) => { const r = []; for (let a = from; a <= to; a += by) r.push([a, Math.min(to, a + by - 1)]); return r; };

async function render() {
  const status = text => { $("status").textContent = text; };
  abandon();
  const mine = turn;
  stopped = false; $("stop").hidden = $("more").hidden = true; $("stop").disabled = false; delete facts.print;
  const t0 = performance.now(), since = () => ((performance.now() - t0) / 1000).toFixed(0) + " s";
  const small = matchMedia("(pointer: coarse)").matches || innerWidth < 700, cores = navigator.hardwareConcurrency || 2;
  const [W, H] = small || cores < 6 ? [960, 600] : [1440, 900];
  const count = Math.max(1, Math.min(small ? 3 : 7, cores - 1));
  const canvas = $("view"), pen = canvas.getContext("2d", { alpha: false }); canvas.width = W; canvas.height = H;
  note("start", { W, H, count, cores });

  modules = await programs(status);
  const ravens = Array.from({ length: count }, () => new Program("RAVEN")), room = new Program("DARKROOM");
  crew = [...ravens, room];
  await Promise.all([...ravens, room].map(p => p.start()));
  log(`           ${count} ${count === 1 ? "copy" : "copies"} of RAVEN and one of DARKROOM started`);
  const first = ravens[0], second = ravens[1] || first;

  // The sky and the bare land, in slices
  status("Computing the sky and raising the mountains");
  const spent = { SKY: 0, LAND: 0 }, ROW = { SKY: 6144, LAND: 6000 }, slices = { SKY: [], LAND: [] };
  const tasks = [...steps(0, 255, 16).map(r => ["SKY", r]), ...steps(0, 2063, 86).map(r => ["LAND", r])];
  await share(ravens, tasks, async (p, [job, [a, b]]) => {
    const { ms, out } = await p.run(job, [a, b], [[TABLE[job], a * ROW[job], (b - a + 1) * ROW[job]]]);
    spent[job] += ms; slices[job].push([TABLE[job], a * ROW[job], out[0]]);
  });
  for (const p of ravens) for (const [t, at, data] of slices.SKY) await p.run("", [], [], [[t, at, data.slice(0)]]);
  await first.run("", [], [], slices.LAND);
  line("SKY", spent.SKY, "the color of the sky in every direction"); line("LAND", spent.LAND, "mountains from layers of noise");
  await Promise.all(ravens.map(p => p.run("AMBIENT")));

  // One copy lets it rain while another builds the bird
  const rain = async () => {
    let ms = 0;
    for (const [a, b] of steps(1, 2200000, 50000)) { ms += (await first.run("RAIN", [a, b])).ms; status(`Raindrops eroding the mountains: ${b.toLocaleString("en")} of 2,200,000`); }
    line("RAIN", ms, "2.2 million drops wear the mountains down");
    line("SHADOWS", (await first.run("SHADOWS")).ms, "where the mountains shade each other");
  };
  const bird = async () => {
    line("MODEL", (await second.run("MODEL")).ms, "the raven and its rock, as triangles");
    line("TREE", (await second.run("TREE")).ms, "sorts the triangles so that rays find them fast");
  };
  await Promise.all([rain(), bird()]);
  const counts = new Int32Array((await second.run("", [], [[TABLE.COUNTS, 0, 16]])).out[0]);
  status("Sharing the scene between the programs");
  for (const p of ravens) {
    if (p !== first) for (const t of ["LAND", "SHADE", "OPEN"]) await copy(first, p, TABLE[t], 12384000);
    if (p !== second) for (const [t, size] of [["VERTEX", counts[0] * 32], ["TRIANGLE", counts[1] * 20], ["NODE", counts[2] * 32], ["COUNTS", 16]]) await copy(second, p, TABLE[t], size);
  }

  // The picture, in strips of 16 rows
  await room.run("OPEN", [W, H]);
  $("stop").hidden = false;
  let developing = null, shown = 0;
  const develop = async () => {
    const { out } = await room.run("DEVELOP", [], [[2, 0, W * H * 4]]), pixels = new Uint8ClampedArray(out[0]);
    pen.putImageData(new ImageData(pixels, W, H), 0, 0); shown = performance.now(); developing = null;
    return pixels;
  };
  const strips = steps(0, H - 1, 16);
  let samples = 0, target = 16;
  for (let pass = 0; ; pass++) {
    const n = pass < 2 ? 1 : Math.min(8, 2 ** (pass - 1)), began = performance.now();
    let done = 0;
    await share(ravens, strips, async (p, [a, b]) => {
      const { out } = await p.run("PAINT", [W, H, a, b, n, pass], [[TABLE.STRIP, 0, (b - a + 1) * W * 12]]);
      await room.run("EXPOSE", [a, b, n], [], [[1, 0, out[0]]]);
      done++;
      status(`Pass ${pass + 1}: strip ${done} of ${strips.length}. ${samples} of ${target} rays per pixel done, ${since()}.`);
      if (!developing && performance.now() - shown > (pass ? 5000 : 500)) developing = develop();
    });
    if (stopped) break;
    samples += n;
    if (developing) await developing;
    const pixels = await develop();
    line("PAINT", performance.now() - began, `pass ${pass + 1}, ${n} ${n === 1 ? "ray" : "rays"} per pixel`);
    if (pass === 0) {
      let h = 0x811c9dc5;
      for (let i = 0; i < pixels.length; i++) h = Math.imul(h ^ pixels[i], 0x01000193);
      const print = (h >>> 0).toString(16).padStart(8, "0"), same = print === { 960: "14688c7e", 1440: "1c1cc2dc" }[W];
      facts.print = `Fingerprint of the first pass at ${W} × ${H}: <code>${print}</code>, ${same ? "<b>the same</b> as on the computer that built this page" : "<b>different</b> from the computer that built this page"}`;
      showFacts(); note("fingerprint", { print, same, W, H, s: since() });
      $("save-picture").hidden = false;
    }
    if (samples >= 64) break;
    if (samples >= target) {
      target = 64; $("stop").hidden = true; $("more").hidden = false;
      status(`Paused: ${samples} rays per pixel, ${since()}.`); note("paused", { samples, s: since() }); showFacts();
      await new Promise(go => $("more").addEventListener("click", go, { once: true }));
      if (mine !== turn) return;
      $("more").hidden = true; $("stop").hidden = false;
    }
  }
  if (developing) await developing;
  if (stopped) await develop();
  $("stop").hidden = true;
  status(stopped ? `Stopped after ${since()}, with ${samples} ${samples === 1 ? "ray" : "rays"} per pixel.` : `Finished: ${samples} rays per pixel, ${since()}.`);
  abandon();
  showFacts();
}

