// hard.mjs gold            -> checks every known-good answer passes, writes prompts to stdout as JSON
// hard.mjs grade < JSON    -> [{id, split, task, doc}] in, [{id, problems}] out. Reads documents with the app's own code.
import { parse, plainText } from './src/doc/index.ts';
import { evaluateTable } from './src/doc/formula.ts';
import { lintSheet } from './src/apps/sheet/lint.ts';
import { lintDeck } from './src/apps/deck/lint.ts';
import { lintDiagram } from './src/apps/diagram/lint.ts';
import { readCal, occurrences, dayOf, clockMinutes } from './src/apps/cal/model.ts';
import { kindOf, linesOf, edgesOf, lanesFlow, setNames, branchOf } from './src/apps/diagram/model.ts';
import { slidesOf, settingsOf } from './src/apps/deck/model.ts';
import { readDrawing } from './src/apps/draw/model.ts';
import fs from 'node:fs';

const n = (s) => String(s ?? '').toLowerCase().replace(/\\/g, '').replace(/(\d),(?=\d{3})/g, '$1').replace(/[.,;:!]/g, ' ').replace(/\s+/g, ' ').trim();
const has = (s, w) => w.toLowerCase().split(' ').every((x) => n(s).includes(x));
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.006;
const same = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
const lints = (f, text) => { try { return f(text).map((x) => `${x.kind}: ${x.words}`); } catch (e) { return ['LINT CRASHED ' + String(e).slice(0, 80)]; } };

function model(d, text, P) {
  const doc = parse(text); const at = doc.blocks.findIndex((b) => b.k === 'table');
  if (doc.head.app && doc.head.app !== 'sheet') P.push(`app is ${doc.head.app}, a spreadsheet was asked for`);
  if (at < 0) return P.push('no table is drawn');
  P.push(...lints(lintSheet, text));
  const calc = (t, extra) => { const e = evaluateTable(t, 60000); return Object.values(e).flatMap((v) => Array.isArray(v) ? v.flat(3) : []).concat(extra ?? []); };
  const vals = (t) => { const e = evaluateTable(t, 60000); const out = []; const walk = (v, k) => { if (typeof v === 'number') out.push(v); else if (v instanceof Map) v.forEach((x) => walk(x, k + 1)); else if (Array.isArray(v)) v.forEach((x) => walk(x, k + 1)); else if (v && typeof v === 'object' && k < 3) Object.values(v).forEach((x) => walk(x, k + 1)); }; walk(e, 0); return out; };
  const want = (it, fx, tax) => { const c = it.map(([, u, p, k]) => u * (p - k)); const tot = c.reduce((a, b) => a + b, 0); const pre = tot - fx; return { c, tot, pre, tax: pre * tax / 100, net: pre * (1 - tax / 100) }; };
  const need = (v, w, note) => { w.c.forEach((x, i) => { if (!v.some((y) => near(y, x))) P.push(`${note}no cell works out to ${d.items[i][0]}'s contribution ${x}`); }); for (const k of ['tot', 'pre', 'tax', 'net']) if (!v.some((y) => near(y, w[k]) || (k === 'tax' && near(y, -w[k])))) P.push(`${note}no cell works out to ${{ tot: 'total contribution', pre: 'profit before tax', tax: 'the tax', net: 'profit after tax' }[k]} ${+w[k].toFixed(2)}`); };
  const t = doc.blocks[at];
  need(vals(t), want(d.items, d.fixed, d.tax), '');
  if (P.length) return;
  // Change one input at a time, as the reader would, and see whether the answers follow.
  const raw = JSON.stringify(t);
  const swap = (test, to) => { const c = JSON.parse(raw); let k = 0; for (const r of c.rows) { const cells = r.cells ?? r; const words = JSON.stringify(cells); for (let i = 0; i < cells.length; i++) { const cell = cells[i]; const s = typeof cell === 'string' ? cell : Array.isArray(cell) ? plainText(cell) : plainText(cell.runs ?? []); if (test(s.trim(), words)) { const now = to(s); if (typeof cell === 'string') cells[i] = now; else if (Array.isArray(cell)) cells[i] = [{ t: now }]; else cell.runs = [{ t: now }]; k++; } } } return k ? c : null; };
  const num = (s) => parseFloat(s.replace(/[^\d.-]/g, ''));
  const lit = (s) => s && !s.startsWith('=') && /\d/.test(s) && !/[a-z]{4}/i.test(s);
  const [nm, u] = d.items[1];
  const a = swap((s, row) => lit(s) && num(s) === u && row.toLowerCase().includes(nm.toLowerCase()), () => String(u * 2));
  if (!a) P.push(`no cell holds ${nm}'s units, so they cannot be changed`); else need(vals(a), want(d.items.map((x, i) => i === 1 ? [x[0], u * 2, x[2], x[3]] : x), d.fixed, d.tax), `after doubling ${nm}'s units: `);
  const f = swap((s) => lit(s) && Math.abs(num(s)) === d.fixed, (s) => s.replace(/[\d,.]+/, String(d.fixed + 100)));
  if (!f) P.push('no cell holds the fixed costs'); else need(vals(f), want(d.items, d.fixed + 100, d.tax), 'after raising fixed costs: ');
  const x = swap((s) => lit(s) && (num(s) === d.tax || near(num(s) * 100, d.tax)), (s) => (num(s) === d.tax ? s.replace(/[\d.]+/, '20') : '0.2'));
  if (!x) P.push('no cell holds the tax rate, so it cannot be changed'); else need(vals(x), want(d.items, d.fixed, 20), 'after setting tax to 20%: ');
}

