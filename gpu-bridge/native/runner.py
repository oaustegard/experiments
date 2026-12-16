#!/usr/bin/env python3
"""Native GPU Bridge runner: runs `metal` and `python` jobs from gpu-bridge-comms on this Mac.

Speaks the same protocol as the bridge page (web/index.html): polls /commits/main with an ETag,
claims a job by committing results/<id>/claim.json, commits result.json and files in one commit,
and comments on the wake PR. Browser tabs and this runner share the branch. Stdlib only, Python 3.9+.

    runner.py [--name mac-native] [--once] [--selftest] [--metal-run PATH | --metal-cmd CMD]
              [--python VENV_PYTHON] [--no-sandbox] [--api URL] [--repo OWNER/REPO]

Token: $GPU_BRIDGE_TOKEN, else the Keychain item `gpu-bridge-native`. See README.md.
"""
from __future__ import annotations

import argparse
import base64
import collections
import json
import os
import platform
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PAGE_VERSION = "native-2"
KINDS = ["metal", "python"]
BRANCH = "main"
HEARTBEAT_S = 15 * 60
MAX_TIMEOUT_MS = 1800000
FILE_CAP = 95 * 1024 * 1024
JOB_CAP = 400 * 1024 * 1024
HERE = Path(__file__).resolve().parent
ITEM = {"f32": 4, "u32": 4, "i32": 4, "u8": 1, "i8": 1, "u16": 2, "i16": 2, "f16": 2, "f64": 8}


def now_ms() -> int:
    return int(time.time() * 1000)


def log(*a) -> None:
    print(time.strftime("%H:%M:%S"), *a, flush=True)


class GhError(Exception):
    def __init__(self, msg, status=None):
        super().__init__(msg)
        self.status = status


def get_token() -> str | None:
    t = os.environ.get("GPU_BRIDGE_TOKEN", "").strip()
    if t:
        return t
    try:
        r = subprocess.run(["security", "find-generic-password", "-s", "gpu-bridge-native", "-w"],
                           capture_output=True, text=True, timeout=30)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def host_info() -> dict:
    h = {"os": platform.platform(), "machine": platform.machine(), "python": platform.python_version()}
    if sys.platform == "darwin":
        h["macos"] = platform.mac_ver()[0]
        try:
            h["chip"] = subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True,
                                       timeout=5).stdout.strip() or None
        except (OSError, subprocess.SubprocessError):
            h["chip"] = None
    return h


