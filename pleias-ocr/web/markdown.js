// Port of pleias_ocr/_vendor/markdown.py, the live path only: to_md(j, include_furniture) with FILL off,
// PARASPLIT off and no equation block (src is never "fr"). table_html (v1) and split are dead there and are not
// ported; every table element has grid_ok, so it goes through tableHtmlV2.
// Strings count by code point where a length or an index is taken (close_element's OPEN_MAX).

import { htmlEscape, strip as pyStrip } from "./pytext.js";

const OPEN_MAX = 200;
const SKIP = new Set(["header", "footer", "page_number", "image", "signature", "qr_code", "barcode", "separator", "stamp", "logo"]);

// str.rfind("$", 0, end): last "$" before position end (exclusive), -1 if none
const rfindDollarBefore = (t, end) => (end <= 0 ? -1 : t.lastIndexOf("$", end - 1));
const countDollar = (t) => t.replaceAll("$$", "").split("$").length - 1;

// $ count of t with $$ pairs removed, then drop the last unmatched $ (not one of a $$ pair)
export function balanceMath(t) {
  if (countDollar(t) % 2) {
    let i = t.lastIndexOf("$");
    while (i > 0 && t[i - 1] === "$") i = rfindDollarBefore(t, i - 1);
    if (i >= 0) t = t.slice(0, i) + t.slice(i + 1);
  }
  return t;
}

// v4: odd single-$ count at element end: close the last open span (short) or drop its opener (long)
export function closeElement(t) {
  if (countDollar(t) % 2 === 0) return t;
  let i = t.lastIndexOf("$");
  while (i > 0 && t[i - 1] === "$") i = rfindDollarBefore(t, i - 1);
  if (i < 0) return t;
  const tail = Array.from(t.slice(i)).length;            // len(t) - i, in code points
  return tail <= OPEN_MAX ? t + "$" : t.slice(0, i) + t.slice(i + 1);
}

export function joinLinesV3(texts) {
  let out = "";
  for (const t of texts) {
    if (!t) continue;
    if (out.endsWith("-") && /^[a-zà-ÿ]/.test(t)) out = out.slice(0, -1) + t;
    else out = out ? `${out} ${t}` : t;
  }
  return out;
}

export function joinLines(lines) {
  lines = Array.from(lines);
  const cont = lines.some((l) => l.cont);
  const texts = [];
  lines.forEach((l, k) => {
    const t = pyStrip(String(l.text || ""));
    const nxt = k + 1 < lines.length ? lines[k + 1].cont : false;
    texts.push(l.cont || nxt ? t : balanceMath(t));
  });
  const out = joinLinesV3(texts);
  return cont ? closeElement(out) : out;
}

const toInt = (v) => Math.trunc(Number(v));

export function tableHtmlV2(e) {
  const cells = e.cells || [];
  if (!cells.length) return joinLines(e.lines || []);
  const h = toInt(e.header_rows || 0);
  const nr = toInt(e.n_rows || 1 + Math.max(...cells.map((c) => toInt(c.row || 0))));
  const rows = new Map();
  for (const c of cells) {
    const r = toInt(c.row || 0);
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r).push(c);
  }
  const tr = (r) => {
    const tds = [];
    const cs = (rows.get(r) || []).slice().sort((p, q) => toInt(p.col || 0) - toInt(q.col || 0));
    for (const c of cs) {
      const tag = r < h ? "th" : "td";
      const sp = ["row_span", "col_span"]
        .filter((k) => toInt(c[k] || 1) > 1)
        .map((k) => ` ${k.replace("_", "")}="${toInt(c[k])}"`).join("");
      const txt = String(c.text || "").split("\n").map((x) => pyStrip(x)).filter((x) => x)
        .map((x) => htmlEscape(x)).join("<br>");
      tds.push(`<${tag}${sp}>${txt}</${tag}>`);
    }
    return "<tr>" + tds.join("") + "</tr>";
  };
  const head = Array.from({ length: Math.min(h, nr) }, (_, r) => tr(r)).join("");
  const body = Array.from({ length: Math.max(0, nr - h) }, (_, q) => tr(h + q)).join("");
  return "<table>" + (head ? `<thead>${head}</thead>` : "") + `<tbody>${body}</tbody></table>`;
}

// to_md(j, include_furniture): doc.elements written as markdown blocks
export function toMd(j, includeFurniture = false) {
  const parts = [];
  for (const e of j.elements || []) {
    let t = e.type;
    if (SKIP.has(t) && !(includeFurniture && ["header", "footer", "page_number"].includes(t))) continue;
    if (t === "table") {
      parts.push(tableHtmlV2(e));
      continue;
    }
    if (t === "equation" && (e.lines || []).some((l) => l.src !== "fr")) t = "paragraph";
    if (t === "equation") {                                  // unreachable in practice (src is never "fr"); kept for parity
      const tex = pyStrip(joinLines(e.lines || []) || String(e.text || "")).replace(/^\s*\$\$|\$\$\s*$/gu, "").trim();
      if (tex) parts.push(`$$\n${tex}\n$$`);
      continue;
    }
    const txt = joinLines(e.lines || []) || balanceMath(pyStrip(String(e.text || "").replaceAll("\n", " ")));
    if (!txt) continue;
    parts.push(t === "title" ? `# ${txt}` : t === "heading" ? `## ${txt}` : txt);
  }
  return parts.join("\n\n") + "\n";
}

export const toMarkdown = (doc, includeFurniture = false) => toMd(doc, includeFurniture);
