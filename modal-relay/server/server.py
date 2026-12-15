"""Runs the Modal CLI on behalf of callers that cannot speak gRPC over HTTP/2.

Claude Code on the Web sends HTTPS through a proxy that re-terminates TLS without
offering h2, so the Modal client cannot reach api.modal.com from there. This server
runs inside a Cloudflare Container, which has ordinary egress, and exposes the CLI
over plain HTTP/1.1. The Worker in ../worker authenticates and forwards to it.

  POST /jobs                 start `modal <args>`; body is an optional tar.gz of the
                             working directory; args come from the x-relay-args header
                             (a JSON array). With x-relay-stream: 1 the response is
                             NDJSON: {"job"}, {"out", "next"}..., {"hb"} every 15 s of
                             silence, then {"exit"}. Without it, 202 {"job"}.
  GET  /jobs/<id>?since=N    {status, exit, out, next, dropped, elapsed}; `out` is the
                             output from byte offset N, `next` the offset to ask for next.
  GET  /jobs/<id>/artifact   the job's relay-out/ directory as a tar.gz, when it wrote one;
                             `artifact` in the status and exit event gives its size.
  POST /jobs/<id>/cancel     SIGINT (Modal stops the app cleanly), SIGKILL after 20 s.
  GET  /status               {running} for the Worker's idle check; carries no job data.

Credentials arrive per request in x-modal-token-id / x-modal-token-secret and reach
the CLI only through its environment. Each job gets its own HOME, removed when the
job ends; only its relay-out/ tarball stays on disk, until the job is reaped. A job is visible only to callers presenting the
same token id (compared as a SHA-256 digest).
"""

import base64
import codecs
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

WORK = os.environ.get("RELAY_WORK", "/work")
MAX_BUNDLE = 64 * 1024 * 1024  # compressed upload
MAX_LOG = 8 * 1024 * 1024  # per job; older output is dropped first
KEEP_FINISHED = 6 * 3600  # seconds a finished job's log stays readable
HEARTBEAT = 15.0
# First CLI word allowed. Leaves out token/setup/profile/config, which write
# credentials to disk, and shell, which needs a TTY.
ALLOWED = {"run", "deploy", "serve", "app", "volume", "secret", "dict", "queue",
           "nfs", "container", "environment", "function", "image", "billing",
           "--version", "--help"}
REQUIREMENTS = "relay-requirements.txt"
OUT_DIR = "relay-out"  # files a job leaves here come back as GET /jobs/<id>/artifact
MAX_ARTIFACT = 512 * 1024 * 1024  # compressed
TOKEN_ID = re.compile(r"^ak-[A-Za-z0-9_-]{8,64}$")
TOKEN_SECRET = re.compile(r"^as-[A-Za-z0-9_-]{8,64}$")


class Job:
    def __init__(self, job_id, owner, args):
        self.id = job_id
        self.owner = owner
        self.args = args
        self.buf = bytearray()
        self.dropped = 0  # bytes discarded from the front of buf
        self.exit = None
        self.started = time.time()
        self.ended = None
        self.proc = None
        self.artifact = None  # bytes in the relay-out tarball, once packed
        self.cond = threading.Condition()

    def append(self, data):
        with self.cond:
            self.buf += data
            over = len(self.buf) - MAX_LOG
            if over > 0:
                del self.buf[:over]
                self.dropped += over
            self.cond.notify_all()

    def finish(self, code):
        with self.cond:
            self.exit = code
            self.ended = time.time()
            self.cond.notify_all()

    def total(self):
        return self.dropped + len(self.buf)

    def read(self, since):
        """Text from byte offset `since`, and the offset to read from next.

        Stops before a UTF-8 character that has not fully arrived, so offsets
        handed out always fall on character boundaries."""
        with self.cond:
            data = bytes(self.buf[max(since - self.dropped, 0):])
            done = self.exit is not None
            end = self.total()
        dec = codecs.getincrementaldecoder("utf-8")("replace")
        text = dec.decode(data, final=done)
        return text, end - len(dec.getstate()[0])

    def snapshot(self, since):
        text, nxt = self.read(since)
        return {"job": self.id, "status": "running" if self.exit is None else "done",
                "exit": self.exit, "out": text, "next": nxt,
                "dropped": self.dropped, "artifact": self.artifact,
                "elapsed": round((self.ended or time.time()) - self.started, 1)}


JOBS = {}
JOBS_LOCK = threading.Lock()


def digest(token_id):
    return hashlib.sha256(token_id.encode()).hexdigest()


def artifact_path(job_id):
    return os.path.join(WORK, f"{job_id}.out.tar.gz")


