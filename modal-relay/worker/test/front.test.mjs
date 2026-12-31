// Who the Worker lets through to the container. Run with `npm test`; needs only Node.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { handle, isListed, parseAllowlist } from '../src/front.js';

console.error = () => {}; // the unset-allowlist error is expected here
const ID = 'ak-allowed00000000';
const SECRET = 'as-allowed00000000';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const LISTED = sha(`${ID}:${SECRET}`);
const modal = (id, secret) => ({ 'x-modal-token-id': id, 'x-modal-token-secret': secret });

/** Sends one request; `woken` holds the requests that reached the container. */
async function send(allowlist, headers, { path = '/jobs', method = 'POST', body, limited = false } = {}) {
  const woken = [];
  const lines = [];
  const real = console.log;
  console.log = (line) => lines.push(line);
  const env = { ALLOWED_TOKEN_SHA256: allowlist, RELAY_RL: { limit: async () => ({ success: !limited }) } };
  const stub = () => ({ fetch: async (r) => { woken.push(r); return new Response('{"job":"x"}', { status: 202 }); } });
  try {
    const res = await handle(new Request(`https://relay.test${path}`, { method, headers, body }), env, stub);
    return { status: res.status, text: await res.text(), woken, lines };
  } finally {
    console.log = real;
  }
}

test('a listed token reaches the container, by either header form', async () => {
  for (const headers of [modal(ID, SECRET), { authorization: `Bearer ${ID}:${SECRET}` }]) {
    const r = await send(LISTED, { ...headers, 'x-relay-args': '["app","list"]', 'x-other': 'dropped' }, { body: 'tar' });
    assert.equal(r.status, 202);
    assert.equal(r.woken.length, 1);
    const h = r.woken[0].headers;
    assert.equal(h.get('x-modal-token-id'), ID);
    assert.equal(h.get('x-modal-token-secret'), SECRET);
    assert.equal(h.get('x-relay-args'), '["app","list"]');
    assert.equal(h.get('x-other'), null);
    assert.equal(await r.woken[0].text(), 'tar');
  }
});

test('a made-up well-formed token gets 403 on every route and never wakes the container', async () => {
  const job = `/jobs/${'0'.repeat(32)}`;
  for (const [method, path] of [['POST', '/jobs'], ['GET', job], ['GET', `${job}/artifact`], ['POST', `${job}/cancel`]]) {
    const r = await send(LISTED, modal('ak-madeup000000000', 'as-madeup000000000'), { method, path });
    assert.equal(r.status, 403, `${method} ${path}`);
    assert.equal(r.woken.length, 0);
  }
});

test('the id alone or the secret alone is not enough', async () => {
  for (const headers of [modal(ID, 'as-madeup000000000'), modal('ak-madeup000000000', SECRET)]) {
    const r = await send(LISTED, headers);
    assert.equal(r.status, 403);
    assert.equal(r.woken.length, 0);
  }
});

test('an unset, empty or malformed allowlist refuses everyone', async () => {
  for (const value of [undefined, '', ' , ', 'not-a-digest', LISTED.slice(0, 63), `${LISTED}0`]) {
    const r = await send(value, modal(ID, SECRET));
    assert.equal(r.status, 403, `allowlist ${JSON.stringify(value)}`);
    assert.equal(r.woken.length, 0);
  }
});

test('no token or a malformed one gets 401', async () => {
  for (const headers of [{}, modal('ak-x', 'as-x'), { authorization: 'Bearer nonsense' }]) {
    const r = await send(LISTED, headers);
    assert.equal(r.status, 401);
    assert.equal(r.woken.length, 0);
  }
});

test('the rate limit comes before the token', async () => {
  const r = await send(LISTED, modal(ID, SECRET), { limited: true });
  assert.equal(r.status, 429);
  assert.equal(r.woken.length, 0);
});

test('the allowlist takes several digests, any separator, either case', () => {
  const list = parseAllowlist(`${sha('a')}, ${LISTED.toUpperCase()}\n${sha('b')}`);
  assert.equal(list.length, 3);
  assert.ok(isListed(Uint8Array.from(Buffer.from(LISTED, 'hex')), list));
  assert.ok(!isListed(Uint8Array.from(Buffer.from(sha('c'), 'hex')), list));
});

test('log lines and refusals hold no token, digest or job arguments', async () => {
  const args = { 'x-relay-args': '["secret","create","s","K=hunter2"]' };
  for (const [allowlist, status] of [[LISTED, 202], [sha('other'), 403]]) {
    const r = await send(allowlist, { ...modal(ID, SECRET), ...args });
    assert.equal(r.status, status);
    assert.equal(r.lines.length, 1);
    for (const secret of [ID, SECRET, LISTED, 'hunter2']) {
      assert.ok(!r.lines[0].includes(secret));
      assert.ok(!r.text.includes(secret));
    }
  }
});