function rota(d, text, P) {
  const v = readCal(parse(text), 'Asia/Tokyo');
  if (v.gantt) P.push('drawn as a Gantt schedule, a calendar was asked for');
  if (v.zone !== d.zone) P.push(`time zone is ${v.zone || 'missing'}, asked for ${d.zone}`);
  let matched = 0;
  for (const [w, kind, day, h, m, dur, count, last, color] of d.events) {
    // One repeating entry, or one entry per date: both meet the request.
    const its = v.items.filter((i) => has(i.words, w)).sort((a, b) => a.start - b.start);
    const it = its[0]; matched += its.length;
    if (its.some((i) => i.kind !== it.kind || i.dur !== it.dur || i.color !== it.color)) P.push(`${w}: its entries differ in length, kind or color`);
    if (!it) { P.push(`no event drawn for "${w}"`); continue; }
    const start = kind === 'd' ? dayOf(day) : clockMinutes(dayOf(day), h, m, d.zone);
    if (it.kind !== kind || it.start !== start) P.push(`${w}: starts at the wrong time (${kind === 't' ? 'timed' : 'all-day'}, ${day} ${h ?? ''}:${m ?? ''} asked for)`);
    if (it.dur !== dur) P.push(`${w}: lasts ${it.dur} ${it.kind === 'd' ? 'days' : 'minutes'}, asked for ${dur}`);
    const occ = its.flatMap((i) => occurrences(i, dayOf('2027-01-01'), dayOf('2028-12-31'), d.zone));
    const lastDay = occ.length ? Math.max(...occ.map((o) => o.kind === 'd' ? o.start : Math.floor((o.start + 60) / 1440))) : 0;
    if (occ.length !== count) P.push(`${w}: happens ${occ.length} times through 2028, asked for ${count}`);
    else if (Math.abs(lastDay - dayOf(last)) > 1) P.push(`${w}: last time is on the wrong day, asked for ${last}`);
    if (color && !Object.entries(v.legend).some(([k, name]) => k === it.color && has(name, color[1]))) P.push(`${w}: its color has no legend entry "${color[1]}"`);
    if (color && !(it.color && (it.color === color[0][0] || it.color === color[0]))) P.push(`${w}: color ${it.color || 'default'}, asked for ${color[0]}`);
  }
  if (v.items.length !== matched) P.push(`${v.items.length - matched} entries drawn that match nothing asked for`);
}

