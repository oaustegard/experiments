// Front door for modal-relay: authenticates, rate-limits, and forwards /jobs* to one Cloudflare
// Container running ../server/server.py, which runs the Modal CLI with the caller's tokens.
//
// Auth is the caller's own Modal token, sent either as
//   x-modal-token-id + x-modal-token-secret   (the headers the Modal API itself uses), or
//   Authorization: Bearer <token-id>:<token-secret>
// The relay stores no Modal credential, so a caller can only spend Modal capacity they already
// own. A request without a well-formed token never wakes the container.
import { Container, getContainer } from '@cloudflare/containers';

export class Relay extends Container {
  defaultPort = 8080;
  sleepAfter = '15m';

  // The library stops the container when no request has been in flight for `sleepAfter`. A job
  // whose caller disconnected (or that was started without streaming) is not a request, so ask
  // the server before stopping.
  async onActivityExpired() {
    if (!this.ctx.container?.running) return;
    try {
      const r = await this.containerFetch(new Request('http://container/status'), this.defaultPort);
      const { running } = await r.json();
      if (running > 0) { this.renewActivityTimeout(); return; }
    } catch (e) {
      console.error('status check failed; stopping', String(e));
    }
    await this.stop();
  }
}

const ID = /^ak-[A-Za-z0-9_-]{8,64}$/;
const SECRET = /^as-[A-Za-z0-9_-]{8,64}$/;

const USAGE = `modal-relay: runs the Modal CLI for clients that cannot use gRPC over HTTP/2.

POST /jobs              x-relay-args: JSON array of modal CLI args, e.g. ["run","job.py"]
                        body: optional tar.gz of the working directory
                        x-relay-stream: 1 for NDJSON output, else 202 {"job"}
GET  /jobs/<id>?since=N output from byte N, status and exit code
GET  /jobs/<id>/artifact the files the job left in relay-out/, as a tar.gz
POST /jobs/<id>/cancel  SIGINT, then SIGKILL after 20 s
Auth: x-modal-token-id + x-modal-token-secret, or Authorization: Bearer <id>:<secret>.
Client: oaustegard/claude-workspace scripts/modal_relay.py
`;

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function credentials(headers) {
  let id = headers.get('x-modal-token-id') ?? '';
  let secret = headers.get('x-modal-token-secret') ?? '';
  const auth = headers.get('authorization') ?? '';
  if (!id && auth.toLowerCase().startsWith('bearer ')) {
    const [a, b] = auth.slice(7).trim().split(':');
    id = a ?? ''; secret = b ?? '';
  }
  return ID.test(id) && SECRET.test(secret) ? { id, secret } : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response(USAGE, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const jobs = url.pathname === '/jobs' || /^\/jobs\/[0-9a-f]{32}(\/cancel|\/artifact)?$/.test(url.pathname);
    if (!jobs) return json(404, { error: 'not found' });

    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const { success } = await env.RELAY_RL.limit({ key: ip });
    if (!success) return json(429, { error: 'rate limited' });

    const cred = credentials(request.headers);
    if (!cred) return json(401, { error: 'send a Modal token: x-modal-token-id/x-modal-token-secret or Authorization: Bearer <id>:<secret>' });

    // Only these headers reach the container: the normalized token, the job options, the body's.
    const headers = new Headers({ 'x-modal-token-id': cred.id, 'x-modal-token-secret': cred.secret });
    for (const h of ['x-relay-args', 'x-relay-stream', 'content-type', 'content-length']) {
      const v = request.headers.get(h);
      if (v !== null) headers.set(h, v);
    }
    const forwarded = new Request(`http://container${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: request.method === 'POST' ? request.body : undefined,
    });
    try {
      return await getContainer(env.RELAY).fetch(forwarded);
    } catch (e) {
      return json(502, { error: `container unavailable: ${String(e?.message ?? e)}` });
    }
  },
};
