// Turning PaddleOCR-VL output into HTML and Markdown: OTSL tables, LaTeX formulas, text with inline math, and the
// regions of a page read through the layout model.

export const escH = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// OTSL (<fcel> <ecel> <lcel> <ucel> <xcel> <nl>) to cells with spans: lcel runs extend a cell to the right, ucel
// columns extend it down, xcel does both. Same rule as run/score.py otsl_to_html.
export function otslGrid(s) {
  const rows = [];
  let row = [];
  const re = /<(fcel|ecel|lcel|ucel|xcel|nl)>/g;
  let m, last = null, lastEnd = 0;
  const flush = (end) => { if (last) row.push([last, s.slice(lastEnd, end).trim()]); };
  while ((m = re.exec(s))) {
    flush(m.index);
    if (m[1] === "nl") { rows.push(row); row = []; last = null; }
    else last = m[1];
    lastEnd = re.lastIndex;
  }
  flush(s.length);
  if (row.length) rows.push(row);
  const width = Math.max(0, ...rows.map((r) => r.length));
  const grid = rows.map((r) => r.concat(Array(width - r.length).fill(["ecel", ""])));
  const cells = [];
  grid.forEach((cs, r) => cs.forEach(([tok, txt], c) => {
    if (tok !== "fcel" && tok !== "ecel") return;
    let cspan = 1, rspan = 1;
    while (c + cspan < width && (cs[c + cspan][0] === "lcel" || cs[c + cspan][0] === "xcel")) cspan++;
    while (r + rspan < grid.length && (grid[r + rspan][c][0] === "ucel" || grid[r + rspan][c][0] === "xcel")) rspan++;
    cells.push({ r, c, rspan, cspan, text: txt });
  }));
  return { rows: grid.length, cols: width, cells };
}

export function otslToHtml(s, cellHtml = (t) => escH(t)) {
  const g = otslGrid(s);
  if (!g.rows) return "";
  const byRow = Array.from({ length: g.rows }, () => []);
  for (const c of g.cells) byRow[c.r].push(c);
  return "<table>" + byRow.map((cs) => "<tr>" + cs.map((c) =>
    `<td${c.cspan > 1 ? ` colspan="${c.cspan}"` : ""}${c.rspan > 1 ? ` rowspan="${c.rspan}"` : ""}>${cellHtml(c.text)}</td>`).join("") + "</tr>").join("") + "</table>";
}

export const isOtsl = (s) => /<(fcel|ecel|nl)>/.test(s);

// \[ ... \], $$ ... $$, \( ... \) or $ ... $ around a whole formula output.
export function stripMath(s) {
  s = s.trim();
  for (const [a, b] of [["\\[", "\\]"], ["$$", "$$"], ["\\(", "\\)"], ["$", "$"]])
    if (s.startsWith(a) && s.endsWith(b) && s.length >= a.length + b.length) {
      const inner = s.slice(a.length, s.length - b.length);
      return (b === "$" ? /(?<!\\)\$/.test(inner) : inner.includes(b)) ? s : inner.trim();   // "\[a\] \[b\]" is two
    }
  return s;
}

