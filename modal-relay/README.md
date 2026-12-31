# modal-relay: running Modal jobs from Claude Code on the Web

modal-relay lets a Claude Code on the Web (CCotw) session run [Modal](https://modal.com) jobs.
Modal runs Python functions on cloud GPUs and CPUs, and its client talks to `api.modal.com` over
gRPC, which needs HTTP/2. A CCotw session's HTTPS proxy re-terminates TLS and offers no HTTP/2, so
`modal app list` ends in `Connection lost` and a network secret holding the Modal token is never
used. (A network secret is an environment setting that makes the proxy add a stored credential's
headers to requests for named hosts.)

modal-relay runs the stock Modal CLI in a Cloudflare Container, whose outbound traffic is not
intercepted, and exposes it through a Cloudflare Worker over plain HTTP/1.1 at
**https://modal-relay.austegard.workers.dev**. A session sends the CLI arguments and a tarball of
its job directory, and gets the CLI's output back as a stream.

**Status: deployed and working, 2026-12-15.** From a CCotw session it has run CPU functions
(`.remote()` and `.map()`, 15 s for a small job including the relay's start) and a T4 GPU job
(torch on a Tesla T4, CUDA 12.4), and returned their result files.

## Use

The client is `scripts/modal_relay.py` in the `oaustegard/claude-workspace` repo, and the commands
below run from that repo's root. It packs the job directory, starts the job and streams its output;
its exit status is the job's.

```bash
python3 scripts/modal_relay.py -- app list
python3 scripts/modal_relay.py --dir path/to/job --out results/ -- run job.py   # fetches relay-out/
python3 scripts/modal_relay.py --dir path/to/job -- run job.py::other_entrypoint
python3 scripts/modal_relay.py --detach --dir path/to/job -- run --detach job.py   # see below
python3 scripts/modal_relay.py --logs JOB --follow
python3 scripts/modal_relay.py --fetch JOB --out results/
python3 scripts/modal_relay.py --cancel JOB
```

The relay runs `modal <args>` in the unpacked directory, as the CLI would locally, so:

- `modal run job.py` imports `job.py` on the relay, so its top-level imports must be installed
  there. Only `modal` and the standard library are. Import heavy libraries inside the Modal
  function or under `with image.imports():`, or list them in a `relay-requirements.txt` in the
  job directory, which the relay pip-installs before running the CLI.
- The relay's Python is 3.12, and `modal.Image.debian_slim()` defaults to the local Python version,
  so remote images get 3.12 unless the job names another.
- Files come back through `relay-out/`: whatever the job (typically its `local_entrypoint`) writes
  under `relay-out/` in its directory is packed when the CLI exits, kept for 6 hours on the container's disk (512 MB
  compressed at most; uploads are capped lower, at 64 MB, because the server holds them in memory), and downloaded by `--out DIR` or `--fetch JOB --out DIR`.
  The server creates `relay-out/` empty before each job and keeps it only if the job filled it. Without that,
  `modal volume get V /f relay-out/` writes a file named `relay-out`: the CLI parses the destination with `Path()`,
  which drops the trailing slash.

Arguments after `--` go to the `modal` CLI unchanged, so `job.py::name` picks one entrypoint as it
would locally. The client prints the relay's job id on stderr; `--logs`, `--fetch` and `--cancel`
take it. For anything long, use both detach flags as above: the client's `--detach` returns the job
id at once, and Modal's `run --detach` keeps the app running after the CLI exits. A job's log and
`relay-out/` files live in the relay container; if the container restarts, both are gone. A detached Modal app keeps
running and keeps its logs on Modal (`modal app logs <app-id>` through the relay).

## Auth

The relay accepts only Modal tokens on its allowlist, because it runs code its caller sends and all
jobs run as one Unix user in one container: one caller's code could read another job's token. The
Worker refuses anyone else without waking the container. It stores hashes, never a token.

Each request carries the caller's Modal token, either as `x-modal-token-id` and
`x-modal-token-secret` (the headers Modal's API uses) or as
`Authorization: Bearer <token-id>:<token-secret>`. A 401 means no well-formed token (`ak-…`, `as-…`)
arrived. A 403 means the token is not on the allowlist, or, when the error names a `modal`
subcommand, that the relay does not run that subcommand. A job can be read or cancelled only with
the token id that started it.

The allowlist is the Worker secret `ALLOWED_TOKEN_SHA256`: SHA-256 digests, in hex, of
`<token-id>:<token-secret>`, separated by commas or spaces. If it is unset or holds no valid digest,
every caller is refused.

**After rotating the Modal token**, change it in two places: the network secret described below, and
the allowlist, where the new token gets 403 until its digest is added. The command below replaces the
whole list, and Cloudflare never shows a saved secret, so to keep other tokens you need their digests
too, joined with commas. In bash, from `worker/`, after `npm ci` and `npx wrangler login`:

```bash
read -rs T    # paste ak-...:as-... and press Enter; nothing is shown or kept in the shell history
printf %s "$T" | sha256sum | cut -d' ' -f1 | npx wrangler secret put ALLOWED_TOKEN_SHA256; unset T
```

Then `python3 scripts/modal_relay.py -- app list` in a CCotw session should list your Modal apps.

In a CCotw session the client sends no token and the proxy adds it. That takes a network secret
for `modal-relay.austegard.workers.dev`: either an `Authorization: Bearer ak-…:as-…` secret for
that host, or the host added to the environment's existing `api.modal.com` secret, which already
sends the two Modal headers. Outside CCotw, the client sends `MODAL_TOKEN_ID` and
`MODAL_TOKEN_SECRET` from the environment when they look like real tokens.

## Endpoints and limits

```
session ──HTTP/1.1──▶ Worker (worker/src/index.js) ──▶ Container (server/server.py) ──gRPC/h2──▶ api.modal.com
          rate limit 60/min per IP, token allowlist       modal CLI 1.7.0, one process per job
```

- `POST /jobs`: arguments in the `x-relay-args` header (a JSON array), the job directory as a
  tar.gz body (64 MB at most), and `x-relay-stream: 1` for NDJSON output: `{"job"}`, then
  `{"out", "next"}` as output arrives, `{"hb"}` after 15 s of silence, `{"exit"}` at the end.
  Without the stream header, the response is 202 with the job id.
- `GET /jobs/<id>?since=N`: the output from byte offset N, with the status, exit code and the
  offset to ask for next. Offsets fall on UTF-8 character boundaries. The client uses this to
  resume when a stream drops.
- `GET /jobs/<id>/artifact`: the job's `relay-out/` as a tar.gz; `GET /jobs/<id>` and the stream's exit
  event give its size as `artifact`, or `null` when the job wrote none.
- `POST /jobs/<id>/cancel`: SIGINT, which makes Modal stop the app cleanly, then SIGKILL after 20 s.

The CLI's first word must be one of `run`, `deploy`, `serve`, `app`, `volume`, `secret`, `dict`,
`queue`, `nfs`, `container`, `environment`, `function`, `image`, `billing`, `--version` or
`--help`. `token`, `setup`, `profile`
and `config` are refused because they write credentials to disk, and `shell` because it needs a
terminal. Each job runs with its own `HOME`, deleted when it ends, and gets the token only through
its environment. Finished jobs' logs are kept for 6 hours, and each job keeps the last 8 MB of output.

The container is one `standard-1` instance (0.5 vCPU, 4 GiB). It sleeps 15 minutes after the
last request unless a job is still running: the Worker asks the server before letting it stop.

## Deploy

From a CCotw session, where the image has to be built by hand. It needs Docker with BuildKit (for
`--secret`) and Node. `vN` is the image tag, for example `v3`; `CF_API_TOKEN` and `CF_ACCOUNT_ID` hold
a Cloudflare API token and account id; `--network host` lets the build reach the session's proxy.

```bash
cd server
docker build --network host --secret id=ca,src=/root/.ccr/ca-bundle.crt -t modal-relay:vN .
cd ../worker && npm ci
export CLOUDFLARE_API_TOKEN=$CF_API_TOKEN CLOUDFLARE_ACCOUNT_ID=$CF_ACCOUNT_ID
npx wrangler containers push modal-relay:vN
# wrangler.deploy.json (gitignored) is wrangler.jsonc with "image" set to
# registry.cloudflare.com/<account id>/modal-relay:vN and image_build_context removed
npx wrangler deploy -c wrangler.deploy.json
```

`wrangler.jsonc` points at `server/Dockerfile`, so outside CCotw `npx wrangler deploy` builds the
image itself. In CCotw, `pip` inside `docker build` meets the proxy's certificate, so the image is
built by hand with that certificate passed as a build secret, which leaves it out of the image. If
Docker Hub rate-limits the base image (it answered 429 once here), add
`--build-arg BASE=mirror.gcr.io/library/python:3.12-slim`.

## Logs and tests

The Worker logs one line per `/jobs` request (outcome, status, path, IP address), shown in the
Cloudflare dashboard under the Worker's Observability tab. Cloudflare's automatic per-request
logs are off: they record request headers, and `x-relay-args` can hold a secret passed to
`modal secret create`.

From `modal-relay/`, `python3 -m pytest server` tests the server and needs the `modal` CLI. In
`worker/`, `npm ci` and then `npm test` tests who the Worker lets in.

## Findings

- **The CCotw proxy does not support HTTP/2, so no gRPC client works from a session.** With the
  proxy's CA trusted, a TLS handshake to `api.modal.com` through the proxy negotiates no ALPN
  protocol, and the Modal client's calls end in `StreamTerminatedError('Connection lost')`. The same
  calls sent from curl as gRPC-Web or gRPC over HTTP/1.1 get envoy's
  `upstream connect error ... remote reset`. The Modal client also needs `modal[api-proxy-support]`
  to use a proxy at all. It reads its CAs from `certifi` and ignores `SSL_CERT_FILE`.
- **Cloudflare answers Python's default `User-Agent` with error 1010** on this `workers.dev` host.
  The client sends `modal-relay-client/1`.
- **A deploy does not cleanly switch the container a Durable Object is running.** Each rollout
  reported 100% of instances updated within seconds, yet requests kept reaching the previous image
  until the container had been idle for its 15-minute `sleepAfter`, and once a job running at the
  switch got SIGTERM. Deploy only when no job is running, and expect the old image for up to 15
  minutes after.
- Cost: the container bills only while awake, about $0.01 per 10 minutes at this size by Cloudflare's
  list rates (not measured), plus Workers requests. The Modal compute is billed by Modal to the token's workspace.
