/* global chrome */
const p = new URLSearchParams(location.search);
for (const k of ["site", "reason", "group", "sig", "protocol", "url"]) {
  document.getElementById(k).textContent = p.get(k) || "—";
}
const reason = p.get("reason") || "";
document.getElementById("headline").textContent = reason.startsWith("Classical certificate")
  ? "Blocked: the certificate is not post-quantum"
  : "Blocked: the connection is not post-quantum";
if (p.get("mode") !== "cert") {
  // The signature only decides anything in certificate mode; elsewhere it would read as a second reason.
  for (const e of document.querySelectorAll(".cert")) e.hidden = true;
}
if (p.get("late")) {
  // The tab was showing a page Chrome does not let extensions inspect, such as New Tab,
  // so the request went out before PQ Guard could hold it.
  document.getElementById("when").textContent =
    "This address was opened from one of Chrome's own pages, such as New Tab, where PQ Guard cannot hold requests. " +
    "The server received the request, with any cookies your browser keeps for the site, before PQ Guard blocked the page.";
}
document.title = `Blocked: ${p.get("site") || "site"} (PQ Guard)`;
document.getElementById("allow").addEventListener("click", () =>
  chrome.runtime.sendMessage({ type: "allowAndReload", site: p.get("site"), url: p.get("url") })
);
document.getElementById("back").addEventListener("click", () => history.back());