// Still delimited after stripMath: more than one formula, so it is already math-marked text.
const severalFormulas = (s) => /^(\\\[|\\\(|\$)/.test(stripMath(s));

// Text with inline math ($...$, \(...\)) and display math ($$...$$, \[...\]) to HTML; math(tex, display) renders.
export function textHtml(s, math) {
  const out = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$(?!\d)/g;
  let at = 0, m;
  while ((m = re.exec(s))) {
    out.push(escH(s.slice(at, m.index)).replace(/\n/g, "<br>"));
    const disp = m[1] !== undefined || m[2] !== undefined;
    out.push(math((m[1] ?? m[2] ?? m[3] ?? m[4]).trim(), disp));
    at = re.lastIndex;
  }
  out.push(escH(s.slice(at)).replace(/\n/g, "<br>"));
  return out.join("");
}

// Markdown tables ("| a | b |" lines with a "|---|" separator), as the chart task writes them, to HTML.
function mdTables(s, cell) {
  const lines = s.split("\n"), out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\|.*\|\s*$/.test(lines[i]) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim());
      const head = row(lines[i]);
      const body = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      i--;
      out.push(`<table><tr>${head.map((h) => `<th>${cell(h)}</th>`).join("")}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`).join("")}</table>`);
    } else out.push(null, lines[i]);
  }
  const html = [];
  let buf = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] === null) { buf.push(out[++i]); continue; }
    if (buf.length) { html.push(`<p>${textHtmlLines(buf.join("\n"), cell)}</p>`); buf = []; }
    html.push(out[i]);
  }
  if (buf.length) html.push(`<p>${textHtmlLines(buf.join("\n"), cell)}</p>`);
  return html.join("");
}
const textHtmlLines = (s, cell) => s.split("\n").map(cell).join("<br>");

// One model output for a task, as preview HTML.
export function taskHtml(task, text, math) {
  if (!text) return "";
  if (isOtsl(text)) return otslToHtml(text, (t) => textHtml(t, math));   // a "table" read with no table tags is shown as text
  if (task === "formula") return `<div class="fx">${severalFormulas(text) ? textHtml(text, math) : math(stripMath(text), true)}</div>`;
  if (task === "chart") return mdTables(text, (t) => textHtml(t, math));
  if (task === "spotting") return `<pre class="spot">${escH(text)}</pre>`;
  return text.split(/\n{2,}/).map((p) => `<p>${textHtml(p, math)}</p>`).join("");
}

// One output as Markdown (tables as HTML, which Markdown allows).
export function taskMarkdown(task, text) {
  if (!text) return "";
  if (isOtsl(text)) return otslToHtml(text);
  if (task === "formula") return severalFormulas(text) ? text : `$$\n${stripMath(text)}\n$$`;
  return text;
}

// Layout labels: what reads a region and how it goes into Markdown.
export const SKIP_MD = new Set(["header", "footer", "number", "header_image", "footer_image", "aside_text", "inline_formula"]);
export const FIGURE = new Set(["image", "header_image", "footer_image"]);
export function taskFor(label) {
  if (label === "table") return "table";
  if (label === "display_formula") return "formula";
  if (label === "inline_formula") return null;   // read as part of the text region around it
  if (label === "chart") return "chart";
  if (label === "seal") return "seal";
  if (FIGURE.has(label)) return null;
  return "ocr";
}

export function regionMarkdown(r) {
  if (SKIP_MD.has(r.label)) return "";
  if (FIGURE.has(r.label)) return `![${r.label}](${r.label}-${r.order}.png)`;
  const body = taskMarkdown(r.task, r.text || "");
  if (r.label === "doc_title") return "# " + body.replace(/\n+/g, " ");
  if (r.label === "paragraph_title") return "## " + body.replace(/\n+/g, " ");
  return body;
}

export function regionHtml(r, math, crop) {
  const cls = `rg rg-${r.label}${SKIP_MD.has(r.label) ? " rg-furn" : ""}`;
  if (FIGURE.has(r.label)) { const u = crop(r.box); return u ? `<figure class="${cls}" data-i="${r.i}"><img src="${u}" alt="${r.label}"></figure>` : ""; }
  if (!r.task) return "";
  if (!r.text) return `<div class="${cls} rg-pending" data-i="${r.i}">${escH(r.label)}…</div>`;
  if (r.label === "doc_title") return `<h1 class="${cls}" data-i="${r.i}">${textHtml(r.text, math)}</h1>`;
  if (r.label === "paragraph_title") return `<h2 class="${cls}" data-i="${r.i}">${textHtml(r.text, math)}</h2>`;
  return `<div class="${cls}" data-i="${r.i}">${taskHtml(r.task, r.text, math)}</div>`;
}