class Runner:
    def __init__(self, a, token: str):
        self.a, self.token = a, token
        self.api = a.api.rstrip("/")
        self.repo = a.repo
        self.tab = "native-" + socket.gethostname().split(".")[0].lower()
        self.name = a.name
        self.device = "Mac" if sys.platform == "darwin" else platform.system()
        self.host = host_info()
        self.root = Path(a.root).expanduser()
        self.hf = self.root / "hf"
        self.python = str(Path(a.python).expanduser())
        self.metal_cmd = shlex.split(a.metal_cmd) if a.metal_cmd else [str(Path(a.metal_run).expanduser())]
        self.use_sandbox = sys.platform == "darwin" and shutil.which("sandbox-exec") is not None and not a.no_sandbox
        self.etag = None
        self.tree: dict = {}
        self.skip: dict = {}          # id -> epoch seconds before which this runner leaves the job alone
        self.jobcache: dict = {}
        self.wake_pr = None
        self.wake_looked = False
        self.part_pr: dict = {}       # wake partition (YYYY-MM-DD) -> PR number
        self.current = None           # id of the job being run
        self.cancel_req = None        # its cancel.json, once seen
        self.opened_at = now_ms()
        self.last_beat = 0.0
        self.proc = None
        self.holder = None
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({})) \
            if urllib.parse.urlparse(self.api).hostname in ("127.0.0.1", "localhost") else urllib.request.build_opener()
        self.opener = opener

    # ------------------------------------------------------------ GitHub
    def gh1(self, path, method="GET", body=None, accept="application/vnd.github+json", etag=None, raw=False):
        headers = {"Authorization": "Bearer " + self.token, "Accept": accept, "X-GitHub-Api-Version": "2022-11-28",
                   "User-Agent": "gpu-bridge-native"}
        if etag:
            headers["If-None-Match"] = etag
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(self.api + path, data=data, method=method, headers=headers)
        try:
            with self.opener.open(req, timeout=120) as res:
                payload = res.read()
                return res.status, res.headers.get("ETag"), (payload if raw else (json.loads(payload) if payload else None))
        except urllib.error.HTTPError as e:
            if e.code == 304:
                return 304, None, None
            raise GhError(f"{method} {path}: HTTP {e.code} {e.read()[:200].decode('utf8', 'replace')}", e.code)
        except (urllib.error.URLError, OSError, ValueError) as e:
            raise GhError(f"{method} {path}: {e}", None)

    def gh(self, path, retry=True, **kw):
        attempt = 0
        while True:
            try:
                return self.gh1(path, **kw)
            except GhError as e:
                if not retry or attempt >= 3 or (e.status and e.status != 429 and e.status < 500):
                    raise
                time.sleep(1 * 3 ** attempt)
                attempt += 1

    R = property(lambda self: "/repos/" + self.repo)

    def blob(self, sha) -> bytes:
        return self.gh(f"{self.R}/git/blobs/{sha}", accept="application/vnd.github.raw+json", raw=True)[2]

    def commit_files(self, files: dict, message: str, guard=None):
        """{path: {text}|{bytes}|{remove}} in one commit; guard(paths) may return False to abort (None)."""
        entries = []
        for path, f in files.items():
            if f.get("remove"):
                entries.append({"path": path, "mode": "100644", "type": "blob", "sha": None})
                continue
            body = {"content": base64.b64encode(f["bytes"]).decode(), "encoding": "base64"} if "bytes" in f \
                else {"content": f["text"], "encoding": "utf-8"}
            sha = self.gh(f"{self.R}/git/blobs", method="POST", body=body)[2]["sha"]
            entries.append({"path": path, "mode": "100644", "type": "blob", "sha": sha})
        for attempt in range(6):
            head = self.gh(f"{self.R}/git/ref/heads/{BRANCH}")[2]["object"]["sha"]
            base_tree = self.gh(f"{self.R}/git/commits/{head}")[2]["tree"]["sha"]
            if guard:
                allt = self.gh(f"{self.R}/git/trees/{base_tree}?recursive=1")[2]["tree"]
                if not guard({e["path"]: e["sha"] for e in allt if e["type"] == "blob"}):
                    return None
            tree = self.gh(f"{self.R}/git/trees", method="POST", body={"base_tree": base_tree, "tree": entries})[2]["sha"]
            commit = self.gh(f"{self.R}/git/commits", method="POST",
                             body={"message": message, "tree": tree, "parents": [head]})[2]["sha"]
            try:
                self.gh(f"{self.R}/git/refs/heads/{BRANCH}", method="PATCH", body={"sha": commit, "force": False})
                return commit
            except GhError as e:
                if e.status not in (422, 409):
                    raise
                time.sleep(0.4 * (attempt + 1))
        raise GhError("The branch kept moving; gave up after 6 tries")

    def wake_pr_for(self, job: dict):
        """The page's wakePRFor(): the job's day PR (wake-YYYY-MM-DD) when job.json names one, else the legacy PR.
        The day PR is looked up, and reopened if closed; the CLI or the page opens it, so the runner never makes one."""
        w = job.get("wake") if isinstance(job, dict) else None
        if isinstance(w, dict) and w.get("pr"):
            return int(w["pr"])
        part = w.get("partition") if isinstance(w, dict) else None
        if not part:
            return self.legacy_wake_pr()
        if part not in self.part_pr:
            owner, ref = self.repo.split("/")[0], "wake-" + part
            prs = [x for x in (self.gh(f"{self.R}/pulls?state=all&per_page=10&head={owner}:{ref}")[2] or []) if (x.get("head") or {}).get("ref") == ref]
            pr = min(prs, key=lambda x: x["number"]) if prs else None
            if pr and pr.get("state") == "closed":
                self.gh(f"{self.R}/pulls/{pr['number']}", method="PATCH", body={"state": "open"})
            self.part_pr[part] = pr["number"] if pr else None
        return self.part_pr[part]

    def wake(self, job: dict, text: str) -> None:
        if self.a.no_wake:
            return
        try:
            n = self.wake_pr_for(job)
        except GhError as e:
            log("wake PR lookup failed:", e)
            n = None
        if not n:
            return
        try:
            self.gh(f"{self.R}/issues/{n}/comments", method="POST", body={"body": text}, retry=False)
        except GhError as e:
            log("wake comment failed:", e)

    def legacy_wake_pr(self):
        if not self.wake_looked:
            self.wake_looked = True
            try:
                import re
                prs = self.gh(f"{self.R}/pulls?state=open&per_page=50")[2] or []
                self.wake_pr = next((p["number"] for p in prs if re.match(r"^wake(/|$)", (p.get("head") or {}).get("ref", ""))), None)
            except GhError:
                self.wake_pr = None
        return self.wake_pr

    # ------------------------------------------------------------ identity
    def matches(self, job: dict) -> bool:
        """The page's wants(): a target (string or list) must match name, device label or tab id."""
        t = job.get("target")
        if t is None or t == "" or (isinstance(t, list) and not t):
            return True
        mine = [x.lower() for x in (self.name, self.device, self.tab)]
        return any(str(x).strip().lower() in mine for x in (t if isinstance(t, list) else [t]))

    def tab_file(self, error=None, stopped=None) -> dict:
        self.last_beat = time.time()
        info = {"tab": self.tab, "name": self.name, "device": self.device,
                "ua": f"gpu-bridge-native/{PAGE_VERSION} ({self.host.get('os')})", "adapter": self.host.get("chip"),
                "error": error, "stopped": stopped, "mode": "native", "pageVersion": PAGE_VERSION, "openedAt": self.opened_at,
                "lastSeen": now_ms(), "runtime": "native", "kinds": KINDS, "sandbox": "sandbox-exec" if self.use_sandbox else "none"}
        return {f"bridge/tabs/{self.tab}.json": {"text": json.dumps(info, indent=1) + "\n"}}

    # ------------------------------------------------------------ polling
    def poll(self) -> None:
        try:
            st, etag, data = self.gh(f"{self.R}/commits/{BRANCH}", etag=self.etag)
            if st != 304:
                t = self.gh(f"{self.R}/git/trees/{data['commit']['tree']['sha']}?recursive=1")[2]
                self.tree = {e["path"]: e["sha"] for e in t["tree"] if e["type"] == "blob"}
                self.etag = etag
        except GhError as e:
            if e.status in (401, 404):
                sys.exit(f"runner: GitHub answered {e.status}: check the token and repo ({self.repo})")
            log("poll failed:", e)
        if time.time() - self.last_beat > HEARTBEAT_S:
            try:
                self.commit_files(self.tab_file(), f"gpu-bridge: tab {self.tab} seen")
            except GhError as e:
                log("tab heartbeat failed:", e)

    def read_job(self, jid: str):
        sha = self.tree.get(f"jobs/{jid}/job.json")
        c = self.jobcache.get(jid)
        if c and c[0] == sha:
            return c[1]
        try:
            job = json.loads(self.blob(sha).decode())
            if not isinstance(job, dict):
                raise ValueError("not an object")
        except ValueError:
            job = {}
        job["id"] = jid
        self.jobcache[jid] = (sha, job)
        return job

    def pick(self):
        import re
        ids = [m.group(1) for p in self.tree if (m := re.match(r"^jobs/([^/]+)/job\.json$", p))]
        mine = []
        now = time.time()
        for jid in ids:
            if f"results/{jid}/result.json" in self.tree or f"results/{jid}/cancel.json" in self.tree or self.skip.get(jid, 0) > now:
                continue
            try:
                job = self.read_job(jid)
            except GhError as e:
                log("could not read job", jid, e)
                continue
            if job.get("kind") in KINDS and self.matches(job):
                mine.append(job)
        mine.sort(key=lambda j: j.get("created") or 0)
        return mine[0] if mine else None

    def claim(self, jid: str, ttl_ms: int) -> bool:
        me = {"tab": self.tab, "name": self.name, "at": now_ms(), "ua": f"gpu-bridge-native/{PAGE_VERSION}"}
        self.holder = None

        def guard(paths):
            if f"results/{jid}/result.json" in paths:
                return False
            c = paths.get(f"results/{jid}/claim.json")
            if not c:
                return True
            try:
                other = json.loads(self.blob(c).decode())
                self.holder = other
                return other.get("tab") == self.tab or now_ms() - other.get("at", 0) > ttl_ms
            except ValueError:
                return True
        files = {f"results/{jid}/claim.json": {"text": json.dumps(me) + "\n"}, **self.tab_file()}
        return self.commit_files(files, f"gpu-bridge: claim {jid}", guard) is not None

    # ------------------------------------------------------------ running
    def redact(self, s: str) -> str:
        return s.replace(self.token, "***") if self.token else s

    def run_proc(self, argv, cwd, env, timeout_s):
        """Run argv in its own process group; returns (returncode|None on timeout, last 200 log lines)."""
        tail = collections.deque(maxlen=200)
        p = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, start_new_session=True, text=True, errors="replace")
        self.proc = p

        def pump():
            for line in p.stdout:
                tail.append(self.redact(line.rstrip("\n")))
        th = threading.Thread(target=pump, daemon=True)
        th.start()
        try:
            # Wait in slices, polling the branch between them: a results/<id>/cancel.json from the page or
            # `gpu_bridge.py cancel` stops the job (rc None, self.cancel_req set).
            deadline = time.monotonic() + timeout_s
            rc = None
            while True:
                try:
                    rc = p.wait(timeout=max(0.0, min(self.a.poll * 2, deadline - time.monotonic())))
                    break
                except subprocess.TimeoutExpired:
                    if time.monotonic() >= deadline:
                        break
                    if self.cancel_seen():
                        break
            self.kill_group(p)
            p.wait()
            th.join(5)
            return rc, list(tail)
        finally:
            self.kill_group(p)
            self.proc = None

    def cancel_seen(self) -> bool:
        if not self.current:
            return False
        self.poll()
        sha = self.tree.get(f"results/{self.current}/cancel.json")
        if not sha:
            return False
        try:
            req = json.loads(self.blob(sha).decode())
        except (GhError, ValueError):
            req = {}
        self.cancel_req = {"at": req.get("at") or now_ms(), "by": req.get("by"), "reason": req.get("reason")}
        log(f"{self.current}: cancel requested by {req.get('by')}; stopping")
        return True

    @staticmethod
    def kill_group(p) -> None:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            pass

    def scrubbed_env(self) -> dict:
        bad = ("TOKEN", "SECRET", "KEY", "PASSWORD", "CREDENTIAL")
        return {k: v for k, v in os.environ.items() if not any(b in k.upper() for b in bad)}

    def download(self, jid: str, dest: Path) -> int:
        prefix = f"jobs/{jid}/"
        n = 0
        for path, sha in self.tree.items():
            if not path.startswith(prefix):
                continue
            rel = path[len(prefix):]
            if ".." in Path(rel).parts:
                raise ValueError(f"unsafe path {path}")
            f = dest / rel
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(self.blob(sha))
            n += 1
        return n

    def run_metal(self, job, wd: Path, in_dir: Path, out_dir: Path, timeout_ms: int, res: dict, files: dict):
        mj = job.get("metal_job")
        if not mj or not (in_dir / mj).is_file():
            raise ValueError(f"metal_job {mj!r} is not among the job's files")
        spec = json.loads((in_dir / mj).read_text())
        argv = self.metal_cmd + ["--out", str(out_dir), str(in_dir / mj)]
        rc, tail = self.run_proc(argv, str(in_dir), self.scrubbed_env(), timeout_ms / 1000)
        res["logs"] = tail
        res["sandbox"] = "none"
        if rc is None:
            res["status"], res["error"] = "error", f"Timed out after {timeout_ms} ms"
            return
        # metal_run writes <out>/<job name>/<buffer>.bin for every job of a job or batch; each goes to
        # results/<id>/<job name>/<buffer>.bin, keyed "<job name>/<buffer>", dtype from that job's outputs.
        dtypes = {}
        for jf in in_dir.rglob("*.json"):
            try:
                js = json.loads(jf.read_text())
            except (OSError, ValueError):
                continue
            if isinstance(js, dict) and js.get("format") == "metal-job/1":
                for o in js.get("outputs", []) or []:
                    dtypes[f"{js.get('name')}/{o.get('buffer')}"] = o.get("dtype")
        outputs: dict = {}
        rj = out_dir / "results.json"
        if rj.is_file():
            outputs["results"] = json.loads(rj.read_text())
        bufs = {}
        for b in sorted(out_dir.glob("*/*.bin")):
            rel = b.relative_to(out_dir).as_posix()
            key = rel[:-4]
            dt = dtypes.get(key)
            dt = dt if dt in ITEM else "u8"
            data = b.read_bytes()
            files[f"results/{job['id']}/{rel}"] = {"bytes": data}
            bufs[key] = {"dtype": dt, "length": len(data) // ITEM[dt], "file": rel}
        if bufs:
            outputs["buffers"] = bufs
        reports = sorted(out_dir.glob("*/report.json"))
        if len(reports) == 1 and reports[0].stat().st_size < 1_000_000:
            outputs["report"] = json.loads(reports[0].read_text())
        res["outputs"] = outputs
        if rc != 0:
            res["status"], res["error"] = "error", f"metal command exited with status {rc}"

    def run_python(self, job, wd: Path, in_dir: Path, out_dir: Path, timeout_ms: int, res: dict, files: dict):
        script = job.get("script")
        if not script or not (in_dir / script).is_file():
            raise ValueError(f"script {script!r} is not among the job's files")
        env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": str(wd), "JOB_IN": str(in_dir),
               "JOB_OUT": str(out_dir), "JOB_ID": job["id"], "HF_HOME": str(self.hf)}
        argv = [self.python, "-I", script]
        res["sandbox"] = "none"
        if self.use_sandbox:
            real = os.path.realpath
            argv = ["sandbox-exec", "-f", str(HERE / "python.sb"),
                    "-D", f"WORK={real(wd)}", "-D", f"HF={real(self.hf)}", "-D", f"VENV={real(str(Path(self.python).parent.parent))}",
                    "-D", f"HOME_REAL={real(str(Path.home()))}", "-D", f"NETWORK={'1' if job.get('network') else '0'}"] + argv
            res["sandbox"] = "sandbox-exec"
        rc, tail = self.run_proc(argv, str(in_dir), env, timeout_ms / 1000)
        res["logs"] = tail
        if rc is None:
            res["status"], res["error"] = "error", f"Timed out after {timeout_ms} ms"
            return
        if rc != 0:
            res["status"], res["error"] = "error", f"script exited with status {rc}"
            return
        outputs: dict = {}
        rj = out_dir / "result.json"
        if rj.is_file():
            try:
                v = json.loads(rj.read_text())
                outputs = v if isinstance(v, dict) else {"result": v}
            except ValueError as e:
                res["status"], res["error"] = "error", f"$JOB_OUT/result.json is not valid JSON: {e}"
                return
        listed, total = [], 0
        for f in sorted(p for p in out_dir.rglob("*") if p.is_file() and p != rj):
            size = f.stat().st_size
            rel = f.relative_to(out_dir).as_posix()
            if size > FILE_CAP:
                res["status"], res["error"] = "error", f"output {rel} is {size} bytes, over the {FILE_CAP} byte per-file cap"
                return
            total += size
            if total > JOB_CAP:
                res["status"], res["error"] = "error", f"outputs reached {total} bytes at {rel}, over the {JOB_CAP} byte per-job cap"
                return
            safe = "/".join("".join(c if c.isalnum() or c in "_.-" else "_" for c in part) for part in rel.split("/"))
            files[f"results/{job['id']}/{safe}"] = {"bytes": f.read_bytes()}
            listed.append({"file": safe, "bytes": size})
        if listed and "files" not in outputs:
            outputs["files"] = listed
        res["outputs"] = outputs

    def run_and_commit(self, job: dict, timeout_ms: int) -> None:
        jid, kind = job["id"], job["kind"]
        wd = self.root / "work" / jid
        shutil.rmtree(wd, ignore_errors=True)
        in_dir, out_dir = wd / "in", wd / "out"
        in_dir.mkdir(parents=True)
        out_dir.mkdir()
        self.hf.mkdir(parents=True, exist_ok=True)
        started = now_ms()
        res = {"status": "done", "logs": []}
        files: dict = {}
        self.current, self.cancel_req = jid, None
        try:
            self.download(jid, in_dir)
            (self.run_metal if kind == "metal" else self.run_python)(job, wd, in_dir, out_dir, timeout_ms, res, files)
        except (ValueError, OSError, json.JSONDecodeError) as e:
            res["status"], res["error"] = "error", str(e)
        finally:
            self.current = None
        cancel = self.cancel_req
        if cancel:
            by = cancel.get("by") or {}
            who = f"a session ({str(by.get('session') or '')[-8:]})" if by.get("via") == "cli" else f"tab {by.get('tab')} ({by.get('name')})"
            res.update(status="cancelled", outputs=None,
                       error=f"Cancelled by {who} after {round((cancel['at'] - started) / 1000)} s; the process group was killed.")
        finished = now_ms()
        result = {"id": jid, "startedAt": started, "finishedAt": finished, "runMs": finished - started,
                  "adapter": self.host.get("chip"), "device": self.device, "tab": self.tab, "tabName": self.name,
                  "ua": f"gpu-bridge-native/{PAGE_VERSION} ({self.host.get('os')})", "mode": "native",
                  "pageVersion": PAGE_VERSION, "kind": kind, "host": self.host, "sandbox": res.get("sandbox", "none"),
                  "status": res["status"], "logs": res.get("logs", [])[-200:]}
        if res.get("error"):
            result["error"] = self.redact(str(res["error"]))[:8000]
        if cancel:
            result.update(cancelledAt=cancel["at"], cancelledBy=cancel.get("by"), cancelledWhile="running",
                          **({"reason": cancel["reason"]} if cancel.get("reason") else {}))
        # A failed python job uploads nothing; a metal run that exited nonzero keeps its complete results.json.
        keep = res.get("outputs") is not None and (res["status"] == "done" or kind == "metal")
        if keep:
            result["outputs"] = res["outputs"]
        else:
            files = {}
        files[f"results/{jid}/result.json"] = {"text": json.dumps(result, indent=1) + "\n"}
        sha = self.commit_files({**files, **self.tab_file()}, f"gpu-bridge: {jid} {result['status']}")
        log(f"{jid}: {result['status']} in {result['runMs']} ms" + (f" ({result['error'].splitlines()[0]})" if result.get("error") else ""))
        self.wake(job, f"gpu-bridge: `{jid}` {result['status']} in {result['runMs']} ms — `results/{jid}/` at {sha[:7]}")
        if not self.a.keep_work:
            shutil.rmtree(wd, ignore_errors=True)

    def release(self, jid: str, why: str = "") -> bool:
        try:
            def guard(paths):
                c = paths.get(f"results/{jid}/claim.json")
                return bool(c) and json.loads(self.blob(c).decode()).get("tab") == self.tab
            return self.commit_files({f"results/{jid}/claim.json": {"remove": True}}, f"gpu-bridge: release {jid}", guard) is not None
        except (GhError, ValueError) as e:
            log(f"could not release {jid}: {e}")
            return False

    def give_up(self, jid: str, err: Exception, ttl_ms: int) -> None:
        msg = "Could not commit the result: " + str(err)
        log(jid, msg)
        self.skip[jid] = time.time() + ttl_ms / 1000
        try:
            result = {"id": jid, "finishedAt": now_ms(), "device": self.device, "tab": self.tab, "tabName": self.name,
                      "kind": self.jobcache.get(jid, (0, {}))[1].get("kind"), "status": "error", "error": self.redact(msg)[:8000],
                      "pageVersion": PAGE_VERSION, "mode": "native", "logs": []}
            sha = self.commit_files({f"results/{jid}/result.json": {"text": json.dumps(result, indent=1) + "\n"}},
                                    f"gpu-bridge: {jid} error", lambda paths: f"results/{jid}/result.json" not in paths)
            if sha:
                self.wake(self.jobcache.get(jid, (0, {}))[1], f"gpu-bridge: `{jid}` error (the result could not be committed) — `results/{jid}/` at {sha[:7]}")
                return
        except GhError:
            pass
        self.release(jid)

    def process(self, job: dict) -> bool:
        jid = job["id"]
        timeout_ms = min(max(int(job.get("timeoutMs") or 120000), 1000), MAX_TIMEOUT_MS)
        ttl_ms = timeout_ms + 300000
        try:
            claimed = self.claim(jid, ttl_ms)
        except GhError as e:
            log(f"could not claim {jid}: {e}")
            self.skip[jid] = time.time() + 60
            return False
        if not claimed:
            h = self.holder
            log(f"{jid}: taken" + (f" by tab {h.get('tab')}" if h else "") + "; backing off")
            self.skip[jid] = (h["at"] / 1000 + ttl_ms / 1000) if h and h.get("at") else time.time() + 60
            self.etag = None
            return False
        log(f"{jid}: claimed ({job['kind']}, timeout {timeout_ms} ms)")
        try:
            self.run_and_commit(job, timeout_ms)
        except KeyboardInterrupt:
            if self.proc:
                self.kill_group(self.proc)
            log(f"{jid}: interrupted; releasing the claim")
            self.release(jid)
            raise
        except Exception as e:  # noqa: BLE001 - any failure must not leave the claim behind
            self.give_up(jid, e, ttl_ms)
        self.etag = None
        return True

    def loop(self) -> None:
        signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
        self.commit_files(self.tab_file(), f"gpu-bridge: tab {self.tab} seen")
        log(f"tab {self.tab} name {self.name!r} kinds {KINDS} sandbox {'sandbox-exec' if self.use_sandbox else 'none'}; polling {self.repo}")
        while True:
            self.poll()
            job = self.pick()
            if job and self.process(job) and self.a.once:
                return
            if not job or not self.a.once:
                time.sleep(self.a.poll)


