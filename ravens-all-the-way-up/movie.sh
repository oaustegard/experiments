#!/bin/bash
# movie.sh ID opts-json first count total subs bitrate codec timeout_ms
{ sed 's/^export //' "$(dirname $0)/film.js"; cat <<'JS'
const { o } = ctx.inputs; const d = await ctx.gpu(); const errs = []; d.onuncapturederror = (e) => { if (errs.length < 5) errs.push(e.error.message.slice(0, 600)); };
const f = await createFilm(d, o.opt), T = o.opt.T || 25, chunks = []; let size = 0, encErr = null;
const cfg = { codec: o.codec, width: f.w, height: f.h, bitrate: o.bitrate, framerate: 30, latencyMode: "quality", hardwareAcceleration: "prefer-hardware", ...(o.codec.startsWith("avc") ? { avc: { format: "annexb" } } : { hevc: { format: "annexb" } }) };
const sup = await VideoEncoder.isConfigSupported(cfg); if (!sup.supported) throw new Error("codec unsupported " + o.codec);
const enc = new VideoEncoder({ output: (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); chunks.push(b); size += b.length; }, error: (e) => { encErr = e; } }); enc.configure(cfg);
const t0 = performance.now(), ms = [], peak = [0, 0, 0, 0];
for (let i = 0; i < o.count; i++) { const n = o.first + i, t = performance.now(); if (encErr) throw encErr;
  const a = await f.frame(3 * n / o.total, { subs: o.subs, dz: .5 * 3 / o.total }); ms.push(performance.now() - t);
  if (i % 5 === 0) { const c = await f.counts(); for (let l = 0; l < 4; l++) peak[l] = Math.max(peak[l], c[l]); }
  const v = new VideoFrame(a, { format: "RGBX", codedWidth: f.w, codedHeight: f.h, timestamp: Math.round(i * 1e6 / 30), duration: 33333 });
  enc.encode(v, { keyFrame: i % 60 === 0 }); v.close(); while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
  if (i % 10 === 0) ctx.progress((i + 1) / o.count, `raven film: frame ${n + 1} of ${o.total}`); }
await enc.flush(); enc.close(); const video = new Uint8Array(size); let p = 0; for (const c of chunks) { video.set(c, p); p += c.length; }
ms.sort((a, b) => a - b); return { video, frames: chunks.length, seconds: (performance.now() - t0) / 1000, msMedian: ms[ms.length >> 1], msMax: ms[ms.length - 1], peak, errs };
JS
} > $(dirname $0)/job-$1.js
D=$(cd $(dirname $0); pwd); python3 "${HUB:-$HOME/claude-workspace}/scripts/gpu_bridge.py" submit $D/job-$1.js --id $1 --note "raven zoom film" --input o=@"{\"opt\":$2,\"first\":$3,\"count\":$4,\"total\":$5,\"subs\":$6,\"bitrate\":$7,\"codec\":\"$8\"}" --timeout $9 --target Mac
