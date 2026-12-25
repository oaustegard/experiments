// svgview.js: model text -> a safe SVG element, while the text is still growing.
//
//   const p = prepare(textSoFar);            // { ok, el, complete, removed: {count, kinds}, source }
//   if (p.ok) preview.replaceChildren(forDisplay(p.el));
//   const svg = svgText(p);                  // what Copy and Download hand out
//
// Growing text: the text is parsed with the browser's HTML parser, which closes every open element at the end of the
// input and drops a tag that is cut off mid-way (`<path d="M 0 0 L 4`), so the preview shows exactly the elements
// that are complete so far. Inline `<svg>` in HTML is parsed into SVG elements, and the parser is forgiving about
// what models get wrong (a missing xmlns, an undeclared xlink prefix, a stray `&`). A finished SVG that parses as
// XML is read by the XML parser instead, which is what every other program that opens the file will use.
//
// Sanitizing happens on the parsed tree, before anything is shown or handed out: no script, foreignObject,
// iframe/object/embed, event-handler attributes (on*), `href`s that point anywhere but inside the document (a
// `data:image/*` URI on <image> is kept), `url(...)` references to other documents, and <style> that imports or
// fetches anything. The same tree is what svgText() serializes, so a downloaded file is as safe as what is shown.

const SVG_NS = "http://www.w3.org/2000/svg";

// The first <svg ...> in the text up to its matching </svg>, or to the end of the text while it is still open.
export function extractSvg(text) {
  const open = /<svg(?=[\s>\/])/i.exec(text);
  if (!open) return null;
  const start = open.index;
  const re = /<(\/?)svg(?=[\s>\/])[^>]*?(\/?)>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gi;
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(text))) {
    if (m[0][1] === "!") continue;                       // a comment or CDATA section
    if (m[1] === "/") { if (--depth <= 0) return { svg: text.slice(start, re.lastIndex), complete: true }; }
    else if (m[2] === "/") { if (depth === 0) return { svg: text.slice(start, re.lastIndex), complete: true }; }   // <svg ... />
    else depth++;
  }
  return { svg: text.slice(start), complete: false };
}

function parseHtml(svg) {
  const doc = new DOMParser().parseFromString(svg, "text/html");
  const el = doc.body && doc.body.firstElementChild;
  return el && el.localName === "svg" && el.namespaceURI === SVG_NS ? el : null;
}
function parseXml(svg) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const el = doc.documentElement;
  if (!el || doc.getElementsByTagName("parsererror").length) return null;
  return el.localName === "svg" && el.namespaceURI === SVG_NS ? el : null;
}

// --- sanitizer ---------------------------------------------------------------------------------------
const DROP = new Set(["script", "foreignobject", "iframe", "frame", "frameset", "object", "embed", "applet", "audio", "video",
  "canvas", "link", "meta", "base", "handler", "listener"]);
