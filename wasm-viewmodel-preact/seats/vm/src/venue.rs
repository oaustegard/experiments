//! The arena and its ledger. The geometry is code (the same deterministic generator runs in the page and in the
//! server worker, so no seat position ever crosses the wire); the ledger is data (who holds or owns each seat, at
//! which version). Seats are stored as parallel arrays so the page can read them in place from WASM memory.

pub const FREE: u8 = 0;
pub const HELD: u8 = 1;
pub const SOLD: u8 = 2;

pub const AISLE: u8 = 1;
pub const ACCESS: u8 = 2;

pub const TIER_NAMES: [&str; 5] = ["Floor", "Lower 100s", "Club 200s", "Upper 300s", "Value 300s"];
pub const RING_NAMES: [&str; 4] = ["Floor", "Lower", "Club", "Upper"];
/// The stage rectangle, world units: x0, y0, x1, y1. North is negative y.
pub const STAGE: [f32; 4] = [-34.0, -72.0, 34.0, -54.0];

/// Ellipse flattening of the bowl (y radius over x radius) and the radial row pitch.
const E: f32 = 0.84;
const RP: f32 = 1.2;
/// Seats are 1.0 apart along a row; this much space is left on each side of a section for its aisle.
const AISLE_W: f32 = 1.1;

struct Ring {
    ring: u8,
    rho: f32,
    rows: u32,
    sections: u32,
    gap: f32,
}

const RINGS: [Ring; 3] = [
    Ring { ring: 1, rho: 92.0, rows: 23, sections: 20, gap: 0.50 },
    Ring { ring: 2, rho: 124.0, rows: 27, sections: 28, gap: 0.36 },
    Ring { ring: 3, rho: 163.0, rows: 29, sections: 34, gap: 0.27 },
];

#[derive(Clone, Debug)]
pub struct Section {
    pub label: String,
    pub short: String,
    pub ring: u8,
    pub cx: f32,
    pub cy: f32,
    /// Range of row indices in `Venue::rows`.
    pub rows: (u32, u32),
}

#[derive(Default, Clone)]
pub struct Venue {
    pub n: usize,
    // geometry, never changes
    pub x: Vec<f32>,
    pub y: Vec<f32>,
    pub sec: Vec<u8>,
    pub row: Vec<u8>,
    pub num: Vec<u8>,
    pub price: Vec<u16>,
    pub tier: Vec<u8>,
    pub flags: Vec<u8>,
    pub row_of: Vec<u32>,
    /// Seat index range [start, end) of each row; seats of a row are contiguous and ordered by number.
    pub rows: Vec<(u32, u32)>,
    pub secs: Vec<Section>,
    pub bounds: [f32; 4],
    // ledger
    pub status: Vec<u8>,
    pub who: Vec<u32>,
    pub ver: Vec<u32>,
    pub counts: [u32; 3],
    held_n: Vec<u8>,
    sold_n: Vec<u8>,
    /// Seats changed since the last drain (the server turns these into deltas).
    pub dirty: Vec<u32>,
    grid: Vec<u32>,
    grid_start: Vec<u32>,
    grid_w: usize,
    grid_h: usize,
}

const CELL: f32 = 3.0;

impl Venue {
    /// The arena: about 60,000 seats.
    pub fn arena() -> Venue {
        let mut v = Venue::default();
        v.floor();
        for r in RINGS.iter() {
            v.ring(r);
        }
        v.finish();
        v
    }

    /// A small venue for tests: each entry is (tier, flags per seat) for one row, rows in one section.
    pub fn from_rows(rows: &[(u8, &[u8])]) -> Venue {
        let mut v = Venue::default();
        v.secs.push(Section { label: "T1".into(), short: "T1".into(), ring: 1, cx: 0.0, cy: 0.0, rows: (0, rows.len() as u32) });
        for (j, (tier, flags)) in rows.iter().enumerate() {
            let start = v.n as u32;
            for (k, f) in flags.iter().enumerate() {
                v.push_seat(k as f32, j as f32, 0, j as u8, k as u8 + 1, 100, *tier, *f);
            }
            v.rows.push((start, v.n as u32));
        }
        v.finish();
        v
    }