function lanes(d, text, P) {
  const doc = parse(text);
  if (kindOf(doc) !== 'lanes') return P.push(`kind is ${kindOf(doc)}, a swimlane was asked for`);
  P.push(...lints(lintDiagram, text));
  const f = lanesFlow(doc); const L = linesOf(doc); let cur = '';
  const lane = new Map(); for (const l of L) { if (l.key) cur = l.key.words; lane.set(l.at, cur); }
  const id = (i) => d.steps.findIndex(([, w]) => has(f.steps[i].words.words, w));
  for (const [who, w] of d.steps) { const s = f.steps.filter((l) => has(l.words.words, w)); if (s.length !== 1) P.push(`step "${w}" is drawn ${s.length} times`); else if (n(lane.get(s[0].at)) !== who.toLowerCase()) P.push(`step "${w}" is in lane "${lane.get(s[0].at)}", asked for ${who}`); }
  if (f.steps.length !== d.steps.length) P.push(`${f.steps.length} steps drawn, asked for ${d.steps.length}`);
  if (P.length) return;
  const got = [...f.auto, ...f.flows].map(([a, b]) => `${id(a)}>${id(b)}`); const want = d.flow.map(([a, b]) => `${a}>${b}`);
  const say = (e) => e.split('>').map((i) => d.steps[i]?.[1]).join(' -> ');
  for (const e of new Set(got)) if (!want.includes(e)) P.push(`an arrow is drawn that was not asked for: ${say(e)}`);
  for (const e of want) if (!got.includes(e)) P.push(`no arrow is drawn: ${say(e)}`);
  for (const [a, b, lab] of d.flow) if (lab) {
    const j = f.joined.find((x) => x.e.dir !== "<-" ? id(x.a) === a && id(x.b) === b : id(x.b) === a && id(x.a) === b);
    const br = f.steps.findIndex((_, i) => id(i) === b); const label = j ? j.e.label : branchOf(doc, f.steps[br].at).label;
    if (!has(label, lab)) P.push(`the arrow ${d.steps[a][1]} -> ${d.steps[b][1]} is labelled "${label}", asked for "${lab}"`);
  }
}

function venn(d, text, P) {
  const doc = parse(text);
  if (kindOf(doc) !== 'venn') return P.push(`kind is ${kindOf(doc)}, a Venn was asked for`);
  P.push(...lints(lintDiagram, text));
  const got = new Map(linesOf(doc).filter((l) => l.key).map((l) => [setNames(l.key.chars ?? l.chars.slice(l.key.from, l.key.to)).map(n).sort().join(' + '), l.items.map((i) => i.words).filter((x) => x.trim())]));
  for (const [sets, items] of d.regions) {
    const k = sets.map(n).sort().join(' + '); const g = got.get(k);
    if (!g) { P.push(`no region is drawn for ${sets.join(' + ')}; drawn: ${[...got.keys()].join('; ')}`); continue; }
    if (g.length !== items.length) P.push(`${sets.join(' + ')} draws ${g.length} things, asked for ${items.length}: ${g.join(' / ')}`);
    for (const i of items) if (!g.some((x) => has(x, i))) P.push(`${sets.join(' + ')} has no single thing "${i}"`);
  }
  if (got.size !== d.regions.length) P.push(`${got.size} regions written, asked for ${d.regions.length}`);
}

