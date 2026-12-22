#!/usr/bin/env python3
"""Send the page's example scripts the same requests on PHP 8.3 and on the wasm build,
and compare every status and page.

usage: check_web.py <web dir> <wasm dir> [example...]   (needs node and php)
"""
import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlencode, urljoin

HERE = Path(__file__).resolve().parent


def get(url):
    return {"method": "GET", "url": url, "body": ""}


def post(url, *fields):
    return {"method": "POST", "url": url, "body": urlencode(fields)}


GOOD = [("name", "Ann <b>"), ("email", "ann@example.com"), ("topic", "bug"), ("message", "Hello from 1959")]
SCENARIOS = {
    "contact": [get("/"), post("/", ("name", ""), ("email", "bad"), ("topic", "cobol"), ("message", "hi")),
                post("/", *GOOD), get("/"), post("/", *GOOD)],
    "shop": [get("/"), get("/?sort=price"), get("/?cat=books&sort=year"), get("/?q=cobol"),
             get("/?cat=storage&q=disk&sort=price")],
    "guestbook": [get("/"), post("/", ("who", "Ann & Bob"), ("text", "Hello <world>\nsecond line")),
                  post("/", ("who", ""), ("text", "  Unsigned “note” — ok  ")), post("/", ("delete", "1")), get("/")],
    "login": [get("/"), post("/", ("user", "grace"), ("password", "no"), ("action", "login")),
              post("/", ("user", "Grace"), ("password", "cobol"), ("action", "login")), get("/"),
              get("/?theme=dark"), get("/"), post("/", ("action", "logout")), get("/")],
    "payroll": [get("/")],
    "inspect": [get("/"), post("/?from=form", ("fruit[]", "apple"), ("fruit[]", "pear"), ("ripe", "on")),
                get("/?colour=green&size[width]=3&size[height]=4")],
}


def normalise(body):
    body = re.sub(r"\d\d:\d\d:\d\d", "HH:MM:SS", body)
    return re.sub(r"\d{1,2} \w{3} \d{4} at \d\d:\d\d", "DATE", body)


def on_php(script, requests):
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(script, Path(d) / "index.php")
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        server = subprocess.Popen(["php", "-d", "display_errors=1", "-d", "error_reporting=E_ALL",
                                   "-d", f"session.save_path={d}", "-S", f"127.0.0.1:{port}", "-t", d],
                                  cwd=d, env={**os.environ, "TZ": "UTC"},
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    socket.create_connection(("127.0.0.1", port), 0.1).close()
                    break
                except OSError:
                    time.sleep(0.05)
            jar, seen = {}, []
            for req in requests:
                hops = 0
                while req and hops < 10:
                    headers = {"Host": "localhost", "User-Agent": "check"}
                    if jar:
                        headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in jar.items())
                    if req["method"] == "POST":
                        headers["Content-Type"] = "application/x-www-form-urlencoded"
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
                    conn.request(req["method"], req["url"], req["body"].encode() or None, headers)
                    res = conn.getresponse()
                    body = res.read().decode(errors="replace")
                    for name, value in res.getheaders():
                        if name.lower() == "set-cookie":
                            pair = value.split(";")[0]
                            key, _, val = pair.partition("=")
                            if re.search(r"max-age=0|expires=Thu, 01[- ]Jan[- ]1970", value, re.I):
                                jar.pop(key, None)
                            else:
                                jar[key] = val
                    seen.append({"request": f"{req['method']} {req['url']}", "status": res.status, "body": body})
                    location = res.getheader("Location")
                    req = get(urljoin(req["url"], location)) if location and res.status in (301, 302, 303) else None
                    hops += 1
            return seen
        finally:
            server.terminate()
            server.wait()


def on_wasm(wasm, script, requests):
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump(requests, f)
        f.flush()
        r = subprocess.run(["node", str(HERE / "run_web.js"), str(wasm), str(script), f.name],
                           capture_output=True, text=True, timeout=300)
    if r.returncode or not r.stdout:
        sys.exit(f"run_web.js failed ({r.returncode}): {r.stderr[-2000:]}")
    return json.loads(r.stdout)


def main():
    web, wasm = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    names = sys.argv[3:] or list(SCENARIOS)
    bad = 0
    for name in names:
        script = web / "examples" / f"{name}.php"
        want, got = on_php(script, SCENARIOS[name]), on_wasm(wasm, script, SCENARIOS[name])
        differs = None
        for i in range(max(len(want), len(got))):
            w = want[i] if i < len(want) else None
            g = got[i] if i < len(got) else None
            if not (w and g and w["status"] == g["status"] and normalise(w["body"]) == normalise(g["body"])):
                differs = (i, w, g)
                break
        ms = sorted(x["ms"] for x in got)[len(got) // 2] if got else None
        print(f"{'BAD' if differs else 'ok '} {name}: {len(got)} responses, median {ms} ms")
        if differs:
            bad += 1
            i, w, g = differs
            print(f"    response {i + 1}: {(w or g)['request']}")
            print(f"    status php {w and w['status']} / ours {g and g['status']}")
            a, b = normalise(w["body"] if w else "").split("\n"), normalise(g["body"] if g else "").split("\n")
            for n in range(max(len(a), len(b))):
                x, y = (a[n] if n < len(a) else "<end>"), (b[n] if n < len(b) else "<end>")
                if x != y:
                    print(f"    line {n + 1}: php  {x[:200]!r}\n              ours {y[:200]!r}")
                    break
            if g and g.get("err"):
                print("    stderr:", g["err"][:300])
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
