"""Writes small tables full of awkward columns for check.mjs:  python3 run/make_odd.py OUT_DIR   (needs duckdb, pyarrow, openpyxl)"""
import random, sys
from pathlib import Path
import duckdb, pyarrow as pa, pyarrow.feather, pyarrow.ipc, openpyxl

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
con = duckdb.connect(); con.execute("SELECT setseed(0.27)")
N = 20011
null = lambda e, p=0.07: f"CASE WHEN random() >= {p} THEN {e} END"
con.execute(f"""CREATE TABLE odd AS SELECT
  i AS "row id", (random()*255-128)::INT::TINYINT AS i8, {null('(random()*65535-32768)::INT::SMALLINT')} AS i16, (random()*200)::INT::UTINYINT AS u8, (random()*60000)::INT::USMALLINT AS u16,
  ((hash(i+3) % 4294967296)::BIGINT - 2147483648)::INTEGER AS i32_full, (hash(i) % 4294967296)::UINTEGER AS u32_full, hash(i+7)::UBIGINT AS u64_full, (hash(i+9)::HUGEINT - 9223372036854775808)::BIGINT AS i64_full,
  {null('(1700000000000 + i*977)::BIGINT')} AS "epoch ms", (random()*1e30)::HUGEINT AS huge, {null('(random()*100000)::DECIMAL(12,3)')} AS dec,
  CASE WHEN random()<0.01 THEN 'nan'::DOUBLE WHEN random()<0.01 THEN 'inf'::DOUBLE WHEN random()<0.01 THEN '-inf'::DOUBLE WHEN random()<0.02 THEN '-0.0'::DOUBLE ELSE (random()-0.5)*exp(random()*12) END AS "f64 odd",
  CASE WHEN random()<0.02 THEN 'nan'::FLOAT WHEN random()<0.01 THEN '-inf'::FLOAT ELSE (random()*3)::FLOAT END AS f32_odd, (random()*1e-42)::DOUBLE AS tiny, random()*1e300 AS enormous,
  round(random()*10,1) AS tenths, 42 AS constant, 3.5::DOUBLE AS "constant float", NULL::INTEGER AS empty,
  {null("DATE '1950-03-01' + (random()*30000)::INT")} AS "old dates", TIMESTAMP '2024-02-28 23:00:00' + INTERVAL (random()*7200) SECOND AS two_hours, (TIMESTAMP '1969-12-31 23:59:58' + INTERVAL (random()*4000) MILLISECOND)::TIMESTAMP_MS AS around_1970,
  (TIMESTAMP '2020-01-01' + to_seconds(floor(random()*3e7)))::TIMESTAMP_S AS secs, (TIMESTAMP '2024-01-01' + to_microseconds((random()*3e13)::BIGINT)) AS micros, make_timestamp_ns((1.7e18 + random()*1e12)::BIGINT) AS nanos, (TIMESTAMPTZ '2024-06-01 00:00:00+00' + to_minutes((random()*90000)::INT)) AS zoned,
  CASE WHEN random()<0.01 THEN 'infinity'::DATE ELSE DATE '2000-01-01' + (random()*9000)::INT END AS inf_dates, TIME '08:00:00' + INTERVAL (random()*30000) SECOND AS clock,
  {null('random()<0.3')} AS flag, uuid() AS uid, {null("list_extract(['red','it''s \"quoted\"','', 'blå, grønn','🐦‍⬛', 'NULL','a;b'], 1+(random()*random()*6.99)::INT % 7)")} AS word, 'k' || (random()*random()*900)::INT AS key900, 'note ' || i AS note,
  [i, i+1] AS list, {{'a': i}} AS rec, 'x'::BLOB AS blob, INTERVAL (i) MINUTE AS span
FROM range({N}) t(i)""")
con.execute(f"COPY odd TO '{out}/odd.parquet' (FORMAT parquet, ROW_GROUP_SIZE 6000)")
con.execute(f"""COPY (SELECT "row id", i16, u8, "epoch ms", dec, tenths, "old dates", two_hours, secs, flag, word, key900, "f64 odd" AS "with ""quotes"", and comma" FROM odd) TO '{out}/odd.csv' (HEADER)""")
con.execute(f"COPY (SELECT i8, dec, word, flag, rec, list, secs, two_hours FROM odd LIMIT 5000) TO '{out}/odd.ndjson' (FORMAT json)")
con.execute(f"COPY (SELECT i8, tenths, key900 FROM odd LIMIT 3000) TO '{out}/odd.json' (FORMAT json, ARRAY true)")
con.execute(f"COPY (SELECT u8, dec, word FROM odd LIMIT 1) TO '{out}/one-row.csv' (HEADER)")
(out / "eu.csv").write_text("navn;beløp;dato\n" + "".join(f"{random.choice(['Åse','Bjørn','Ola'])};{i},5;{1+i%28:02d}.0{1+i%9}.2024\n" for i in range(3000)), encoding="utf-8")
t = con.execute('SELECT "row id", i8, i16, u32_full, u64_full, "epoch ms", f32_odd, "f64 odd", "old dates", secs, micros, flag, word FROM odd').to_arrow_table()
cuts, a = [], 0                                             # record batches of uneven length, so validity bits start mid-byte
while a < t.num_rows: n = random.choice([1, 7, 63, 500, 2048, 4001]); cuts += t.slice(a, n).combine_chunks().to_batches(); a += n
with pa.ipc.new_file(out / "odd.arrow", t.schema) as w: [w.write_batch(b) for b in cuts]
with pa.ipc.new_stream(out / "odd.arrows", t.schema) as w: [w.write_batch(b) for b in cuts]
wb = openpyxl.Workbook(); ws = wb.active; ws.append(["name", "amount", "when"])
import datetime
for i in range(2000): ws.append([random.choice(["a", "b", "c"]), random.random() * 100, datetime.datetime(2024, 1, 1) + datetime.timedelta(hours=i)])
wb.save(out / "odd.xlsx")
print(*sorted(p.name for p in out.iterdir()))