def reap():
    now = time.time()
    with JOBS_LOCK:
        for jid in [j.id for j in JOBS.values() if j.ended and now - j.ended > KEEP_FINISHED]:
            del JOBS[jid]
            if os.path.exists(artifact_path(jid)):
                os.remove(artifact_path(jid))


def pack_artifact(job, workdir):
    """Tar relay-out/ next to the work directory before that is removed."""
    out = os.path.join(workdir, OUT_DIR)
    if not os.path.isdir(out) or not os.listdir(out):
        return
    path = artifact_path(job.id)
    with tarfile.open(path, "w:gz") as tar:
        tar.add(out, arcname=".")
    size = os.path.getsize(path)
    if size > MAX_ARTIFACT:
        os.remove(path)
        job.append(f"[relay] {OUT_DIR}/ packs to {size} bytes, over {MAX_ARTIFACT}; not kept\n".encode())
        return
    job.artifact = size
    job.append(f"[relay] {OUT_DIR}/ kept: {size} bytes, GET /jobs/{job.id}/artifact\n".encode())


def extract(bundle, dest):
    with tarfile.open(fileobj=io.BytesIO(bundle), mode="r:*") as tar:
        tar.extractall(dest, filter="data")  # rejects absolute paths, .., links out


def run_job(job, workdir, env):
    code = -1
    try:
        code = run_cli(job, workdir, env)
    except Exception as e:  # noqa: BLE001 - any failure must still end the job with an exit
        job.append(f"[relay] {type(e).__name__}: {e}\n".encode())
    try:
        pack_artifact(job, workdir)
    except (OSError, tarfile.TarError) as e:
        job.append(f"[relay] could not pack {OUT_DIR}/: {e}\n".encode())
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        job.finish(code)  # last, so a caller who sees the exit can fetch the artifact