    #[allow(clippy::too_many_arguments)]
    fn push_seat(&mut self, x: f32, y: f32, sec: u8, row: u8, num: u8, price: u16, tier: u8, flags: u8) {
        let ri = self.rows.len() as u32;
        self.x.push(x);
        self.y.push(y);
        self.sec.push(sec);
        self.row.push(row);
        self.num.push(num);
        self.price.push(price);
        self.tier.push(tier);
        self.flags.push(flags);
        self.row_of.push(ri);
        self.n += 1;
    }

    fn floor(&mut self) {
        // Three columns by two depth blocks, in front of the stage.
        let cols: [(f32, u32); 3] = [(-64.0, 43), (-17.0, 34), (21.0, 43)];
        let blocks: [(f32, u32); 2] = [(-48.0, 26), (-48.0 + 26.0 * 1.15 + 4.0, 46)];
        let mut global = 0u32;
        for (b, &(y0, nrows)) in blocks.iter().enumerate() {
            let sec_first = self.secs.len();
            for (c, _) in cols.iter().enumerate() {
                let letter = (b * 3 + c) as u8;
                let name = (b'A' + letter) as char;
                self.secs.push(Section {
                    label: format!("Floor {name}"),
                    short: name.to_string(),
                    ring: 0,
                    cx: 0.0,
                    cy: 0.0,
                    rows: (0, 0),
                });
            }
            // rows are emitted section by section so each section's rows are contiguous
            for (c, &(x0, m)) in cols.iter().enumerate() {
                let si = sec_first + c;
                let r0 = self.rows.len() as u32;
                let (mut sx, mut sy, mut cnt) = (0.0f32, 0.0f32, 0u32);
                for j in 0..nrows {
                    let y = y0 + j as f32 * 1.15;
                    let price = (295.0 - 1.1 * (global + j) as f32).round() as u16;
                    let start = self.n as u32;
                    for k in 0..m {
                        let mut flags = 0;
                        if k == 0 || k == m - 1 {
                            flags |= AISLE;
                        }
                        if b == 1 && j == nrows - 1 && c != 1 && (k < 2 || k >= m - 2) {
                            flags |= ACCESS;
                        }
                        let x = x0 + k as f32 + 0.5;
                        self.push_seat(x, y, si as u8, j as u8, k as u8 + 1, price, 0, flags);
                        sx += x;
                        sy += y;
                        cnt += 1;
                    }
                    self.rows.push((start, self.n as u32));
                }
                let s = &mut self.secs[si];
                s.rows = (r0, self.rows.len() as u32);
                s.cx = sx / cnt as f32;
                s.cy = sy / cnt as f32;
            }
            global += nrows;
        }
    }

    fn ring(&mut self, r: &Ring) {
        let span = 2.0 * std::f32::consts::PI - 2.0 * r.gap;
        let w = span / r.sections as f32;
        for s in 0..r.sections {
            let pa = r.gap + s as f32 * w;
            let pb = pa + w;
            let pm = (pa + pb) / 2.0;
            let sf = (pm.cos().powi(2) + E * E * pm.sin().powi(2)).sqrt();
            let si = self.secs.len();
            let label = format!("{}", r.ring as u32 * 100 + s + 1);
            self.secs.push(Section { label: label.clone(), short: label, ring: r.ring, cx: 0.0, cy: 0.0, rows: (0, 0) });
            let r0 = self.rows.len() as u32;
            let (mut sx, mut sy, mut cnt) = (0.0f32, 0.0f32, 0u32);
            for j in 0..r.rows {
                let rho = r.rho + j as f32 * RP;
                let mg = AISLE_W / (rho * sf);
                let m = (((pb - pa) - 2.0 * mg) * rho * sf).floor().max(1.0) as u32;
                let step = ((pb - pa) - 2.0 * mg) / m as f32;
                let (price, tier) = match r.ring {
                    1 => (199.0 - 2.5 * j as f32, 1u8),
                    2 => (139.0 - 1.6 * j as f32, 2),
                    _ if j < 14 => (94.0 - 1.5 * j as f32, 3),
                    _ => (69.0 - 1.4 * (j - 14) as f32, 4),
                };
                let start = self.n as u32;
                for k in 0..m {
                    let phi = pa + mg + (k as f32 + 0.5) * step;
                    let (x, y) = (rho * phi.sin(), -E * rho * phi.cos());
                    let mut flags = 0;
                    if k == 0 || k == m - 1 {
                        flags |= AISLE;
                    }
                    if j == r.rows - 1 && s % 2 == 0 && (k < 2 || k >= m - 2) {
                        flags |= ACCESS;
                    }
                    self.push_seat(x, y, si as u8, j as u8, k as u8 + 1, price.round() as u16, tier, flags);
                    sx += x;
                    sy += y;
                    cnt += 1;
                }
                self.rows.push((start, self.n as u32));
            }
            let sec = &mut self.secs[si];
            sec.rows = (r0, self.rows.len() as u32);
            sec.cx = sx / cnt as f32;
            sec.cy = sy / cnt as f32;
        }
    }