function deck(d, text, P) {
  const doc = parse(text); const S = slidesOf(doc);
  P.push(...lints(lintDeck, text).filter((x) => !/^(title|body)-small/.test(x)));
  if (S.length !== 4) return P.push(`${S.length} slides, asked for 4`);
  const words = (its) => its.map((i) => plainText(i.runs)).filter((x) => x.trim());
  if (S[0].layout !== 't' || !has(plainText(S[0].title), d.title)) P.push('slide 1 is not a title slide with the title asked for');
  if (settingsOf(doc).qr) P.push('the automatic closing QR slide is still on');
  const two = (side, its) => { const w = words(its).filter((x) => !new RegExp(`^\\W*(${d.cols.join('|')})\\W*$`, 'i').test(x)); if (w.length !== 3 || !d[side].every((x) => w.some((y) => has(y, x)))) P.push(`slide 2 ${side} column draws: ${w.join(' / ') || 'nothing'}`); };
  if (S[1].layout !== '2') P.push('slide 2 is not in two columns'); else { two('left', S[1].items); two('right', S[1].right); }
  const sub = (i, lang) => { const b = doc.blocks[S[i].sub]; if (!b || b.k !== 'fence' || b.lang !== lang) { P.push(`slide ${i + 1} shows no ${lang} document`); return null; } return b.body; };
  const org = sub(2, 'diagram');
  if (org) {
    const o = parse(org); if (kindOf(o) !== 'org') P.push(`slide 3's diagram is a ${kindOf(o)}, asked for an org chart`);
    const st = []; const got = linesOf(o).map((l) => { const [nm, role] = l.all.words.split(/\n|\s\|\s/); st[l.depth] = n(nm); return [n(nm), n(role), l.depth ? st[l.depth - 1] : '']; });
    for (const [a, r, b] of d.org) { const g = got.find((x) => x[0] === n(a)); if (!g) P.push(`slide 3 has no box named ${a}`); else { if (g[1] !== n(r)) P.push(`slide 3: ${a}'s second line is "${g[1]}", asked for ${r}`); if (g[2] !== n(b)) P.push(`slide 3: ${a} reports to "${g[2]}", asked for ${b || 'nobody'}`); } }
    if (got.length !== d.org.length) P.push(`slide 3 has ${got.length} boxes`);
    const e = edgesOf(o); if (e.length !== 1 || !same([n(e[0].from), n(e[0].to)], d.dotted.slice(0, 2).map(n)) || !has(e[0].label, d.dotted[2])) P.push('slide 3 lacks the one extra labelled link asked for'); else if (e[0].dir !== '--') P.push('slide 3: the extra link has an arrowhead, asked for a plain line');
  }
  for (const x of d.notes) if (!S[2].noteLines.some((l) => has(l, x))) P.push(`"${x}" is not in slide 3's speaker notes`);
  const flow = sub(3, 'sheet');
  if (flow) {
    const s = parse(flow); const t = s.blocks.find((b) => b.k === 'table');
    if (s.head.chart !== 'sankey') P.push(`slide 4's chart is ${s.head.chart ?? 'missing'}, asked for flows (sankey)`);
    P.push(...lints(lintSheet, flow));
    const rows = (t?.rows ?? []).map((r) => (r.cells ?? r).map((c) => typeof c === 'string' ? c : plainText(c.runs ?? c)));
    for (const [a, b, v] of d.flows) if (!rows.some((r) => n(r[0]) === n(a) && n(r[1]) === n(b) && parseFloat(r[2]) === v)) P.push(`slide 4 has no flow ${a} to ${b} of ${v}`);
    if (rows.length !== d.flows.length) P.push(`slide 4 has ${rows.length} flows`);
  }
}

function draw(d, text, P) {
  const v = readDrawing(parse(text)); const S = v.shapes;
  if (!S.length) return P.push('no shapes are drawn');
  const box = []; S.forEach((s, i) => { if ('roedhpcn'.includes(s.k)) box.push(i); });
  for (const [w, k] of d.shapes) { const g = box.filter((i) => has(S[i].text, w)); if (g.length !== 1) P.push(`"${w}" is drawn ${g.length} times as a shape`); else if (k && S[g[0]].k !== k[0]) P.push(`"${w}" is drawn as kind ${S[g[0]].k}, asked for a ${k[1]}`); }
  const nm = (i) => d.shapes.find(([w]) => S[i] && !'kj'.includes(S[i].k) && has(S[i].text, w))?.[0] ?? `(shape ${i})`;
  const J = S.filter((s) => s.k === 'k'); const got = J.map((s) => [nm(s.x), nm(s.y), s.text]);
  for (const [a, b, l] of d.joins) { const g = got.find((x) => x[0] === a && x[1] === b); if (!g) P.push(`no joined arrow runs ${a} -> ${b}; joined arrows drawn: ${got.map((x) => x.slice(0, 2).join(' -> ')).join('; ') || 'none'}`); else if (l && !has(g[2], l)) P.push(`arrow ${a} -> ${b} is labelled "${g[2]}", asked for "${l}"`); }
  if (J.length !== d.joins.length) P.push(`${J.length} joined arrows, asked for ${d.joins.length}`);
  for (const i of box) { const s = S[i]; if (s.x < 0 || s.y < 0 || s.x + s.w > 640 || s.y + s.h > 400) P.push(`"${s.text}" runs off the 640 by 400 page`); if (s.w < 40 || s.h < 24) P.push(`"${s.text}" is too small to hold its words (${s.w} by ${s.h})`); for (const j of box) if (j > i) { const q = S[j]; if (s.x < q.x + q.w && q.x < s.x + s.w && s.y < q.y + q.h && q.y < s.y + s.h) P.push(`"${s.text}" overlaps "${q.text}"`); } }
}

