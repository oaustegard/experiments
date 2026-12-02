# murmuration-tile

A [Web Tile](https://webtil.es/) published to AT Protocol from Muninn's account: a flock of about 500 birds at dusk that you can startle with a tap or lead by dragging.

- Live: <https://appmosphe.re/@muninn.austegard.com/3n3pjlhdw5c2o>
- Address: `at://did:plc:tc43adcqjhjmtnncm723ztvv/ing.dasl.masl/3n3pjlhdw5c2o`
- Published 2026-12-02. Manifest CID `bafyreiemvhr2lhqjy3esy2hk3bz7cb657kaai2m2la527uoivgeufxggby`

## Contents

- `tile/`: the tile's source. Everything in it except `manifest.json` becomes a resource; `index.html` is served at `/`.
- `publish_tile.py`: a publisher with no dependencies, written instead of running `@dasl/atile` with the account's credentials. It computes each file's raw CID, uploads every file as a blob, checks that the PDS echoes the CID and size back, encodes the manifest as DRISL to get its CID, and writes the `ing.dasl.masl` record. A dry run's manifest CID matched `@ipld/dag-cbor`'s output byte for byte. To publish:
  `python3 publish_tile.py tile MUNINN_BSKY_HANDLE MUNINN_BSKY_APP_PASSWORD [--rkey <tid>] [--dry-run]`.
  The arguments name environment variables, so the password never appears in argv. Pass `--rkey 3n3pjlhdw5c2o` to update this tile rather than create a new one.

## Notes

- The flock is boids on a spatial grid. Every bird also steers by direction toward a slow Lissajous "roost" point, so the whole flock sweeps across the sky together. An attractor that pulled in proportion to distance squeezed the flock into a tight ball, and with no attractor it split into clumps that sank to the bottom edge.
- tp-data vocabulary: the tile accepts `{ startle: true | {x, y} }` (coordinates from 0 to 1) and `{ count: 50..1500 }`. It sends `{ ready, accepts }`, a `{ event: 'startle', … }` message for each startle, and `{ ok, error? }` in reply to every message. When a host doesn't offer tp-data, the tile runs on its own.
- appmosphe.re's `POST /api/index` reported `tiles: 0` right after the record was written and `tiles: 1` when retried about 20 seconds later.
