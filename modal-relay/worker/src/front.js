// The Worker's request handling, kept apart from index.js so that `npm test` can run it in Node:
// index.js imports @cloudflare/containers, which only loads inside the Workers runtime.
//
// The relay runs code its caller sends, and every job shares one container and one uid, so a
// caller could read another job's Modal token from /proc. Only callers on the allowlist get in.
// ALLOWED_TOKEN_SHA256 is a Worker secret: hex SHA-256 digests of "<token-id>:<token-secret>",
// separated by commas or whitespace. With no valid digest in it, every caller is refused.

const ID = /^ak-[A-Za-z0-9_-]{8,64}$/;
const SECRET = /^as-[A-Za-z0-9_-]{8,64}$/;

const USAGE = `modal-relay: runs the Modal CLI for clients that cannot use gRPC over HTTP/2.
Private: it accepts only the Modal tokens on its allowlist.

POST /jobs              x-relay-args: JSON array of modal CLI args, e.g. ["run","job.py"]
                        body: optional tar.gz of the working directory
                        x-relay-stream: 1 for NDJSON output, else 202 {"job"}
GET  /jobs/<id>?since=N output from byte N, status and exit code
GET  /jobs/<id>/artifact the files the job left in relay-out/, as a tar.gz
POST /jobs/<id>/cancel  SIGINT, then SIGKILL after 20 s
Auth: x-modal-token-id + x-modal-token-secret, or Authorization: Bearer <id>:<secret>.
401: no well-formed token arrived. 403: the token is not on the allowlist.
Client: oaustegard/claude-workspace scripts/modal_relay.py
`;

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function credentials(headers) {
  let id = headers.get('x-modal-token-id') ?? '';
  let secret = headers.get('x-modal-token-secret') ?? '';
  const auth = headers.get('authorization') ?? '';
  if (!id && auth.toLowerCase().startsWith('bearer ')) {
    const [a, b] = auth.slice(7).trim().split(':');
    id = a ?? ''; secret = b ?? '';
  }
  return ID.test(id) && SECRET.test(secret) ? { id, secret } : null;
}

export async function digest(cred) {
  const data = new TextEncoder().encode(`${cred.id}:${cred.secret}`);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

/** The allowlist as 32-byte digests; entries that are not 64 hex digits are dropped. */
export function parseAllowlist(value) {
  return String(value ?? '').split(/[\s,]+/).filter((h) => /^[0-9a-f]{64}$/i.test(h))
    .map((h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)));
}

/** Compares every byte of every entry, so the time taken does not depend on what matched. */
export function isListed(actual, list) {
  let found = 0;
  for (const entry of list) {
    let diff = 0;
    for (let i = 0; i < 32; i++) diff |= entry[i] ^ actual[i];
    found |= Number(diff === 0);
  }
  return found === 1;
}

/** `getStub` returns the container; it is called only once the caller has been accepted. */
export async function handle(request, env, getStub) {
  const url = new URL(request.url);
  if (url.pathname === '/' && request.method === 'GET') {
    return new Response(USAGE, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  const jobs = url.pathname === '/jobs' || /^\/jobs\/[0-9a-f]{32}(\/cancel|\/artifact)?$/.test(url.pathname);
  if (!jobs) return json(404, { error: 'not found' });

  // Invocation logs are off (wrangler.jsonc), so this line is the request log. It never
  // includes headers: they hold the token, and x-relay-args can hold `modal secret` values.
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const log = (outcome, status) =>
    console.log(JSON.stringify({ outcome, status, method: request.method, path: url.pathname, ip }));

  const { success } = await env.RELAY_RL.limit({ key: ip });
  if (!success) { log('rate-limited', 429); return json(429, { error: 'rate limited' }); }

  const cred = credentials(request.headers);
  if (!cred) {
    log('refused: no well-formed token', 401);
    return json(401, { error: 'send a Modal token: x-modal-token-id/x-modal-token-secret or Authorization: Bearer <id>:<secret>' });
  }
  const list = parseAllowlist(env.ALLOWED_TOKEN_SHA256);
  if (list.length === 0) console.error('ALLOWED_TOKEN_SHA256 is unset or holds no digest; refusing everyone');
  if (!isListed(await digest(cred), list)) {
    log('refused: token not on the allowlist', 403);
    return json(403, { error: 'this Modal token is not on the relay\'s allowlist' });
  }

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
    duplex: 'half', // Node needs it for a streamed body; Workers ignores it
  });
  try {
    const response = await getStub().fetch(forwarded);
    log('forwarded', response.status);
    return response;
  } catch (e) {
    log('container unavailable', 502);
    return json(502, { error: `container unavailable: ${String(e?.message ?? e)}` });
  }
}
