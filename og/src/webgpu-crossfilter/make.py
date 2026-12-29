"""Draws the card from the page's 13-million-trip sample:  python3 og/src/webgpu-crossfilter/make.py TAXI_13M.parquet   (needs duckdb)"""
import sys
from pathlib import Path
import duckdb
h = dict(duckdb.sql(f"select hour::int, count(*) from '{sys.argv[1]}' group by 1").fetchall())
W, lo, hi, top = 1200 / 24, 15, 21, max(h.values())
bars = "".join(f'<rect class="{"on" if lo <= i < hi else "off"}" x="{i * W + 4:.0f}" y="{630 - h[i] / top * 290:.1f}" width="{W - 8:.0f}" height="{h[i] / top * 290:.1f}" rx="3"/>' for i in range(24))
Path(__file__).with_name("card.html").write_text(f'''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;800&display=block" rel="stylesheet">
<style>
html,body{{margin:0}} .c{{width:1200px;height:630px;position:relative;overflow:hidden;background:#0d1216;color:#e6ecef;font-family:Inter,sans-serif}}
svg{{position:absolute;left:0;top:0}} .off{{fill:#34414a}} .on{{fill:#2fbf95}} .win{{fill:#2fbf95;opacity:.16}} .edge{{stroke:#2fbf95;stroke-width:4}} .grip{{fill:#2fbf95}}
h1{{position:absolute;left:56px;top:44px;margin:0;font:800 108px/.98 Inter,sans-serif;letter-spacing:-5px;width:640px}}
p{{position:absolute;left:62px;top:270px;margin:0;font:500 31px/1.3 Inter,sans-serif;color:#a9b6be}}
</style></head><body><div class="c"><svg width="1200" height="630"><rect class="win" x="{lo * W}" y="322" width="{(hi - lo) * W}" height="308"/>{bars}
<path class="edge" d="M{lo * W} 322V630M{hi * W} 322V630"/><rect class="grip" x="{lo * W - 7}" y="440" width="14" height="64" rx="7"/><rect class="grip" x="{hi * W - 7}" y="440" width="14" height="64" rx="7"/></svg>
<h1>Crossfilter any table</h1><p>13 million rows, counted on your graphics card</p></div></body></html>''')
