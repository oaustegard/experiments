"""Publish a Web Tile directory to an AT Protocol PDS as an ing.dasl.masl record.

Dependency-free: computes raw CIDs and the DRISL (deterministic dag-cbor) CID of
the manifest itself. Credentials come from env var names given on the command
line, never argv values. Usage:
  publish_tile.py DIR HANDLE_VAR PASSWORD_VAR [--rkey RKEY] [--dry-run]
"""
import base64, hashlib, json, mimetypes, os, sys, time, random, urllib.request, urllib.error
from pathlib import Path

def b32(b): return 'b' + base64.b32encode(b).decode().lower().rstrip('=')
def cid_bytes(codec, data): return bytes([0x01, codec, 0x12, 0x20]) + hashlib.sha256(data).digest()
RAW, DCBOR = 0x55, 0x71

class CID:
    def __init__(self, s):
        assert s.startswith('b'); pad = '=' * (-len(s[1:]) % 8)
        self.b = base64.b32decode(s[1:].upper() + pad); self.s = s

def head(major, n):
    if n < 24: return bytes([major << 5 | n])
    for ai, size in ((24, 1), (25, 2), (26, 4), (27, 8)):
        if n < 1 << (8 * size): return bytes([major << 5 | ai]) + n.to_bytes(size, 'big')
def enc(v):
    if v is None: return b'\xf6'
    if v is True: return b'\xf5'
    if v is False: return b'\xf4'
    if isinstance(v, int): return head(0, v) if v >= 0 else head(1, -1 - v)
    if isinstance(v, str): e = v.encode(); return head(3, len(e)) + e
    if isinstance(v, bytes): return head(2, len(v)) + v
    if isinstance(v, CID): return b'\xd8\x2a' + head(2, len(v.b) + 1) + b'\x00' + v.b
    if isinstance(v, list): return head(4, len(v)) + b''.join(map(enc, v))
    if isinstance(v, dict):
        if set(v) == {'$link'}: return enc(CID(v['$link']))
        ks = sorted(v, key=lambda k: (len(k.encode()), k.encode()))
        return head(5, len(ks)) + b''.join(enc(k) + enc(v[k]) for k in ks)
    raise TypeError(type(v))

TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
         '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'}

def xrpc(pds, method, token=None, body=None, ctype='application/json', get=False):
    req = urllib.request.Request(f'{pds}/xrpc/{method}', data=None if get else body,
                                 method='GET' if get else 'POST')
    if not get: req.add_header('Content-Type', ctype)
    if token: req.add_header('Authorization', f'Bearer {token}')
    try:
        with urllib.request.urlopen(req) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} failed: {e.code} {e.read()[:500]!r}')

def tid():
    us = int(time.time() * 1e6); n = (us << 10) | random.getrandbits(10)
    alpha = '234567abcdefghijklmnopqrstuvwxyz'
    return ''.join(alpha[(n >> (5 * i)) & 31] for i in reversed(range(13)))

def main():
    a = sys.argv[1:]; d = Path(a[0]); handle = os.environ[a[1]]; pw = os.environ[a[2]]
    rkey = a[a.index('--rkey') + 1] if '--rkey' in a else tid(); dry = '--dry-run' in a
    manifest = json.loads((d / 'manifest.json').read_text())
    files = sorted(p for p in d.rglob('*') if p.is_file() and p.name != 'manifest.json')
    if not dry:
        did = xrpc('https://bsky.social', f'com.atproto.identity.resolveHandle?handle={handle}', get=True)['did']
        doc = json.load(urllib.request.urlopen(f'https://plc.directory/{did}'))
        pds = next(s['serviceEndpoint'] for s in doc['service'] if s['id'] == '#atproto_pds')
        tok = xrpc(pds, 'com.atproto.server.createSession',
                   body=json.dumps({'identifier': handle, 'password': pw}).encode())['accessJwt']
    res = dict(manifest.get('resources', {}))
    for p in files:
        data = p.read_bytes(); path = '/' if p.name == 'index.html' and p.parent == d else '/' + p.relative_to(d).as_posix()
        cid = b32(cid_bytes(RAW, data))
        if dry: ref = {'$type': 'blob', 'ref': {'$link': cid}, 'mimeType': 'application/octet-stream', 'size': len(data)}
        else:
            ref = xrpc(pds, 'com.atproto.repo.uploadBlob', tok, data, 'application/octet-stream')['blob']
            assert ref['ref']['$link'] == cid and ref['size'] == len(data), (path, ref, cid)
        entry = dict(res.get(path, {})); entry['src'] = ref
        entry.setdefault('content-type', TYPES.get(p.suffix) or mimetypes.guess_type(p.name)[0] or 'application/octet-stream')
        res[path] = entry; print(f'  {path:14} {len(data):7}  {cid}')
    for k in ('icons', 'screenshots'):
        for i in manifest.get(k, []): assert i['src'] in res, f'{k} {i["src"]} not in resources'
    manifest['resources'] = res
    mcid = b32(cid_bytes(DCBOR, enc(manifest)))
    record = {'$type': 'ing.dasl.masl', 'cid': mcid, 'tile': manifest,
              'createdAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime())}
    print('manifest cid', mcid)
    if dry: print(json.dumps(record, indent=1)); return
    out = xrpc(pds, 'com.atproto.repo.putRecord', tok, json.dumps(
        {'repo': did, 'collection': 'ing.dasl.masl', 'rkey': rkey, 'record': record}).encode())
    print('uri', out['uri']); print('did', did)

main()