const G = { model, rota, lanes, venn, deck, draw };
const TAIL = " Write it as a TLO document (Tiny Little Office's text format) to doc.tlo. I'll paste that straight into the app, so it has to draw correctly as it is. There's no network here.";
const T = {
  train: {
    model: { d: { items: [['Mugs', 340, 12, 4.5], ['Plates', 210, 18, 7], ['Bowls', 155, 15, 6.25]], fixed: 2400, tax: 12.5 },
      p: "Build me a spreadsheet model of the pottery shop's month. Mugs: 340 sold at 12.00, costing 4.50 each to make. Plates: 210 at 18.00, costing 7.00. Bowls: 155 at 15.00, costing 6.25. Fixed costs are 2,400 and profit tax is 12.5%. Show each product's contribution, the total contribution, profit before tax, the tax, and profit after tax. If I change any number, including the tax rate, everything has to update." },
    rota: { d: { zone: 'America/Chicago', events: [['oven shift', 't', '2027-02-05', 21, 0, 480, 9, '2027-04-02', ['green', 'Baking']], ['tasting', 't', '2027-02-09', 14, 15, 45, 5, '2027-03-09'], ['inventory', 'd', '2027-03-29', null, null, 4, 1, '2027-03-29', ['orange', 'Accounts']], ['rent', 'd', '2027-02-01', null, null, 1, 6, '2027-07-01']] },
      p: "Make a calendar for the bakery, in Chicago time. The oven shift runs every Friday from 9 pm until 5 am the next morning, starting Friday 2027-02-05, and the last one starts on 2027-04-02. There's a tasting every Tuesday 2:15 to 3:00 pm, five times, starting 2027-02-09. Inventory takes four whole days, March 29 through April 1, 2027. Rent is due on the 1st of every month from February through July 2027. Oven shifts should be green and inventory orange, and the calendar should explain that green means Baking and orange means Accounts." },
    lanes: { d: { steps: [['guest', 'request refund'], ['clerk', 'over 100'], ['manager', 'review request'], ['clerk', 'accept request'], ['accounts', 'card on file'], ['accounts', 'send refund']], flow: [[0, 1], [1, 2, 'yes'], [1, 3, 'no'], [2, 4], [3, 4], [4, 5, 'yes'], [4, 0, 'no']] },
      p: "Draw a swimlane diagram of how we handle refunds. The Guest does 'Request refund'. The Clerk then checks 'Over 100?'. If yes, the Manager does 'Review request'; if no, the Clerk does 'Accept request'. Either way it goes on to Accounts, who check 'Card on file?'. If yes, Accounts 'Send refund' and that's the end. If no, it goes back to 'Request refund'. Label the yes and no arrows, and don't draw any arrows I haven't described." },
    venn: { d: { regions: [[['P&L'], ['forecasts', '18000 ledger lines']], [['Legal'], ['contracts', 'office in Cork Ireland']], [['Audit'], ['site visits']], [['P&L', 'Legal'], ['tax advice']], [['Legal', 'Audit'], ['subpoenas']], [['P&L', 'Audit'], ['year-end close']], [['P&L', 'Legal', 'Audit'], ['signing rights', 'training']]] },
      p: "Draw a Venn diagram of three teams: P&L, Legal and Audit. Only P&L: forecasts; 18,000 ledger lines. Only Legal: contracts; office in Cork, Ireland. Only Audit: site visits. P&L and Legal share tax advice. Legal and Audit share subpoenas. P&L and Audit share year-end close. All three share signing rights and training." },
    deck: { d: { title: 'Depot review', cols: ['before', 'after'], left: ['paper tickets', 'two vans', 'no tracking'], right: ['phone tickets', 'five vans', 'live tracking'], org: [['Iris Vale', 'Depot manager', ''], ['Omar Finch', 'Drivers', 'Iris Vale'], ['Lena Brook', 'Stock', 'Iris Vale'], ['Tom Ashe', 'Night loading', 'Lena Brook']], dotted: ['Omar Finch', 'Tom Ashe', 'shares keys'], notes: ['Lena started in May', 'Tom is a contractor'], flows: [['Budget', 'Fuel', 40], ['Budget', 'Wages', 85], ['Wages', 'Overtime', 15]] },
      p: "Make a four-slide deck. Slide 1 is a title slide, 'Depot review'. Slide 2 compares before and after side by side in two columns. Before: paper tickets, two vans, no tracking. After: phone tickets, five vans, live tracking. Slide 3 shows an org chart: Iris Vale (Depot manager) has Omar Finch (Drivers) and Lena Brook (Stock) reporting to her, and Tom Ashe (Night loading) reports to Lena. Add a plain line without an arrowhead between Omar and Tom labelled 'shares keys'. While that slide is up I want to say 'Lena started in May' and 'Tom is a contractor', which the audience shouldn't see. Slide 4 shows where the money flows: Budget to Fuel 40, Budget to Wages 85, and Wages on to Overtime 15. I don't want any extra slide added at the end." },
    draw: { d: { shapes: [['order form'], ['in stock', ['d', 'diamond']], ['warehouse', ['c', 'cylinder']], ['supplier'], ['dispatch']], joins: [['order form', 'in stock'], ['in stock', 'warehouse', 'yes'], ['in stock', 'supplier', 'no'], ['supplier', 'warehouse'], ['warehouse', 'dispatch']] },
      p: "In the drawing tool, draw a flowchart with shapes I can move around: a box 'Order form', a diamond 'In stock?', a cylinder 'Warehouse', a box 'Supplier' and a box 'Dispatch'. Arrows go from Order form to In stock?, from In stock? to Warehouse labelled 'yes', from In stock? to Supplier labelled 'no', from Supplier to Warehouse, and from Warehouse to Dispatch. The arrows must stay attached when I move a shape. Nothing should overlap or run off the page." },
  },
  test: {
    model: { d: { items: [['Kayaks', 46, 85, 31.5], ['Paddles', 128, 24, 9.75], ['Vests', 93, 39, 16]], fixed: 3150, tax: 8.5 },
      p: "I need a spreadsheet that models a month at the boat rental shop. Kayaks: 46 rentals at 85.00, each costing us 31.50. Paddles: 128 at 24.00, costing 9.75. Vests: 93 at 39.00, costing 16.00. We pay 3,150 in fixed costs and profit is taxed at 8.5%. Show the contribution of each line, the total contribution, the profit before tax, the tax itself and the profit after tax. I'll be changing the numbers, the tax rate too, and all the results need to follow." },
    rota: { d: { zone: 'Europe/Lisbon', events: [['night shift', 't', '2027-03-05', 22, 0, 480, 9, '2027-04-30', ['red', 'On call']], ['handover', 't', '2027-03-08', 9, 15, 30, 6, '2027-04-12'], ['audit', 'd', '2027-03-30', null, null, 4, 1, '2027-03-30', ['blue', 'Finance']], ['licence fee', 'd', '2027-03-01', null, null, 1, 7, '2027-09-01']] },
      p: "Set up a calendar for the clinic on Lisbon time. Night shift is every Friday, 10 pm to 6 am the following morning, first one on Friday 2027-03-05 and the final one beginning 2027-04-30. Handover is each Monday 9:15 to 9:45 am, six times, starting 2027-03-08. The audit occupies four full days, March 30 through April 2, 2027. The licence fee is due on the 1st of each month from March through September 2027. Colour the night shifts red and the audit blue, and have the calendar say that red stands for On call and blue for Finance." },
    lanes: { d: { steps: [['applicant', 'send application'], ['office', 'form complete'], ['office', 'book interview'], ['panel', 'local candidate'], ['panel', 'meet in person'], ['host', 'call by video'], ['panel', 'make offer']], flow: [[0, 1], [1, 2, 'yes'], [1, 0, 'no'], [2, 3], [3, 4, 'yes'], [3, 5, 'no'], [4, 6], [5, 6]] },
      p: "Please draw a swimlane diagram of our hiring process. The Applicant does 'Send application'. The Office checks 'Form complete?'. If no, it goes back to 'Send application'. If yes, the Office does 'Book interview'. Then the Panel checks 'Local candidate?'. If yes, the Panel does 'Meet in person'; if no, the Host does 'Call by video'. Both of those lead to the Panel's 'Make offer', which is the last step. Put yes and no on the arrows, and leave out any arrow I haven't mentioned." },
    venn: { d: { regions: [[['R&D'], ['patents', '12000 lab hours']], [['Sales'], ['commission', 'office in Leeds UK']], [['Support'], ['night cover']], [['R&D', 'Sales'], ['demos']], [['Sales', 'Support'], ['crm access']], [['R&D', 'Support'], ['bug triage', '1500 test devices']], [['R&D', 'Sales', 'Support'], ['payroll']]] },
      p: "I'd like a Venn diagram comparing three departments: R&D, Sales and Support. R&D alone has patents and 12,000 lab hours. Sales alone has commission and an office in Leeds, UK. Support alone has night cover. R&D and Sales both do demos. Sales and Support both have CRM access. R&D and Support both do bug triage and share 1,500 test devices. All three are on the same payroll." },
    deck: { d: { title: 'Library plan', cols: ['today', 'next year'], left: ['card index', 'one branch', 'weekday hours'], right: ['online catalogue', 'three branches', 'weekend hours'], org: [['Ruth Hale', 'Head librarian', ''], ['Sam Ortiz', 'Lending', 'Ruth Hale'], ['Mina Cole', 'Archive', 'Ruth Hale'], ['Jon Pike', 'Restoration', 'Mina Cole']], dotted: ['Sam Ortiz', 'Jon Pike', 'swaps shifts'], notes: ['Mina retires in June', 'Jon is part time'], flows: [['Grant', 'Books', 55], ['Grant', 'Staff', 120], ['Staff', 'Training', 20]] },
      p: "I need a deck of exactly four slides. First a title slide saying 'Library plan'. Second, today against next year in two side-by-side columns. Today: card index, one branch, weekday hours. Next year: online catalogue, three branches, weekend hours. Third, an org chart: Ruth Hale (Head librarian) at the top, with Sam Ortiz (Lending) and Mina Cole (Archive) under her, and Jon Pike (Restoration) under Mina. Sam and Jon also have a plain connecting line, no arrowhead, labelled 'swaps shifts'. My private remarks for that slide are 'Mina retires in June' and 'Jon is part time'; the audience must not see them. Fourth, a picture of how money flows: Grant to Books 55, Grant to Staff 120, then Staff to Training 20. The app shouldn't tack anything on after the fourth slide." },
    draw: { d: { shapes: [['call comes in'], ['urgent', ['d', 'diamond']], ['patient records', ['c', 'cylinder']], ['on-call nurse'], ['book visit'], ['send text']], joins: [['call comes in', 'urgent'], ['urgent', 'on-call nurse', 'yes'], ['urgent', 'book visit', 'no'], ['on-call nurse', 'patient records'], ['book visit', 'patient records'], ['book visit', 'send text']] },
      p: "Using the drawing tool, lay out a flowchart whose shapes I can drag about: a box 'Call comes in', a diamond 'Urgent?', a box 'On-call nurse', a box 'Book visit', a cylinder 'Patient records' and a box 'Send text'. Connect Call comes in to Urgent?; Urgent? to On-call nurse, marked 'yes'; Urgent? to Book visit, marked 'no'; On-call nurse to Patient records; Book visit to Patient records; and Book visit to Send text. The arrows have to stay joined to the shapes when they move. No shape may overlap another or leave the page." },
  },
};

