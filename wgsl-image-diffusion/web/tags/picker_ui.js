// The prompt picker's DOM: an ARIA combobox (list autocomplete, APG pattern) with chips for the chosen tags.
// Elements: input#tagIn (role=combobox), ul#tagList (role=listbox), #tagChips, #tagBox, #tagCount.
import { offered, count, canAdd, consume, formatTags } from "./picker.js";

export function mountPicker(ix, { rows = [], onChange = () => {}, root = document } = {}) {
  const $ = (id) => root.getElementById(id);
  const input = $("tagIn"), list = $("tagList"), chips = $("tagChips"), box = $("tagBox"), nOut = $("tagCount");
  let items = [], active = 0, navigated = false;

  const open = (on) => { list.hidden = !on; input.setAttribute("aria-expanded", String(on)); };
  function setActive(i) {
    active = i;
    [...list.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === i)));
    const li = list.children[i];
    if (li) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); }
    else input.removeAttribute("aria-activedescendant");
  }

  function renderList() {
    items = offered(ix, rows, input.value);
    list.replaceChildren(...items.map((o, k) => {
      const li = document.createElement("li");
      li.id = `tagOpt${k}`; li.setAttribute("role", "option"); li.dataset.row = o.row; li.dataset.name = o.name;
      const a = document.createElement("span"); a.textContent = `${o.name} (${o.count})`;
      const b = document.createElement("small"); b.textContent = o.slot;
      li.append(a, b);
      return li;
    }));
    navigated = false;
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "none"; li.setAttribute("role", "presentation");
      li.textContent = input.value.trim() ? (rows.length ? "No photo has that together with the words chosen" : "No tag has that")
        : "Nothing more fits";
      list.append(li);
    }
    setActive(items.length ? 0 : -1);
  }

  function renderChips() {
    chips.replaceChildren(...rows.map((r) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.dataset.name = ix.names[r];
      b.textContent = `${ix.names[r]} ×`;
      b.setAttribute("aria-label", `Remove ${ix.names[r]}`);
      b.addEventListener("click", () => { remove(r); input.focus(); });
      return b;
    }));
    const n = count(ix, rows);
    nOut.textContent = rows.length ? `${n.toLocaleString("en-US")} of ${ix.photos.toLocaleString("en-US")} photos match` :
      `All ${ix.photos.toLocaleString("en-US")} photos; pick words to narrow it`;
  }

  function changed() { renderChips(); renderList(); onChange(rows.slice()); }
  function add(r) { if (!canAdd(ix, rows, r)) return; rows.push(r); input.value = ""; changed(); }
  function remove(r) { const i = rows.indexOf(r); if (i < 0) return; rows.splice(i, 1); changed(); }

  input.addEventListener("input", () => {
    const { taken, rest } = consume(ix, rows, input.value);       // "cat ginger" -> chip "cat", text "ginger"
    if (taken.length) { rows.push(...taken); input.value = rest; changed(); }
    else renderList();
    open(true);
  });
  input.addEventListener("focus", () => { renderList(); open(true); });
  input.addEventListener("blur", () => open(false));
  input.addEventListener("click", () => open(true));
  input.addEventListener("keydown", (e) => {
    const shown = !list.hidden;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!shown) { renderList(); open(true); return; }
      if (!items.length) return;
      navigated = true;
      setActive((active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (shown && items[active]) add(items[active].row);
    } else if (e.key === "Tab") {
      // Tab takes the highlighted tag only when the user has typed or arrowed to it; an untouched Tab moves on.
      if (shown && items[active] && (input.value.trim() || navigated) && !e.shiftKey) { e.preventDefault(); add(items[active].row); }
    } else if (e.key === "Backspace" && input.value === "" && rows.length) {
      e.preventDefault(); remove(rows[rows.length - 1]);
    } else if (e.key === "Escape") {
      if (shown) { e.preventDefault(); open(false); }
    }
  });
  list.addEventListener("mousedown", (e) => e.preventDefault());       // keep focus in the input
  list.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-row]");
    if (li) { add(+li.dataset.row); input.focus(); }
  });
  box.addEventListener("click", (e) => { if (e.target === box || e.target === chips) input.focus(); });

  renderChips(); renderList(); open(false);
  return { rows, set(next) { rows.splice(0, rows.length, ...next); changed(); }, text: () => formatTags(ix, rows) };
}