    fn finish(&mut self) {
        let n = self.n;
        self.status = vec![FREE; n];
        self.who = vec![0; n];
        self.ver = vec![0; n];
        self.counts = [n as u32, 0, 0];
        let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
        for i in 0..n {
            x0 = x0.min(self.x[i]);
            x1 = x1.max(self.x[i]);
            y0 = y0.min(self.y[i]);
            y1 = y1.max(self.y[i]);
        }
        y0 = y0.min(STAGE[1] - 8.0);
        self.bounds = [x0, y0, x1, y1];
        // pick grid
        self.grid_w = ((x1 - x0) / CELL).ceil() as usize + 1;
        self.grid_h = ((y1 - y0) / CELL).ceil() as usize + 1;
        let cells = self.grid_w * self.grid_h;
        let mut cnt = vec![0u32; cells + 1];
        let cell_of = |v: &Venue, i: usize| (((v.y[i] - y0) / CELL) as usize) * v.grid_w + ((v.x[i] - x0) / CELL) as usize;
        for i in 0..n {
            cnt[cell_of(self, i) + 1] += 1;
        }
        for c in 0..cells {
            cnt[c + 1] += cnt[c];
        }
        let mut fill = cnt.clone();
        let mut items = vec![0u32; n];
        for i in 0..n {
            let c = cell_of(self, i);
            items[fill[c] as usize] = i as u32;
            fill[c] += 1;
        }
        self.grid = items;
        self.grid_start = cnt;
    }

    /// Nearest seat to a world point within `r`, or None.
    pub fn pick(&self, px: f32, py: f32, r: f32) -> Option<u32> {
        let [x0, y0, ..] = self.bounds;
        let cx0 = (((px - r - x0) / CELL).floor().max(0.0)) as usize;
        let cy0 = (((py - r - y0) / CELL).floor().max(0.0)) as usize;
        let cx1 = (((px + r - x0) / CELL).floor().max(0.0) as usize).min(self.grid_w - 1);
        let cy1 = (((py + r - y0) / CELL).floor().max(0.0) as usize).min(self.grid_h - 1);
        let mut best = (r * r, u32::MAX);
        for cy in cy0..=cy1 {
            for cx in cx0..=cx1 {
                let c = cy * self.grid_w + cx;
                for k in self.grid_start[c]..self.grid_start[c + 1] {
                    let i = self.grid[k as usize];
                    let (dx, dy) = (self.x[i as usize] - px, self.y[i as usize] - py);
                    let d = dx * dx + dy * dy;
                    if d < best.0 {
                        best = (d, i);
                    }
                }
            }
        }
        if best.1 == u32::MAX { None } else { Some(best.1) }
    }

    // ---------------------------------------------------------------- labels

    pub fn row_label(&self, i: usize) -> String {
        let j = self.row[i] as u32;
        if self.secs[self.sec[i] as usize].ring == 0 {
            // floor rows count from the stage across both blocks
            let in_back = self.sec[i] >= 3;
            return format!("{}", j + 1 + if in_back { 26 } else { 0 });
        }
        if j < 26 {
            ((b'A' + j as u8) as char).to_string()
        } else {
            format!("{}{}", (b'A' + (j / 26 - 1) as u8) as char, (b'A' + (j % 26) as u8) as char)
        }
    }

