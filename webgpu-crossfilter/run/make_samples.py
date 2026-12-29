"""Builds the page's three sample files from New York's published yellow-taxi trip records.

    python3 run/make_samples.py RAW_DIR OUT_DIR        (needs the duckdb package)

RAW_DIR is filled from the Taxi & Limousine Commission's server when a file is missing: four months of trips
(2024-01 to 2024-04) and the zone lookup. Rows are kept as published, odd values included; the columns are renamed, the numeric
codes for payment and location become names, and minutes and hour are worked out from the two timestamps.
"""
import sys, urllib.request
from pathlib import Path
import duckdb

BASE = "https://d37ci6vzurychx.cloudfront.net/"
MONTHS = ["2024-01", "2024-02", "2024-03", "2024-04"]
raw, out = Path(sys.argv[1]), Path(sys.argv[2])
raw.mkdir(parents=True, exist_ok=True); out.mkdir(parents=True, exist_ok=True)
for url, f in [(f"{BASE}trip-data/yellow_tripdata_{m}.parquet", raw / f"yellow_{m}.parquet") for m in MONTHS] + [(BASE + "misc/taxi_zone_lookup.csv", raw / "zones.csv")]:
    if not f.exists():
        urllib.request.urlretrieve(url, f)

SQL = """
SELECT tpep_pickup_datetime::TIMESTAMP_S AS picked_up,
       hour(tpep_pickup_datetime)::UTINYINT AS hour,
       dayname(tpep_pickup_datetime) AS weekday,
       round(date_diff('second', tpep_pickup_datetime, tpep_dropoff_datetime) / 60, 2)::DOUBLE AS minutes,
       trip_distance AS miles, fare_amount AS fare, tip_amount AS tip, total_amount AS total,
       passenger_count::TINYINT AS passengers,
       CASE payment_type WHEN 0 THEN 'Flex fare' WHEN 1 THEN 'Credit card' WHEN 2 THEN 'Cash' WHEN 3 THEN 'No charge' WHEN 4 THEN 'Dispute' ELSE 'Unknown' END AS payment,
       a.Borough AS from_borough, a.Zone AS from_zone, b.Zone AS to_zone
FROM read_parquet({files}) t
LEFT JOIN read_csv('{zones}') a ON a.LocationID = t.PULocationID
LEFT JOIN read_csv('{zones}') b ON b.LocationID = t.DOLocationID
{where} ORDER BY tpep_pickup_datetime"""
con = duckdb.connect()
for name, months, where in [("taxi-1m", MONTHS[:1], "WHERE hash(t.tpep_pickup_datetime, t.PULocationID, t.total_amount) % 3 = 0"), ("taxi-3m", MONTHS[:1], ""), ("taxi-13m", MONTHS, "")]:
    f = out / f"{name}.parquet"
    q = SQL.format(files=[str(raw / f"yellow_{m}.parquet") for m in months], zones=raw / "zones.csv", where=where)
    con.execute(f"COPY ({q}) TO '{f}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 250000)")
    print(name, con.execute(f"SELECT count(*) FROM '{f}'").fetchone()[0], "rows", round(f.stat().st_size / 1e6, 1), "MB")
for name, n in [("taxi-10k", 10_000), ("taxi-100k", 100_000), ("taxi-300k", 300_000)]:      # for the benchmark only
    con.execute(f"COPY (SELECT * FROM '{out}/taxi-1m.parquet' LIMIT {n}) TO '{out}/{name}.parquet' (FORMAT parquet, COMPRESSION zstd)")
