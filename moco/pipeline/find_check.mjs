/* How many real house addresses the page's map finds, on a random sample from the two official lists: Maryland's property records (houses in Montgomery County) and the District of Columbia's address points (Northwest).

  node find_check.mjs [site folder]      results/find_check.json

An address counts as found when the first answer has its number and lies within 250 m of the official point; "1744 1/2" counts by its whole number, which the page answers with. Behind a proxy, set NODE_USE_ENV_PROXY=1. No names of owners are read, and only counts are kept. */
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.resolve(process.argv[2] || path.join(process.env.EXPERIMENTS_SPOKES_ROOT || path.join(HERE, "../../.."), "oaustegard.github.io"), "fun-and-games/moco"), web = globalThis.fetch;
globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.fetch = async (u) => new Response(fs.readFileSync(path.join(SITE, "data", u)));     // the page's own loader, reading from disk
const js = (f) => import(path.join(SITE, "js", f)), [{ unpack }, { Streets }, { Lookup }, { project }] = await Promise.all(["data.js", "streets.js", "find.js", "rides.js"].map(js)), I = JSON.parse(fs.readFileSync(path.join(SITE, "data/index.json")));
const L = new Lookup(await unpack("find.bin.gz"), new Streets(await unpack("streets.bin.gz")), I.places, () => null);
let seed = 7; const rnd = (n) => Math.floor((seed = (seed * 48271) % 2147483647) / 2147483647 * n), get = async (u, q) => { for (let i = 0; ; i++) try { const r = await web(`${u}?${new URLSearchParams(q)}`, { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw Error(r.status); return await r.json(); } catch (e) { if (i > 2) throw e; } };
const MD = "https://opendata.maryland.gov/resource/ed4q-f8tm.json", mw = "county_name_mdp_field_cntyname='Montgomery' AND c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235 > '1000' AND land_use_code_mdp_field_lu_desclu_sdat_field_50 = 'Residential (R)' AND within_box(mappable_latitude_and_longitude,39.31,-77.58,38.87,-76.90)";
const DC = "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Location_WebMercator/MapServer/0/query", dw = { where: "QUADRANT='NW' AND STATUS='ACTIVE'", f: "json" };
const LISTS = {
  maryland: { count: async () => +(await get(MD, { $select: "count(*) as n", $where: mw }))[0].n, page: async (o) => (await get(MD, { $select: "mdp_street_address_mdp_field_address as a, mdp_street_address_city_mdp_field_city as c, mdp_latitude_mdp_field_digycord_converted_to_wgs84 as y, mdp_longitude_mdp_field_digxcord_converted_to_wgs84 as x", $where: mw, $order: ":id", $limit: 40, $offset: o })).map((r) => [r.a, r.c, +r.y, +r.x]) },
  washington: { count: async () => (await get(DC, { ...dw, returnCountOnly: true })).count, page: async (o) => (await get(DC, { ...dw, outFields: "ADDRESS,LATITUDE,LONGITUDE", returnGeometry: false, orderByFields: "OBJECTID", resultOffset: o, resultRecordCount: 40 })).features.map(({ attributes: r }) => [r.ADDRESS, "Washington", r.LATITUDE, r.LONGITUDE]) } };
const one = async ({ count, page }) => {
  const n = await count(), at = Array.from({ length: 50 }, () => rnd(n - 40)), rows = []; for (let i = 0; i < 50; i += 10) rows.push(...(await Promise.all(at.slice(i, i + 10).map(page))).flat()); const out = { sample: 0, found: 0, missed: [] };
  for (const [a, c, la, lo] of rows) { if (!a || !/^\d+ /.test(a) || !la) continue; const [x, y] = project(la, lo); if (!(`${Math.floor(x / 1000)}_${Math.floor(y / 1000)}` in I.cells)) continue; out.sample++; const q = L.search(`${a}, ${c}`, [x, y])[0]; if (q && q.name.startsWith(a.split(" ")[0] + " ") && Math.hypot(q.x - x, q.y - y) < 250) out.found++; else out.missed.push(a); }
  return out; };
const [maryland, washington] = await Promise.all([one(LISTS.maryland), one(LISTS.washington)]);
for (const [k, r] of Object.entries({ maryland, washington })) console.log(k, r.found, "of", r.sample, r.missed.join("; "));
const count = ({ sample, found }) => ({ sample, found }); fs.writeFileSync(path.join(HERE, "../results/find_check.json"), JSON.stringify({ note: "House addresses drawn at random from the official lists that lie in the built blocks, and how many the page's map finds.", maryland: count(maryland), washington: count(washington) }, null, 1) + "\n");