def selftest(r: Runner) -> int:
    rows = []

    def row(name, ok, detail=""):
        rows.append((name, "ok" if ok else "FAIL" if ok is False else "warn", detail))
    row("token", bool(r.token), "found" if r.token else "set GPU_BRIDGE_TOKEN or add the Keychain item gpu-bridge-native")
    try:
        d = r.gh(f"{r.R}")[2]
        row("repo access", True, f"{d.get('full_name')} push={ (d.get('permissions') or {}).get('push')}")
    except GhError as e:
        row("repo access", False, str(e)[:120])
    if Path(r.python).exists():
        code = ("import json\nout={}\n"
                "try:\n import mlx.core as mx; out['mlx']=getattr(mx,'__version__','ok')\nexcept Exception as e: out['mlx']=repr(e)\n"
                "try:\n import torch; out['torch']=torch.__version__; out['mps']=bool(torch.backends.mps.is_available())\nexcept Exception as e: out['torch']=repr(e)\n"
                "print(json.dumps(out))")
        p = subprocess.run([r.python, "-I", "-c", code], capture_output=True, text=True)
        row("python venv", p.returncode == 0, r.python)
        try:
            info = json.loads(p.stdout.strip().splitlines()[-1])
            row("mlx", "mlx" in info and not str(info["mlx"]).startswith("Mod"), str(info.get("mlx")))
            row("torch", "mps" in info, str(info.get("torch")))
            row("torch mps available", info.get("mps") if "mps" in info else None, str(info.get("mps")))
        except (IndexError, ValueError):
            row("python imports", False, (p.stderr or p.stdout)[-120:])
    else:
        row("python venv", False, f"{r.python} missing")
    mc = r.metal_cmd[0]
    row("metal cmd", bool(shutil.which(mc) or Path(mc).exists()), " ".join(r.metal_cmd))
    row("sandbox-exec", bool(shutil.which("sandbox-exec")), "present" if shutil.which("sandbox-exec") else "absent (python jobs run unsandboxed)")
    w = max(len(x[0]) for x in rows)
    for n, s, d in rows:
        print(f"{n:<{w}}  {s:<4}  {d}")
    return 0 if all(s != "FAIL" for _, s, _ in rows) else 1


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Native GPU Bridge runner for metal and python jobs (see README.md).")
    ap.add_argument("--name", default="mac-native", help="tab name a session targets with --target (default mac-native)")
    ap.add_argument("--api", default="https://api.github.com")
    ap.add_argument("--repo", default="oaustegard/gpu-bridge-comms")
    ap.add_argument("--root", default="~/.gpu-bridge-native", help="work dirs and HF cache live here")
    ap.add_argument("--python", default="~/.gpu-bridge-native/venv/bin/python", help="interpreter for python jobs")
    ap.add_argument("--metal-run", default="~/metal-emulator/validation/mac/metal_run", help="compiled metal_run binary")
    ap.add_argument("--metal-cmd", help="full command in place of --metal-run, e.g. 'python3 run_emulator.py'; gets --out DIR JOB")
    ap.add_argument("--poll", type=float, default=5.0, help="seconds between polls")
    ap.add_argument("--once", action="store_true", help="process one job, then exit")
    ap.add_argument("--selftest", action="store_true", help="check token, repo, venv, metal_run, sandbox-exec; print a table")
    ap.add_argument("--no-sandbox", action="store_true", help="run python jobs without sandbox-exec (unsafe)")
    ap.add_argument("--no-wake", action="store_true", help="do not comment on the wake PR")
    ap.add_argument("--keep-work", action="store_true", help="keep job work dirs after the result is committed")
    a = ap.parse_args(argv)
    token = get_token()
    if not token and not a.selftest:
        sys.exit("runner: no token. Set GPU_BRIDGE_TOKEN or store it: security add-generic-password -s gpu-bridge-native -a \"$USER\" -w")
    r = Runner(a, token or "")
    if a.selftest:
        return selftest(r)
    if a.no_sandbox:
        print("!!! --no-sandbox: python jobs run with this user's full file and network access !!!", file=sys.stderr, flush=True)
    elif not r.use_sandbox:
        print("WARNING: sandbox-exec is not available here; python jobs run WITHOUT a sandbox.", file=sys.stderr, flush=True)
    # The runner's last word goes to its tab file, so a session sees why it went quiet
    # (`gpu_bridge.py bridge` prints `error` and `stopped`) without asking what the Terminal showed.
    try:
        r.loop()
    except KeyboardInterrupt:
        log("stopped")
        _last_word(r, None, "stopped by the user (Ctrl-C or SIGTERM)")
    except BaseException as e:
        import traceback
        tb = traceback.format_exc()
        log("crashed:\n" + tb)
        _last_word(r, r.redact(tb)[-4000:], f"crashed: {type(e).__name__}: {r.redact(str(e))[:300]}")
        return 1
    return 0


def _last_word(r, error, stopped) -> None:
    try:
        r.commit_files(r.tab_file(error=error, stopped=stopped), f"gpu-bridge: tab {r.tab} {stopped.split(':')[0]}")
    except Exception as e:
        log(f"could not record the stop in the repo: {e}")


if __name__ == "__main__":
    sys.exit(main())