const IMG_DATA = /^data:image\/(png|jpe?g|gif|webp|avif|bmp)[;,]/i;
const BAD_CSS = /@import|image-set\s*\(|\bsrc\s*\(|expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/i;
const squash = (v) => v.replace(/[\u0000- \u007f-\u009f]+/g, "");
// CSS reads `\75rl(` as `url(`, so CSS is checked with its escapes resolved.
const cssPlain = (v) => v.replace(/\\(?:([0-9a-f]{1,6})[ \t\r\n\f]?|([^\r\n\f]))/gi, (_, h, c) => h ? String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)) : c);
const badCss = (v) => BAD_CSS.test(cssPlain(v));
function externalUrl(v) {   // a url(...) that does not point inside the document
  v = cssPlain(v);
  const re = /url\(\s*(['"]?)\s*([^)'"]*)/gi;
  let m;
  while ((m = re.exec(v))) if (!m[2].trim().startsWith("#")) return true;
  return false;
}

// Removes what is not safe from the tree, in place. Returns { count, kinds } (what and how often, for the status line).
export function sanitize(root) {
  const kinds = new Map();
  let count = 0;
  const hit = (k) => { count++; kinds.set(k, (kinds.get(k) || 0) + 1); };
  for (const n of [root, ...root.querySelectorAll("*")]) {
    if (n !== root && !root.contains(n)) continue;       // inside something already removed
    const name = n.localName.toLowerCase();
    if (n !== root) {
      let bad = null;
      if (n.namespaceURI !== SVG_NS) bad = "non-SVG element <" + name + ">";
      else if (DROP.has(name)) bad = name === "foreignobject" ? "foreignObject" : name;
      else if ((name === "set" || name === "animate") && /^on|href|^src$/i.test(n.getAttribute("attributeName") || "")) bad = "script-like animation";
      else if (name === "style" && (badCss(n.textContent) || externalUrl(n.textContent))) bad = "style with imports or external urls";
      if (bad) { n.remove(); hit(bad); continue; }
    }
    for (const a of Array.from(n.attributes)) {
      const an = a.name.toLowerCase(), v = a.value, sq = squash(v);
      let bad = null;
      if (an.startsWith("on")) bad = "event handler";
      else if (an === "xml:base") bad = "xml:base";
      else if (an === "href" || an.endsWith(":href") || an === "src") {
        if (!(sq.startsWith("#") || ((name === "image" || name === "feimage") && IMG_DATA.test(sq)))) bad = "external link";
      } else if (/javascript:|vbscript:|data:text\/html/i.test(sq)) bad = "script url";
      else if (externalUrl(v)) bad = "external url()";
      else if (an === "style" && badCss(v)) bad = "unsafe style";
      if (bad) { n.removeAttribute(a.name); hit(bad); }
    }
  }
  return { count, kinds: Object.fromEntries(kinds) };
}

// --- prepare / output ----------------------------------------------------------------------------------
// text: everything the model has written so far. ok: false until a complete <svg ...> start tag is there.
export function prepare(text) {
  const ex = extractSvg(text);
  if (!ex) return { ok: false, reason: "no-svg", complete: false };
  let el = null, via = "html";
  if (ex.complete && (el = parseXml(ex.svg))) via = "xml";
  else el = parseHtml(ex.svg);
  if (!el) return { ok: false, reason: "not-svg", complete: ex.complete };
  const removed = sanitize(el);
  return { ok: true, el, complete: ex.complete, removed, source: ex.svg, via };
}

// What Copy and Download give: the model's own text when it is a finished, well-formed SVG with nothing removed;
// otherwise the sanitized (and, for a partial one, closed) tree serialized as XML.
export function svgText(p) {
  if (!p || !p.ok) return null;
  if (p.complete && p.via === "xml" && p.removed.count === 0) return p.source;
  return new XMLSerializer().serializeToString(xmlSafe(p.el.cloneNode(true)));
}

// The HTML parser accepts names, characters and comments that XML does not; left in, the file would not open.
const NOT_XML = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const XML_NAME = /^[\p{L}_][\p{L}\p{M}\p{N}_.\-]*$/u;
function xmlSafe(node) {
  if (node.nodeType === 1) {
    for (const a of Array.from(node.attributes)) {
      if (a.namespaceURI === null && !XML_NAME.test(a.name)) node.removeAttributeNode(a);
      else a.value = a.value.replace(NOT_XML, "");
    }
  } else if (node.nodeType === 8) node.data = node.data.replace(NOT_XML, "").replace(/-(?=-|$)/g, "- ");
  else if (node.nodeType === 3 || node.nodeType === 4) node.data = node.data.replace(NOT_XML, "");
  for (const c of Array.from(node.childNodes)) {
    if (c.nodeType === 1 && !XML_NAME.test(c.localName)) c.remove();
    else xmlSafe(c);
  }
  return node;
}

export function countElements(el) { return el ? 1 + el.querySelectorAll("*").length : 0; }

// --- display -------------------------------------------------------------------------------------------
// <style> in the SVG would reach the page; scope every rule to the preview's root. Rules that need anything but
// plain selectors and declarations (@font-face, @import, ...) are left out.
function scopeCss(css) {
  if (typeof CSSStyleSheet !== "function") return "";
  let sheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(css); } catch (e) { return ""; }
  const scope = (s) => s.split(",").map((x) => {
    x = x.trim();
    const m = /^(:root|svg|html|body)(?![\w-])/.exec(x);
    return ".usvg-out" + (m ? x.slice(m[0].length) : " " + x);
  }).join(", ");
  const walk = (rules) => {
    const out = [];
    for (const r of rules) {
      if (r.type === 1) out.push(`${scope(r.selectorText)} { ${r.style.cssText} }`);
      else if (r.type === 4) out.push(`@media ${r.media.mediaText} { ${walk(r.cssRules)} }`);
      else if (r.type === 7) out.push(r.cssText);
    }
    return out.join("\n");
  };
  return walk(sheet.cssRules);
}

// A copy for the page: scaled to its box by viewBox (made from width and height when missing), styles scoped.
export function forDisplay(el) {
  const c = document.importNode(el, true);
  const num = (v) => { const m = /^\s*([\d.]+)\s*(px)?\s*$/.exec(v || ""); return m ? +m[1] : 0; };
  if (!c.hasAttribute("viewBox")) {
    const w = num(c.getAttribute("width")), h = num(c.getAttribute("height"));
    if (w > 0 && h > 0) c.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }
  c.removeAttribute("width"); c.removeAttribute("height");
  c.classList.add("usvg-out");
  for (const s of c.querySelectorAll("style")) s.textContent = scopeCss(s.textContent);
  return c;
}
