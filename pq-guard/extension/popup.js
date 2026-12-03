/* global chrome */
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const send = (msg) => chrome.runtime.sendMessage(msg);

let tab;

async function render() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const s = await send({ type: "status", tabId: tab.id });
  const v = s.verdict;

  $("site").textContent = s.site || "No website in this tab";
  const verdict = $("verdict");
  if (!s.settings.enabled) {
    verdict.textContent = "Protection is off";
    verdict.className = "muted";
  } else if (s.allowed) {
    verdict.textContent = "Allowed: nothing is blocked on this site";
    verdict.className = "muted";
  } else if (v) {
    verdict.textContent = (v.pq ? "Post-quantum: " : "Not post-quantum: ") + v.reason;
    verdict.className = v.pq ? "pq" : "nopq";
  } else {
    verdict.textContent = s.site ? "Not checked yet" : "";
    verdict.className = "muted";
  }

  $("details").replaceChildren(
    ...(v ? [["Key exchange", v.group], ["Signature", v.sig], ["Protocol", v.protocol]] : []).flatMap(([k, val]) => [
      el("dt", { textContent: k }),
      el("dd", { textContent: val || "—" }),
    ])
  );

  const go = async (type) => {
    await send({ type, tabId: tab.id, site: s.site });
    window.close();
  };
  $("actions").replaceChildren(
    ...(s.site && s.settings.enabled
      ? [s.allowed
          ? el("button", { textContent: "Block this site again and reload", onclick: () => go("blockAndReload") })
          : el("button", { className: "primary", textContent: "Allow this site and reload", onclick: () => go("allowAndReload") })]
      : [])
  );

  const notes = [];
  if (s.site && s.settings.enabled && !s.attached && !s.allowed) notes.push("PQ Guard is not attached to this tab yet; reload it.");
  if (s.unverified) notes.push(`${s.unverified} request(s) could not be checked and were let through.`);
  if (s.probeError) notes.push(`Checks are failing: ${s.probeError}`);
  $("note").textContent = notes.join(" ");

  $("count").textContent = s.blocked.length;
  $("blocked").replaceChildren(
    ...(s.blocked.length
      ? s.blocked.map((b) => el("li", { title: b.url }, el("span", { textContent: `${b.host} · ${b.type}` }), el("span", { className: "muted", textContent: b.reason })))
      : [el("li", { className: "muted", textContent: "Nothing" })])
  );

  $("enabled").checked = s.settings.enabled;
  $("mode").value = s.settings.mode;
  $("blockSubresources").checked = s.settings.blockSubresources;
  $("exemptLocal").checked = s.settings.exemptLocal;

  const sites = Object.entries(s.settings.allow).sort(([a], [b]) => a.localeCompare(b));
  $("allowed").replaceChildren(
    ...(sites.length
      ? sites.map(([site, meta]) =>
          el("li", {},
            el("span", { textContent: site, title: `allowed since ${meta.since}` }),
            el("button", { textContent: "Remove", onclick: async () => { await send({ type: "remove", site }); render(); } })))
      : [el("li", { className: "muted", textContent: "None" })])
  );
}

for (const id of ["enabled", "mode", "blockSubresources", "exemptLocal"]) {
  $(id).addEventListener("change", async (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    await send({ type: "settings", patch: { [id]: value } });
    render();
  });
}
$("recheck").addEventListener("click", async () => {
  await send({ type: "clearVerdicts" });
  render();
});
$("copylog").addEventListener("click", async () => {
  const log = await send({ type: "log" });
  await navigator.clipboard.writeText(log.map((l) => JSON.stringify(l)).join("\n"));
  $("copylog").textContent = "Copied to clipboard";
});
render();
