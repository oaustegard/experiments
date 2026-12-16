// Speculative draft proposer. Not part of the archive format: the decoded bytes never depend on it.
// N-gram lookup over the token history, newest insertion wins, longest order first. One open-addressing hash
// table (4 Int32 per slot: hash, second hash, continuation index, order) shared by all orders. No token compare:
// a false match needs a 64-bit collision, and a wrong draft is only a rejected draft.
// Orders are a ladder (1,2,4,8,16,32, capped at maxOrder) rather than every order 32..1: inserting
// all 32 orders per token costs ~4 us and 32 table entries per token; the ladder costs a third of that.
// Integer hashing only (Math.imul, >>> 0).

const MUL = 0x9e3779b1 | 0;

export function orderLadder(maxOrder) {
  const out = [];
  for (const k of [1, 2, 4, 8, 16, 32, 64]) if (k <= maxOrder) out.push(k);
  if (out[out.length - 1] !== maxOrder && maxOrder >= 1) out.push(maxOrder);
  return out;
}

export class Drafter {
  constructor({ maxOrder = 32, D = 3 } = {}) {
    if (!(maxOrder >= 1 && maxOrder <= 255)) throw new RangeError("maxOrder must be 1..255");
    this.maxOrder = maxOrder;
    this.D = D;
    this.orders = orderLadder(maxOrder);
    this._isOrder = new Uint8Array(maxOrder + 1);
    for (const k of this.orders) this._isOrder[k] = 1;
    this._hs = new Int32Array(maxOrder + 1);
    this._cs = new Int32Array(maxOrder + 1);
    this.reset();
  }

  reset() {
    this.hist = new Int32Array(1024);
    this.len = 0;
    this._alloc(1 << 12);
  }

  _alloc(cap) {
    this.cap = cap;
    this.mask = cap - 1;
    this.tab = new Int32Array(cap * 4);
    this.count = 0;
  }

  _grow() {
    const old = this.tab, cap = this.cap;
    this._alloc(cap * 2);
    for (let i = 0; i < cap; i++) {
      if (old[i * 4 + 2] !== 0) this._put(old[i * 4], old[i * 4 + 1], old[i * 4 + 3], old[i * 4 + 2]);
    }
  }

  // Insert, or overwrite the older entry of the same context (newest wins). pos = continuation index (>= 1).
  _put(h, c, k, pos) {
    const tab = this.tab, mask = this.mask;
    let s = (h >>> 0) & mask;
    for (;;) {
      const b = s << 2, p = tab[b + 2];
      if (p === 0) {
        tab[b] = h; tab[b + 1] = c; tab[b + 2] = pos; tab[b + 3] = k; this.count++;
        return;
      }
      if (tab[b] === h && tab[b + 1] === c && tab[b + 3] === k) { tab[b + 2] = pos; return; }
      s = (s + 1) & mask;
    }
  }

  push(tokens) {
    if (tokens.length !== undefined) {
      for (let i = 0; i < tokens.length; i++) this._push1(tokens[i] | 0);
    } else {
      for (const t of tokens) this._push1(t | 0);
    }
  }

  _push1(tok) {
    if (this.len === this.hist.length) {
      const n = new Int32Array(this.len * 2);
      n.set(this.hist);
      this.hist = n;
    }
    const hist = this.hist, isOrder = this._isOrder;
    const t = this.len; // index of the new token; contexts ending at t continue with it
    hist[t] = tok;
    this.len = t + 1;
    const top = t < this.maxOrder ? t : this.maxOrder;
    if (this.count * 2 + this.orders.length * 2 > this.cap) this._grow();
    let h = 0x811c9dc5 | 0, c = 0x1b873593 | 0;
    for (let k = 1; k <= top; k++) {
      const v = hist[t - k];
      h = Math.imul(h ^ v, MUL);
      h ^= h >>> 15;
      c = Math.imul(c + v + k, 0x85ebca6b);
      c ^= c >>> 13;
      if (isOrder[k] === 1) this._put(Math.imul(h ^ k, 0x27d4eb2f) | 0, c, k, t);
    }
  }

  propose(D = this.D) {
    const { hist, len, tab, mask } = this;
    const top = len < this.maxOrder ? len : this.maxOrder;
    const hs = this._hs, cs = this._cs, isOrder = this._isOrder;
    let h = 0x811c9dc5 | 0, c = 0x1b873593 | 0;
    for (let k = 1; k <= top; k++) {
      const v = hist[len - k];
      h = Math.imul(h ^ v, MUL);
      h ^= h >>> 15;
      c = Math.imul(c + v + k, 0x85ebca6b);
      c ^= c >>> 13;
      hs[k] = Math.imul(h ^ k, 0x27d4eb2f) | 0;
      cs[k] = c;
    }
    for (let k = top; k >= 1; k--) {
      if (isOrder[k] !== 1) continue;
      const hk = hs[k], ck = cs[k];
      let s = (hk >>> 0) & mask;
      for (;;) {
        const b = s << 2, p = tab[b + 2];
        if (p === 0) break;
        if (tab[b] === hk && tab[b + 1] === ck && tab[b + 3] === k) {
          const end = p + D < len ? p + D : len;
          return hist.slice(p, end);
        }
        s = (s + 1) & mask;
      }
    }
    return new Int32Array(0);
  }
}