    pub fn label(&self, i: usize) -> String {
        let s = &self.secs[self.sec[i] as usize];
        format!("{} · Row {} · Seat {}", if s.ring == 0 { s.label.clone() } else { format!("Sec {}", s.label) }, self.row_label(i), self.num[i])
    }

    pub fn row_span(&self, i: usize) -> (usize, usize) {
        let (a, e) = self.rows[self.row_of[i] as usize];
        (a as usize, e as usize)
    }

    // ---------------------------------------------------------------- ledger

    /// Seats a buyer holds or owns.
    pub fn owned(&self, who: u32) -> u8 {
        let w = who as usize;
        self.held_n.get(w).copied().unwrap_or(0) + self.sold_n.get(w).copied().unwrap_or(0)
    }

    fn bump_count(&mut self, st: u8, who: u32, up: bool) {
        let c = &mut self.counts[st as usize];
        if up {
            *c += 1;
        } else {
            *c -= 1;
        }
        if st == FREE {
            return;
        }
        let w = who as usize;
        let v = if st == HELD { &mut self.held_n } else { &mut self.sold_n };
        if v.len() <= w {
            v.resize(w + 1, 0);
        }
        if up {
            v[w] = v[w].saturating_add(1);
        } else {
            v[w] = v[w].saturating_sub(1);
        }
    }

    /// Writes one seat's ledger entry. Returns whether anything changed.
    pub fn set(&mut self, i: usize, st: u8, who: u32, ver: u32) -> bool {
        let (os, ow) = (self.status[i], self.who[i]);
        self.ver[i] = ver;
        if os == st && (st == FREE || ow == who) {
            return false;
        }
        self.bump_count(os, ow, false);
        self.status[i] = st;
        self.who[i] = if st == FREE { 0 } else { who };
        self.bump_count(st, self.who[i], true);
        true
    }

    /// The server's write: a new version, and the seat is queued for the next delta.
    pub fn bump(&mut self, i: usize, st: u8, who: u32) {
        let ver = self.ver[i] + 1;
        self.set(i, st, who, ver);
        self.dirty.push(i as u32);
    }

    pub fn clear_ledger(&mut self) {
        let n = self.n;
        self.status = vec![FREE; n];
        self.who = vec![0; n];
        self.ver = vec![0; n];
        self.counts = [n as u32, 0, 0];
        self.held_n.clear();
        self.sold_n.clear();
        self.dirty.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_arena_has_about_sixty_thousand_seats() {
        let v = Venue::arena();
        assert!((57_000..=63_000).contains(&v.n), "{} seats", v.n);
        assert_eq!(v.x.len(), v.n);
        assert_eq!(v.rows.last().unwrap().1 as usize, v.n);
        // tiers, flags and numbering are coherent
        assert!(v.tier.iter().all(|&t| (t as usize) < TIER_NAMES.len()));
        assert!(v.flags.iter().any(|f| f & ACCESS != 0));
        for (a, e) in v.rows.iter().take(500) {
            assert_eq!(v.flags[*a as usize] & AISLE, AISLE);
            assert_eq!(v.flags[*e as usize - 1] & AISLE, AISLE);
            assert_eq!(v.num[*a as usize], 1);
        }
        // sections are contiguous seat ranges
        for s in &v.secs {
            assert!(s.rows.1 > s.rows.0, "{} has no rows", s.label);
        }
    }

    #[test]
    fn pick_finds_the_nearest_seat() {
        let v = Venue::arena();
        for i in (0..v.n).step_by(997) {
            assert_eq!(v.pick(v.x[i] + 0.01, v.y[i], 2.0), Some(i as u32));
        }
        assert_eq!(v.pick(500.0, 500.0, 5.0), None);
    }

    #[test]
    fn counts_follow_the_ledger() {
        let mut v = Venue::from_rows(&[(1, &[0, 0, 0, 0])]);
        v.bump(1, HELD, 7);
        v.bump(2, SOLD, 7);
        assert_eq!(v.counts, [2, 1, 1]);
        assert_eq!(v.owned(7), 2);
        v.bump(1, FREE, 0);
        assert_eq!(v.owned(7), 1);
        assert_eq!(v.counts, [3, 0, 1]);
    }
}
