// Pack loader: manifest.json + shards (DESIGN 4.1). Each shard is streamed with fetch -> writeBuffer into one GPU
// buffer; tensors are { src, offset, bytes, dtype, shape } windows into a shard (offsets are multiples of 4).
// Binding a tensor: { buffer, offset, size } (storage-binding offsets must also meet minStorageBufferOffsetAlignment).
const CHUNK = 4 * 1024 * 1024, DRAIN = 32 * 1024 * 1024;

async function sha256hex(u8) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", u8));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadManifest(url) {
  const m = await (await fetch(url)).json();
  if (m.format !== "ilogs-web-pack-1") throw new Error(`pack: unknown format ${m.format}`);
  return m;
}

// opts: { files: only these shard files, verify: check sha256 (needs crypto.subtle, buffers each shard in memory), onProgress }
export async function loadPack(url, device, { files, verify = false, onProgress } = {}) {
  const manifest = await loadManifest(url);
  const base = new URL(".", new URL(url, location.href)).href;
  const shards = {}; let sinceDrain = 0;
  for (const s of manifest.shards) {
    if (files && !files.includes(s.file)) continue;
    if (s.bytes % 4) throw new Error(`pack: shard ${s.file} is ${s.bytes} bytes, not a multiple of 4`);
    const resp = await fetch(base + s.file);
    if (!resp.ok) throw new Error(`pack: ${s.file}: HTTP ${resp.status}`);
    const buffer = device.createBuffer({ size: s.bytes, label: s.file,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const whole = verify ? new Uint8Array(s.bytes) : null;
    let at = 0, carry = new Uint8Array(0);
    const reader = resp.body.getReader();
    const push = (chunk) => {  // writeBuffer wants 4-byte multiples: carry the tail into the next chunk
      let all = chunk;
      if (carry.length) { all = new Uint8Array(carry.length + chunk.length); all.set(carry, 0); all.set(chunk, carry.length); }
      const n = all.length & ~3;
      if (n) { device.queue.writeBuffer(buffer, at, all.subarray(0, n)); if (whole) whole.set(all.subarray(0, n), at); at += n; sinceDrain += n; }
      carry = all.slice(n);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      push(value);
      if (sinceDrain >= DRAIN) { await device.queue.onSubmittedWorkDone(); sinceDrain = 0; }
      onProgress?.(s.file, at, s.bytes);
    }
    if (carry.length) throw new Error(`pack: ${s.file} ends on a partial word`);
    if (at !== s.bytes) throw new Error(`pack: ${s.file} is ${at} bytes, manifest says ${s.bytes}`);
    if (verify) {
      const got = await sha256hex(whole);
      if (got !== s.sha256) throw new Error(`pack: ${s.file} sha256 ${got} != manifest ${s.sha256}`);
    }
    shards[s.file] = buffer;
  }
  await device.queue.onSubmittedWorkDone();
  // Look a tensor up by name: { buffer, offset, size, dtype, shape }
  const tensor = (name) => {
    const t = manifest.tensors[name];
    if (!t) throw new Error(`pack: no tensor ${name}`);
    const buffer = shards[t.src];
    if (!buffer) throw new Error(`pack: tensor ${name} lives in ${t.src}, which was not loaded`);
    if (t.offset % 4 || t.bytes % 4) throw new Error(`pack: tensor ${name} is not word aligned`);
    return { buffer, offset: t.offset, size: t.bytes, dtype: t.dtype, shape: t.shape };
  };
  return { manifest, shards, tensor, destroy: () => Object.values(shards).forEach((b) => b.destroy()) };
}
