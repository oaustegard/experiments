"""Checks server.py's API locally: auth, the argument allowlist, streaming, bundles,
per-token job isolation, cancel, and UTF-8-safe offsets.

    python3 -m pytest server          # or python3 server/test_server.py

It needs the `modal` CLI on PATH, no network and no real token.
A fake but well-formed token is enough: `--version` never contacts Modal, and the
cancelled `run` is stopped before (or while) it fails to connect.
"""

import http.client
import io
import json
import os
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import server

A = {"x-modal-token-id": "ak-test0000000000", "x-modal-token-secret": "as-test0000000000"}
OTHER = {"x-modal-token-id": "ak-other000000000", "x-modal-token-secret": "as-other000000000"}


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def request(port, method, path, headers=None, body=b""):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
    c.request(method, path, body=body, headers=headers or {})
    r = c.getresponse()
    return r.status, r.read().decode()


def request_bytes(port, path, headers):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
    c.request("GET", path, headers=headers)
    r = c.getresponse()
    return r.status, r.read()


def tgz(files):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for name, data in files.items():
            ti = tarfile.TarInfo(name)
            ti.size = len(data)
            t.addfile(ti, io.BytesIO(data))
    return buf.getvalue()


def check(label, cond):
    print(("ok  " if cond else "FAIL"), label)
    return cond


def unit_offsets():
    j = server.Job("x", "o", [])
    j.append("aé".encode()[:2])  # 'a' and the first byte of é
    r1 = j.read(0)
    j.append("é".encode()[1:] + b"b")
    r2 = j.read(r1[1])
    return check("offsets stop before a split character", r1 == ("a", 1) and r2 == ("éb", 4))


def main():
    ok = unit_offsets()
    port = free_port()
    work = tempfile.mkdtemp()
    proc = subprocess.Popen([sys.executable, str(HERE / "server.py")],
                            env={**os.environ, "PORT": str(port), "RELAY_WORK": work})
    try:
        for _ in range(100):
            try:
                request(port, "GET", "/status")
                break
            except OSError:
                time.sleep(0.1)
        ok &= check("status", request(port, "GET", "/status") == (200, '{"running": 0}'))
        ok &= check("no token is 401", request(port, "POST", "/jobs", {"x-relay-args": '["app","list"]'})[0] == 401)
        ok &= check("token subcommand refused", request(port, "POST", "/jobs", {**A, "x-relay-args": '["token","set"]'})[0] == 403)
        ok &= check("non-array args refused", request(port, "POST", "/jobs", {**A, "x-relay-args": '"app"'})[0] == 400)

        s, body = request(port, "POST", "/jobs", {**A, "x-relay-args": '["--version"]', "x-relay-stream": "1"})
        events = [json.loads(line) for line in body.splitlines()]
        ok &= check("stream: job, output with next, exit 0",
                    s == 200 and "job" in events[0] and "modal client version" in events[1]["out"]
                    and events[1]["next"] > 0 and events[-1]["exit"] == 0)
        ok &= check("empty relay-out/ (made for every job) is not kept", not events[-1].get("artifact"))

        s, body = request(port, "POST", "/jobs", {**A, "x-relay-args": '["--version"]'},
                          tgz({"../evil.txt": b"x"}))
        ok &= check("path traversal in bundle refused", s == 400 and "outside the destination" in body)

        s, body = request(port, "POST", "/jobs", {**A, "x-relay-args": '["--version"]', "x-relay-stream": "1"},
                          tgz({"relay-out/result.txt": b"42\n"}))
        end = json.loads(body.splitlines()[-1])
        jid0 = json.loads(body.splitlines()[0])["job"]
        ok &= check("relay-out/ reported in the exit event", end.get("artifact", 0) > 0)
        s, art = request_bytes(port, f"/jobs/{jid0}/artifact", A)
        with tarfile.open(fileobj=io.BytesIO(art)) as t:
            got = t.extractfile("./result.txt").read() if s == 200 else None
        ok &= check("artifact download has the file", got == b"42\n")
        ok &= check("artifact refused to another token", request(port, "GET", f"/jobs/{jid0}/artifact", OTHER)[0] == 404)

        job_py = b"import modal\napp = modal.App('relay-test')\n@app.local_entrypoint()\ndef main():\n    pass\n"
        s, body = request(port, "POST", "/jobs", {**A, "x-relay-args": '["run","job.py"]'}, tgz({"job.py": job_py}))
        jid = json.loads(body)["job"]
        ok &= check("unstreamed start is 202", s == 202)
        ok &= check("other token cannot read the job", request(port, "GET", f"/jobs/{jid}", OTHER)[0] == 404)
        ok &= check("cancel accepted", request(port, "POST", f"/jobs/{jid}/cancel", A)[0] == 202)
        for _ in range(300):
            snap = json.loads(request(port, "GET", f"/jobs/{jid}", A)[1])
            if snap["status"] == "done":
                break
            time.sleep(0.1)
        ok &= check("cancelled job ends with nonzero exit", snap["status"] == "done" and snap["exit"] != 0)
        ok &= check("job directory removed", not os.path.exists(os.path.join(work, jid)))
    finally:
        proc.terminate()
        proc.wait()
    print("all passed" if ok else "FAILED")
    return 0 if ok else 1


def test_server():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