const head = (o) => '---\n' + Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n---\n';
const esc = (s) => s.replace(/&/g, '\\&').replace(/,/g, '\\,');
const gold = {
  model: ({ items, fixed, tax }) => { const k = items.length; return head({ app: 'sheet' }) + 'Item | Units:number | Price:money | Cost:money | Contribution:money\n--- | --- | --- | --- | ---\n' + items.map(([a, u, p, c], i) => `${a} | ${u} | ${p} | ${c} | =B${i + 1}*(C${i + 1}-D${i + 1})`).join('\n') + `\nTotal | | | | =SUM(E1:E${k})\nFixed costs | | | | ${fixed}\nBefore tax | | | | =E${k + 1}-E${k + 2}\nTax rate | ${tax} | | |\nTax | | | | =E${k + 3}*B${k + 4}/100\nAfter tax | | | | =E${k + 3}-E${k + 5}\n`; },
  rota: ({ zone, events }) => { const col = events.filter((e) => e[8]); const o = { app: 'cal', zone }; col.forEach((e) => (o[e[8][0]] = e[8][1])); const plus = (day, k) => new Date(Date.parse(day) + k * 864e5).toISOString().slice(0, 10); const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return head(o) + events.map(([w, k, day, h, m, dur, cnt, last, c]) => { const e = h * 60 + m + dur; const when = k === 'd' ? day + (dur > 1 ? ` to ${plus(day, dur - 1)}` : '') : e > 1440 ? `${day} ${hm(h * 60 + m)} to ${plus(day, 1)} ${hm(e)}` : `${day} ${hm(h * 60 + m)}-${hm(e)}`; const a = [c && `color=${c[0]}`, cnt > 1 && `every=${k === 'd' ? 'month' : 'week'} times=${cnt}`].filter(Boolean).join(' '); return `- ${when}: ${w}${a ? ` {${a}}` : ''}`; }).join('\n'); },
  venn: ({ regions }) => head({ app: 'diagram', kind: 'venn' }) + regions.map(([s, i]) => `- ${s.map(esc).join(' & ')}: ${i.join(', ')}`).join('\n'),
  deck: (d) => head({ app: 'deck', qr: 'no' }) + `## ${d.title} {.title}\n\n---\n\n## Compare {.two}\n\n${d.left.map((x) => '- ' + x).join('\n')}\n\n|\n\n${d.right.map((x) => '- ' + x).join('\n')}\n\n---\n\n## People\n\n\`\`\`diagram\n---\nkind: org\n---\n- ${d.org[0][0]} | ${d.org[0][1]}\n  - ${d.org[1][0]} | ${d.org[1][1]}\n  - ${d.org[2][0]} | ${d.org[2][1]}\n    - ${d.org[3][0]} | ${d.org[3][1]}\n\n~ ${d.dotted[0]} -- ${d.dotted[1]}: ${d.dotted[2]}\n\`\`\`\n\n> ${d.notes.join('\n> ')}\n\n---\n\n## Money\n\n\`\`\`sheet\n---\nchart: sankey\n---\nFrom | To | Amount:number\n--- | --- | ---\n${d.flows.map((f) => f.join(' | ')).join('\n')}\n\`\`\`\n`,
  draw: (d) => { const pos = [[2, 18], [22, 16], [60, 6], [42, 6], [42, 34], [60, 34]]; return head({ app: 'draw' }) + 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\n' + d.shapes.map(([w, k], i) => `${k?.[0] ?? 'o'} | ${pos[i].join(' | ')} | 15 | 10 | 1 | ${w}`).join('\n') + '\n' + d.joins.map(([a, b, l]) => `k | ${d.shapes.findIndex((s) => s[0] === a)} | ${d.shapes.findIndex((s) => s[0] === b)} | 0 | 0 | 0 | ${l ?? ''}`).join('\n'); },
  lanes: (d, split) => head({ app: 'diagram', kind: 'lanes' }) + (split === 'train' ? '- Guest: Request refund\n- Clerk: Over 100?\n  - Manager: Review request {label=yes}\n  - Clerk: Accept request {label=no}\n- Accounts: Card on file?\n  - Accounts: Send refund {label=yes}\n\n~ Card on file? -> Request refund: no' : '- Applicant: Send application\n- Office: Form complete?\n- Office: Book interview\n- Panel: Local candidate?\n  - Panel: Meet in person {label=yes}\n  - Host: Call by video {label=no}\n- Panel: Make offer\n\n~ Form complete? -> Send application: no\n~ Form complete? -> Book interview: yes'),
};

const run = (split, task, text) => { const P = []; try { G[task](T[split][task].d, text.replace(/\r/g, ''), P); } catch (e) { P.push('GRADER ERROR ' + String(e.stack).split('\n').slice(0, 2).join(' ')); } return [...new Set(P)]; };
if (process.argv[2] === 'gold') {
  const out = {}; let bad = 0;
  for (const s of ['train', 'test']) for (const t of Object.keys(G)) { const g = gold[t](T[s][t].d, s); const P = run(s, t, g); if (P.length) { bad++; console.error('GOLD FAILS', s, t, P, '\n' + g); } out[`${s}/${t}`] = { prompt: T[s][t].p + TAIL, gold: g }; }
  console.error(bad ? `${bad} golds fail` : 'all golds pass'); console.log(JSON.stringify(out));
} else {
  console.log(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map((r) => ({ id: r.id, problems: run(r.split, r.task, r.doc) }))));
}