def run_cli(job, workdir, env):
    """Run pip (when asked) and the CLI; return the exit status."""
    if os.path.exists(os.path.join(workdir, REQUIREMENTS)):
        deps = os.path.join(workdir, ".relay-deps")
        job.append(f"[relay] pip install -r {REQUIREMENTS}\n".encode())
        pip = subprocess.run(
            [sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
             "--target", deps, "-r", REQUIREMENTS],
            cwd=workdir, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False)
        job.append(pip.stdout)
        if pip.returncode != 0:
            job.append(b"[relay] pip install failed\n")
            return pip.returncode
        env["PYTHONPATH"] = deps
    job.proc = subprocess.Popen(
        ["modal", *job.args], cwd=workdir, env=env, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
    assert job.proc.stdout is not None
    while chunk := job.proc.stdout.read1(65536):
        job.append(chunk)
    return job.proc.wait()


def cancel(job):
    proc = job.proc
    if proc is None or job.exit is not None:
        return
    try:
        os.killpg(proc.pid, signal.SIGINT)
    except ProcessLookupError:
        return

    def escalate():
        if job.exit is None:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
    threading.Timer(20, escalate).start()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # one line per request, no headers
        sys.stderr.write(f"{self.command} {self.path.split('?')[0]}\n")

    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def caller(self):
        tid = self.headers.get("x-modal-token-id", "")
        tsec = self.headers.get("x-modal-token-secret", "")
        if not (TOKEN_ID.match(tid) and TOKEN_SECRET.match(tsec)):
            return None
        return tid, tsec

    def body(self):
        """The request body, sized or chunked (the Worker may forward either); None if too big."""
        if "chunked" in self.headers.get("transfer-encoding", "").lower():
            out = bytearray()
            while True:
                size = int(self.rfile.readline().split(b";")[0].strip() or b"0", 16)
                if size == 0:
                    while self.rfile.readline() not in (b"\r\n", b"\n", b""):
                        pass  # trailers
                    break
                if len(out) + size > MAX_BUNDLE:
                    return None
                out += self.rfile.read(size)
                self.rfile.readline()
            return bytes(out)
        length = int(self.headers.get("content-length") or 0)
        if length > MAX_BUNDLE:
            return None
        return self.rfile.read(length) if length else b""

    def owned_job(self, jid, tid):
        job = JOBS.get(jid)
        if job is None or job.owner != digest(tid):
            return None
        return job

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/status":
            with JOBS_LOCK:
                running = sum(1 for j in JOBS.values() if j.exit is None)
            return self.reply(200, {"running": running})
        m = re.fullmatch(r"/jobs/([0-9a-f]{32})(/artifact)?", url.path)
        if not m:
            return self.reply(404, {"error": "not found"})
        who = self.caller()
        if who is None:
            return self.reply(401, {"error": "missing or malformed Modal token"})
        job = self.owned_job(m.group(1), who[0])
        if job is None:
            return self.reply(404, {"error": "no such job"})
        if m.group(2):
            return self.send_artifact(job)
        since = int(parse_qs(url.query).get("since", ["0"])[0] or 0)
        self.reply(200, job.snapshot(since))

    def send_artifact(self, job):
        path = artifact_path(job.id)
        if job.artifact is None or not os.path.exists(path):
            return self.reply(404, {"error": f"job left no {OUT_DIR}/", "status":
                                    "running" if job.exit is None else "done"})
        self.send_response(200)
        self.send_header("content-type", "application/gzip")
        self.send_header("content-length", str(os.path.getsize(path)))
        self.end_headers()
        with open(path, "rb") as f:
            shutil.copyfileobj(f, self.wfile)

    def do_POST(self):
        url = urlparse(self.path)
        who = self.caller()
        m = re.fullmatch(r"/jobs/([0-9a-f]{32})/cancel", url.path)
        if m:
            if who is None:
                return self.reply(401, {"error": "missing or malformed Modal token"})
            job = self.owned_job(m.group(1), who[0])
            if job is None:
                return self.reply(404, {"error": "no such job"})
            cancel(job)
            return self.reply(202, {"job": job.id, "cancelling": job.exit is None})
        if url.path != "/jobs":
            return self.reply(404, {"error": "not found"})
        if who is None:
            return self.reply(401, {"error": "missing or malformed Modal token"})
        try:
            raw = self.headers.get("x-relay-args", "")
            if raw and not raw.startswith("["):
                raw = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode()
            args = json.loads(raw)
            if not (isinstance(args, list) and args and all(isinstance(a, str) for a in args)):
                raise ValueError(raw)
        except ValueError:  # covers JSONDecodeError, binascii.Error and UnicodeDecodeError
            return self.reply(400, {"error": "x-relay-args must be a non-empty JSON array of strings"})
        if args[0] not in ALLOWED:
            return self.reply(403, {"error": f"modal {args[0]} is not relayed", "allowed": sorted(ALLOWED)})
        bundle = self.body()
        if bundle is None:
            return self.reply(413, {"error": f"bundle over {MAX_BUNDLE} bytes"})

        reap()
        job = Job(secrets.token_hex(16), digest(who[0]), args)
        workdir = os.path.join(WORK, job.id)
        os.makedirs(workdir)
        if bundle:
            try:
                extract(bundle, workdir)
            except (tarfile.TarError, OSError) as e:  # FilterError is a TarError
                shutil.rmtree(workdir, ignore_errors=True)
                return self.reply(400, {"error": f"bundle is not a readable tar archive: {e}"})
        out = os.path.join(workdir, OUT_DIR)
        if not os.path.lexists(out):
            os.makedirs(out)  # exists up front, so `modal volume get V /x relay-out/` lands inside it
        env = {"PATH": os.environ["PATH"], "HOME": workdir, "LANG": "C.UTF-8",
               "PYTHONUNBUFFERED": "1", "TERM": "dumb", "COLUMNS": "160", "NO_COLOR": "1",
               "MODAL_TOKEN_ID": who[0], "MODAL_TOKEN_SECRET": who[1]}
        with JOBS_LOCK:
            JOBS[job.id] = job
        threading.Thread(target=run_job, args=(job, workdir, env), daemon=True).start()

        if self.headers.get("x-relay-stream") != "1":
            return self.reply(202, {"job": job.id})
        self.stream(job)

    def stream(self, job):
        self.send_response(200)
        self.send_header("content-type", "application/x-ndjson")
        self.send_header("transfer-encoding", "chunked")
        self.send_header("cache-control", "no-store")
        self.end_headers()

        def send(obj):
            line = (json.dumps(obj) + "\n").encode()
            self.wfile.write(b"%x\r\n%s\r\n" % (len(line), line))
            self.wfile.flush()

        offset = seen = 0
        try:
            send({"job": job.id})
            while True:
                with job.cond:
                    if job.exit is None and job.total() == seen:
                        job.cond.wait(HEARTBEAT)
                    seen = job.total()
                text, nxt = job.read(offset)
                if text:
                    send({"out": text, "next": nxt})
                    offset = nxt
                elif job.exit is None and job.total() == seen:
                    send({"hb": round(time.time() - job.started)})
                if job.exit is not None and offset == job.total():
                    send({"exit": job.exit, "elapsed": round(job.ended - job.started, 1),
                          "artifact": job.artifact})
                    break
            self.wfile.write(b"0\r\n\r\n")
        except (BrokenPipeError, ConnectionResetError):
            pass  # caller went away; the job keeps running and GET /jobs/<id> still reads it


def main():
    os.makedirs(WORK, exist_ok=True)
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    server.daemon_threads = True
    sys.stderr.write(f"modal-relay listening on {port}\n")
    server.serve_forever()


if __name__ == "__main__":
    main()
