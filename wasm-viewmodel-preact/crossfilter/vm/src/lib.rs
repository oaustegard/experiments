//! A crossfilter ViewModel in Rust, compiled once to WebAssembly and run twice: as the browser's ViewModel on the
//! main thread, and as a stand-in server in a Web Worker that sends the book and then a feed of other users' edits.
//!
//! Crossfilter means each chart counts the rows that pass every filter except its own, so a brush on one chart
//! re-colours all the others and the chart you are dragging keeps its full shape. One pass over the columns does it
//! all: each row gets a five-bit mask of the filters it fails (value range, stage, owner, city, text search), and a
//! chart counts the row when the mask is empty once its own bit is ignored.
//!
//! The ABI is plain C exports with no wasm-bindgen: JS passes bytes and strings in through `alloc`, and every call
//! that answers writes into one output buffer that JS reads with `out_ptr` and the returned length. Each update
//! crosses the boundary once, as a JSON snapshot holding only what the charts draw: the bins, the bar counts, the
//! city counts and the top rows, never a row per field.

use memchr::memmem::Finder;
use serde::{Deserialize, Serialize};
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::RefCell;
use std::sync::atomic::{AtomicUsize, Ordering};

// ---------------------------------------------------------------- a counting allocator, to weigh the model

struct Counting;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);

fn grew(n: usize) {
    let now = LIVE.fetch_add(n, Ordering::Relaxed) + n;
    PEAK.fetch_max(now, Ordering::Relaxed);
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let p = System.alloc(l);
        if !p.is_null() {
            grew(l.size());
        }
        p
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        System.dealloc(p, l);
        LIVE.fetch_sub(l.size(), Ordering::Relaxed);
    }
    unsafe fn realloc(&self, p: *mut u8, l: Layout, new: usize) -> *mut u8 {
        let q = System.realloc(p, l, new);
        if !q.is_null() {
            LIVE.fetch_sub(l.size(), Ordering::Relaxed);
            grew(new);
        }
        q
    }
}

#[global_allocator]
static ALLOC: Counting = Counting;

// ---------------------------------------------------------------- domain, shared by client and server

pub const STAGES: [&str; 6] = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
pub const OWNERS: [&str; 9] = ["Unassigned", "Ava", "Ben", "Chloe", "Dev", "Elif", "Farid", "Grace", "Hiro"];
const WON: u8 = 4;
const LOST: u8 = 5;

pub const BINS: usize = 50;
pub const VMAX: u32 = 500_000;
const BIN_W: u32 = VMAX / BINS as u32;
const TOP_K: usize = 8;
const ALL: u32 = u32::MAX;
const FEED_KEEP: usize = 6;

/// (latitude, longitude) of each name in `CITIES`, in the same order.
pub const GEO: [(f32, f32); 32] = [
    (59.91, 10.75),   // Oslo
    (60.39, 5.32),    // Bergen
    (42.36, -71.06),  // Boston
    (30.27, -97.74),  // Austin
    (39.74, -104.99), // Denver
    (38.72, -9.14),   // Lisbon
    (41.15, -8.61),   // Porto
    (45.76, 4.84),    // Lyon
    (45.07, 7.69),    // Turin
    (54.35, 18.65),   // Gdansk
    (56.95, 24.11),   // Riga
    (58.38, 26.72),   // Tartu
    (55.60, 13.00),   // Malmo
    (56.16, 10.20),   // Aarhus
    (51.05, 3.72),    // Ghent
    (52.16, 4.49),    // Leiden
    (43.26, -2.93),   // Bilbao
    (37.39, -5.98),   // Seville
    (35.01, 135.77),  // Kyoto
    (34.69, 135.50),  // Osaka
    (18.52, 73.86),   // Pune
    (5.60, -0.19),    // Accra
    (6.52, 3.38),     // Lagos
    (-0.18, -78.47),  // Quito
    (-13.53, -71.97), // Cusco
    (-31.95, 115.86), // Perth
    (-42.88, 147.33), // Hobart
    (-41.27, 173.28), // Nelson
    (69.65, 18.96),   // Tromso
    (67.28, 14.40),   // Bodo
    (44.65, -63.57),  // Halifax
    (32.22, -110.93), // Tucson
];

#[derive(Clone, Debug, PartialEq)]
pub struct Account {
    pub id: u32,
    pub name: String,
    pub company: String,
    pub city: String,
    pub owner: u8,
    pub stage: u8,
    pub value: u32,
    pub version: u32,
}

fn bin_of(value: u32) -> u8 {
    (value / BIN_W).min(BINS as u32 - 1) as u8
}

fn city_index(name: &str) -> u8 {
    CITIES.iter().position(|c| *c == name).unwrap_or(0) as u8
}

// ---------------------------------------------------------------- synthetic data

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        // xorshift64*
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: u32) -> u32 {
        ((self.next() >> 32) * n as u64 >> 32) as u32
    }
    fn pick<'a>(&mut self, xs: &[&'a str]) -> &'a str {
        xs[self.below(xs.len() as u32) as usize]
    }
}

const FIRST: [&str; 40] = [
    "Ada", "Bram", "Cleo", "Dara", "Emil", "Fern", "Gus", "Hana", "Ines", "Jon", "Kai", "Lena", "Milo", "Nora",
    "Otto", "Pia", "Quinn", "Rosa", "Sami", "Tove", "Uma", "Vik", "Wren", "Xena", "Yuri", "Zoe", "Anders", "Beatriz",
    "Casper", "Delia", "Erik", "Freya", "Goran", "Hedda", "Ivar", "Juno", "Kofi", "Liv", "Mateo", "Nils",
];
const LAST: [&str; 40] = [
    "Aalto", "Berg", "Castro", "Dahl", "Eriksen", "Fischer", "Garcia", "Haugen", "Ito", "Jensen", "Kowalski",
    "Lund", "Moreau", "Nakamura", "Okafor", "Petrov", "Quist", "Rossi", "Sato", "Torres", "Ueda", "Vidal", "Weber",
    "Xu", "Yilmaz", "Zhang", "Andersen", "Bakker", "Costa", "Dubois", "Engel", "Fosse", "Grieg", "Holm", "Iversen",
    "Johansen", "Kim", "Larsen", "Moen", "Nygaard",
];
const CO_A: [&str; 24] = [
    "North", "Blue", "Silver", "Iron", "Bright", "Cedar", "Harbor", "Summit", "Clear", "Red", "Granite", "Pine",
    "Frost", "Delta", "Orbit", "Maple", "Signal", "Copper", "Vertex", "Willow", "Atlas", "Quarry", "Lumen", "Fjord",
];
const CO_B: [&str; 16] = [
    "field", "stone", "works", "labs", "line", "bridge", "point", "wave", "gate", "forge", "path", "craft", "light",
    "mark", "ridge", "port",
];
const CO_C: [&str; 5] = [" Inc", " LLC", " Group", " AS", ""];
const CITIES: [&str; 32] = [
    "Oslo", "Bergen", "Boston", "Austin", "Denver", "Lisbon", "Porto", "Lyon", "Turin", "Gdansk", "Riga", "Tartu",
    "Malmo", "Aarhus", "Ghent", "Leiden", "Bilbao", "Seville", "Kyoto", "Osaka", "Pune", "Accra", "Lagos", "Quito",
    "Cusco", "Perth", "Hobart", "Nelson", "Tromso", "Bodo", "Halifax", "Tucson",
];

pub fn generate(seed: u64, n: u32) -> Vec<Account> {
    let mut r = Rng(seed | 1);
    (0..n)
        .map(|id| {
            let name = format!("{} {}", r.pick(&FIRST), r.pick(&LAST));
            let company = format!("{}{}{}", r.pick(&CO_A), r.pick(&CO_B), r.pick(&CO_C));
            let city = r.pick(&CITIES).to_string();
            let owner = if r.below(100) < 15 { 0 } else { 1 + r.below(8) as u8 };
            let stage = match r.below(100) {
                0..=29 => 0,
                30..=51 => 1,
                52..=67 => 2,
                68..=77 => 3,
                78..=89 => 4,
                _ => 5,
            };
            let value = 1_000 + r.below(499) * 1_000 + r.below(1_000);
            Account { id, name, company, city, owner, stage, value, version: 1 }
        })
        .collect()
}

// ---------------------------------------------------------------- the stand-in server

/// One edit by another user, as it crosses the wire: the row's new state, who did it and what kind of edit it was.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Edit {
    pub id: u32,
    pub owner: u8,
    pub stage: u8,
    pub value: u32,
    pub version: u32,
    pub by: u8,
    pub kind: u8,
}

/// What each `Edit::kind` means, for the ticker.
pub const KINDS: [&str; 6] = ["claimed", "advanced", "marked lost", "reopened", "re-priced", "reassigned"];

pub struct Server {
    rows: Vec<Account>,
    rng: Rng,
}

impl Server {
    pub fn new(seed: u64, n: u32) -> Server {
        Server { rows: generate(seed, n), rng: Rng(seed.wrapping_mul(31) | 1) }
    }

    /// The book, as one buffer the client reads in place: a 16-byte header, then the columns end to end, then every
    /// row's "name \x01 company \x02" text. Layout: `CFB1`, n, text length, 0; value[n] and version[n] as u32 LE;
    /// city[n], owner[n], stage[n] as u8; the text.
    pub fn book(&self) -> Vec<u8> {
        let n = self.rows.len();
        let text_len: usize = self.rows.iter().map(|a| a.name.len() + a.company.len() + 2).sum();
        let mut b = Vec::with_capacity(16 + 11 * n + text_len);
        b.extend_from_slice(b"CFB1");
        b.extend_from_slice(&(n as u32).to_le_bytes());
        b.extend_from_slice(&(text_len as u32).to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        for a in &self.rows {
            b.extend_from_slice(&a.value.to_le_bytes());
        }
        for a in &self.rows {
            b.extend_from_slice(&a.version.to_le_bytes());
        }
        b.extend(self.rows.iter().map(|a| city_index(&a.city)));
        b.extend(self.rows.iter().map(|a| a.owner));
        b.extend(self.rows.iter().map(|a| a.stage));
        for a in &self.rows {
            b.extend_from_slice(a.name.as_bytes());
            b.push(1);
            b.extend_from_slice(a.company.as_bytes());
            b.push(2);
        }
        b
    }

    /// Another user edits a random account: most often a re-price, otherwise a claim, a stage move or a hand-off.
    /// An edit that does not apply to the row it landed on becomes a re-price, so every call changes something.
    pub fn edit(&mut self) -> Edit {
        let n = self.rows.len() as u32;
        let id = self.rng.below(n) as usize;
        let by = 1 + self.rng.below(8) as u8;
        let mut a = self.rows[id].clone();
        let open = a.stage < WON;
        let want = match self.rng.below(100) {
            0..=39 => 4,
            40..=61 => 1,
            62..=71 => 0,
            72..=81 => 5,
            82..=89 => 2,
            _ => 3,
        };
        let kind = match want {
            0 if a.owner == 0 && open => 0,
            1 if open => 1,
            2 if open => 2,
            3 if a.stage == LOST => 3,
            5 if a.owner != 0 && open => 5,
            _ => 4,
        };
        match kind {
            0 => a.owner = by,
            1 => {
                if a.owner == 0 {
                    a.owner = by;
                }
                a.stage += 1;
            }
            2 => a.stage = LOST,
            3 => a.stage = 0,
            5 => a.owner = if by == a.owner { 1 + (by % 8) } else { by },
            _ => {
                let pct = 550 + self.rng.below(1250) as u64;
                a.value = (a.value as u64 * pct / 1000).clamp(1_000, VMAX as u64 - 1) as u32;
            }
        }
        a.version += 1;
        self.rows[id] = a.clone();
        Edit { id: a.id, owner: a.owner, stage: a.stage, value: a.value, version: a.version, by, kind }
    }
}


// ---------------------------------------------------------------- the browser's ViewModel

/// Which filter a call means.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Dim {
    Stage,
    Owner,
    City,
}

#[derive(Serialize)]
struct Sel {
    stage: Vec<u8>,
    owner: Vec<u8>,
    city: Vec<u8>,
}

/// A recent edit the view animates: (seq, charts it was visible in, id, city, bin from/to, stage from/to, owner from/to).
#[derive(Serialize, Clone, Copy)]
struct Pulse(u32, u8, u32, u8, u8, u8, u8, u8, u8, u8);

/// The ticker line: (seq, id, name, city, kind, by, value from/to, stage from/to).
#[derive(Serialize)]
struct FeedView<'a>(u32, u32, &'a str, u8, u8, u8, u32, u32, u8, u8);

struct FeedItem {
    seq: u32,
    id: u32,
    kind: u8,
    by: u8,
    old_value: u32,
    new_value: u32,
    old_stage: u8,
    new_stage: u8,
}

pub struct Cf {
    n: usize,
    // columns
    value: Vec<u32>,
    version: Vec<u32>,
    bin: Vec<u8>,
    city: Vec<u8>,
    owner: Vec<u8>,
    stage: Vec<u8>,
    // "name \x01 company" per row as the book sent it, and where each row starts
    text: Vec<u8>,
    row_at: Vec<u32>,
    // the search haystack, lowercased, one buffer: name \x01 company \x01 city \x02 per row
    hay: Vec<u8>,
    hay_start: Vec<u32>,
    // filters
    lo: u32,
    hi: u32,
    stage_mask: u32,
    owner_mask: u32,
    city_mask: u32,
    query: String,
    search: Vec<u64>,
    search_dirty: bool,
    query_hits: u32,
    // what the last pass counted
    hist: Vec<u32>,
    stage_n: [u32; 6],
    owner_n: [u32; 9],
    city_n: [u32; 32],
    matched: u32,
    open_sum: u64,
    won_sum: u64,
    won_n: u32,
    lost_n: u32,
    top: [(u32, u32); TOP_K],
    // the same counts with no filter at all, kept exact as edits arrive
    base_hist: [u32; BINS],
    base_stage: [u32; 6],
    base_owner: [u32; 9],
    base_city: [u32; 32],
    dirty: bool,
    deltas: u32,
    seq: u32,
    feed: Vec<FeedItem>,
    pulses: Vec<Pulse>,
}

#[derive(Serialize)]
struct Snapshot<'a> {
    total: usize,
    matched: u32,
    open_sum: u64,
    won_sum: u64,
    won_n: u32,
    lost_n: u32,
    brush: Option<[u32; 2]>,
    sel: Sel,
    query: &'a str,
    query_hits: u32,
    hist: &'a [u32],
    hist_base: &'a [u32],
    stage: &'a [u32],
    stage_base: &'a [u32],
    owner: &'a [u32],
    owner_base: &'a [u32],
    city: &'a [u32],
    city_base: &'a [u32],
    top: Vec<TopRow<'a>>,
    feed: Vec<FeedView<'a>>,
    pulses: Vec<Pulse>,
    deltas: u32,
}

/// (id, name, company, city, owner, stage, value, version)
#[derive(Serialize)]
struct TopRow<'a>(u32, &'a str, &'a str, u8, u8, u8, u32, u32);

fn read_u32(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

fn bits_of(mask: u32, n: usize) -> Vec<u8> {
    if mask == ALL {
        return Vec::new();
    }
    (0..n as u8).filter(|&i| mask >> i & 1 == 1).collect()
}

impl Cf {
    pub fn from_book(b: &[u8]) -> Result<Cf, String> {
        if b.len() < 16 || &b[0..4] != b"CFB1" {
            return Err("not a CFB1 book".into());
        }
        let n = read_u32(b, 4) as usize;
        let text_len = read_u32(b, 8) as usize;
        if b.len() != 16 + 11 * n + text_len {
            return Err(format!("book is {} bytes, expected {}", b.len(), 16 + 11 * n + text_len));
        }
        let col32 = |at: usize| -> Vec<u32> { (0..n).map(|i| read_u32(b, at + 4 * i)).collect() };
        let value = col32(16);
        let version = col32(16 + 4 * n);
        let city = b[16 + 8 * n..16 + 9 * n].to_vec();
        let owner = b[16 + 9 * n..16 + 10 * n].to_vec();
        let stage = b[16 + 10 * n..16 + 11 * n].to_vec();
        if city.iter().any(|&c| c as usize >= CITIES.len())
            || owner.iter().any(|&o| o as usize >= OWNERS.len())
            || stage.iter().any(|&s| s as usize >= STAGES.len())
        {
            return Err("a column holds an index out of range".into());
        }
        let text = b[16 + 11 * n..].to_vec();

        let mut row_at = Vec::with_capacity(n + 1);
        let mut hay = Vec::with_capacity(text.len() + 8 * n);
        let mut hay_start = Vec::with_capacity(n + 1);
        let mut at = 0usize;
        for i in 0..n {
            let end = text[at..].iter().position(|&c| c == 2).map(|p| at + p).ok_or("text ends early")?;
            let row = std::str::from_utf8(&text[at..end]).map_err(|e| e.to_string())?;
            let (name, company) = row.split_once('\u{1}').ok_or("row has no company")?;
            row_at.push(at as u32);
            hay_start.push(hay.len() as u32);
            hay.extend_from_slice(
                format!("{}\u{1}{}\u{1}{}", name, company, CITIES[city[i] as usize]).to_lowercase().as_bytes(),
            );
            hay.push(2);
            at = end + 1;
        }
        row_at.push(at as u32);
        hay_start.push(hay.len() as u32);

        let bin: Vec<u8> = value.iter().map(|&v| bin_of(v)).collect();
        let mut base_hist = [0u32; BINS];
        let mut base_stage = [0u32; 6];
        let mut base_owner = [0u32; 9];
        let mut base_city = [0u32; 32];
        for i in 0..n {
            base_hist[bin[i] as usize] += 1;
            base_stage[stage[i] as usize] += 1;
            base_owner[owner[i] as usize] += 1;
            base_city[city[i] as usize] += 1;
        }
        Ok(Cf {
            n,
            value,
            version,
            bin,
            city,
            owner,
            stage,
            text,
            row_at,
            hay,
            hay_start,
            lo: 0,
            hi: ALL,
            stage_mask: ALL,
            owner_mask: ALL,
            city_mask: ALL,
            query: String::new(),
            search: vec![u64::MAX; n.div_ceil(64)],
            search_dirty: false,
            query_hits: n as u32,
            hist: vec![0; BINS * 6],
            stage_n: [0; 6],
            owner_n: [0; 9],
            city_n: [0; 32],
            matched: 0,
            open_sum: 0,
            won_sum: 0,
            won_n: 0,
            lost_n: 0,
            top: [(0, 0); TOP_K],
            base_hist,
            base_stage,
            base_owner,
            base_city,
            dirty: true,
            deltas: 0,
            seq: 0,
            feed: Vec::new(),
            pulses: Vec::new(),
        })
    }

    fn name_company(&self, i: usize) -> (&str, &str) {
        let (a, z) = (self.row_at[i] as usize, self.row_at[i + 1] as usize - 1);
        let row = std::str::from_utf8(&self.text[a..z]).unwrap_or("");
        row.split_once('\u{1}').unwrap_or((row, ""))
    }

    // ------------------------------------------------------------ filters

    pub fn set_brush(&mut self, lo: u32, hi: u32) {
        let hi = hi.min(VMAX);
        if hi <= lo || (lo == 0 && hi >= VMAX) {
            self.lo = 0;
            self.hi = ALL;
        } else {
            self.lo = lo;
            self.hi = hi;
        }
        self.dirty = true;
    }

    fn mask_mut(&mut self, d: Dim) -> &mut u32 {
        match d {
            Dim::Stage => &mut self.stage_mask,
            Dim::Owner => &mut self.owner_mask,
            Dim::City => &mut self.city_mask,
        }
    }

    pub fn set_mask(&mut self, d: Dim, mask: u32) {
        *self.mask_mut(d) = mask;
        self.dirty = true;
    }

    /// With nothing selected, a click selects just that bar; after that it adds or removes it. Emptying the
    /// selection clears the filter.
    pub fn toggle(&mut self, d: Dim, i: u8) {
        let m = *self.mask_mut(d);
        let next = if m == ALL { 1 << i } else { m ^ (1 << i) };
        self.set_mask(d, if next == 0 { ALL } else { next });
    }

    pub fn only(&mut self, d: Dim, i: u8) {
        self.set_mask(d, 1 << i);
    }

    pub fn set_query(&mut self, q: &str) {
        if self.query != q {
            self.query = q.to_string();
            self.search_dirty = true;
            self.dirty = true;
        }
    }

    pub fn clear_all(&mut self) {
        self.lo = 0;
        self.hi = ALL;
        self.stage_mask = ALL;
        self.owner_mask = ALL;
        self.city_mask = ALL;
        self.query.clear();
        self.search_dirty = true;
        self.dirty = true;
    }

    /// Text search over the one haystack buffer. For each term, find its next occurrence, mark that row, and resume
    /// at the next row's start; rows only advance, so locating a hit's row is a forward walk and not a search. Terms
    /// are ANDed. This runs when the text changes, not on a brush step.
    fn run_query(&mut self) {
        let q = self.query.to_lowercase();
        let terms: Vec<&str> = q.split_whitespace().collect();
        let words = self.n.div_ceil(64);
        let mut all = vec![u64::MAX; words];
        for t in &terms {
            let f = Finder::new(t.as_bytes());
            let mut bits = vec![0u64; words];
            let (mut from, mut row) = (0usize, 0usize);
            while let Some(p) = f.find(&self.hay[from..]) {
                let at = from + p;
                while self.hay_start[row + 1] as usize <= at {
                    row += 1;
                }
                bits[row >> 6] |= 1 << (row & 63);
                from = self.hay_start[row + 1] as usize;
                if from >= self.hay.len() {
                    break;
                }
            }
            for (a, b) in all.iter_mut().zip(bits) {
                *a &= b;
            }
        }
        self.query_hits = if terms.is_empty() {
            self.n as u32
        } else {
            (0..self.n).filter(|&i| all[i >> 6] >> (i & 63) & 1 == 1).count() as u32
        };
        self.search = all;
        self.search_dirty = false;
    }

    /// The filters row `i` fails, one bit each: 1 value range, 2 stage, 4 owner, 8 city, 16 text search.
    fn fails(&self, i: usize) -> u8 {
        let v = self.value[i];
        let span = self.hi.wrapping_sub(self.lo);
        (v.wrapping_sub(self.lo) >= span) as u8
            | ((((self.stage_mask >> self.stage[i]) & 1) ^ 1) as u8) << 1
            | ((((self.owner_mask >> self.owner[i]) & 1) ^ 1) as u8) << 2
            | ((((self.city_mask >> self.city[i]) & 1) ^ 1) as u8) << 3
            | (((self.search[i >> 6] >> (i & 63)) & 1) as u8 ^ 1) << 4
    }

    /// The charts a row counts in: bit k set when it passes every filter except chart k's own (1 histogram,
    /// 2 stage bars, 4 owner bars, 8 city map).
    fn visible_in(&self, i: usize) -> u8 {
        let f = self.fails(i);
        ((f & !1 == 0) as u8) | ((f & !2 == 0) as u8) << 1 | ((f & !4 == 0) as u8) << 2 | ((f & !8 == 0) as u8) << 3
    }

    // ------------------------------------------------------------ the pass

    /// Every chart's counts in one pass over the columns. A row's failed-filter mask `f` decides which charts count
    /// it: chart k counts it when `f` has no bit but k's. So a row that passes everything is counted by all four
    /// charts, a row that fails one filter is counted only by that filter's own chart, and a row that fails two or
    /// more is counted by none. (A version that added 0 or 1 to every counter for every row, with no branch on `f`,
    /// ran the same work for each row and measured 0.6 to 0.8 ms; this one costs 0.4 to 0.65 ms.)
    pub fn recompute(&mut self) {
        if self.search_dirty {
            self.run_query();
        }
        let (lo, span) = (self.lo, self.hi.wrapping_sub(self.lo));
        let (sm, om, cm) = (self.stage_mask, self.owner_mask, self.city_mask);
        // The counters are padded to powers of two and indexed through a mask, so no index needs a bounds check.
        let mut hist = [0u32; 64 * 8];
        let (mut stage_n, mut owner_n, mut city_n) = ([0u32; 8], [0u32; 16], [0u32; 32]);
        let (mut matched, mut won_n, mut lost_n) = (0u32, 0u32, 0u32);
        let (mut open_sum, mut won_sum) = (0u64, 0u64);
        let mut top = [(0u32, 0u32); TOP_K];
        let mut kth = 0u32;
        for (w, &bits) in self.search.iter().enumerate() {
            let start = w * 64;
            let end = (start + 64).min(self.n);
            let rows = self.value[start..end]
                .iter()
                .zip(&self.bin[start..end])
                .zip(&self.stage[start..end])
                .zip(&self.owner[start..end])
                .zip(&self.city[start..end]);
            for (j, ((((&v, &b), &s), &o), &c)) in rows.enumerate() {
                let (b, s, o, c) = (b as usize & 63, s as usize & 7, o as usize & 15, c as usize & 31);
                let f: u8 = (v.wrapping_sub(lo) >= span) as u8
                    | ((((sm >> s) & 1) ^ 1) as u8) << 1
                    | ((((om >> o) & 1) ^ 1) as u8) << 2
                    | ((((cm >> c) & 1) ^ 1) as u8) << 3
                    | (((bits >> j) & 1) as u8 ^ 1) << 4;
                if f == 0 {
                    // Every filter passed: all four charts count the row, and it is a candidate for the table.
                    hist[b << 3 | s] += 1;
                    stage_n[s] += 1;
                    owner_n[o] += 1;
                    city_n[c] += 1;
                    matched += 1;
                    if s < WON as usize {
                        open_sum += v as u64;
                    } else if s == WON as usize {
                        won_sum += v as u64;
                        won_n += 1;
                    } else {
                        lost_n += 1;
                    }
                    if v > kth {
                        // Insert into the sorted top rows. Ids arrive ascending, so a tie keeps the earlier id.
                        let mut p = TOP_K - 1;
                        while p > 0 && top[p - 1].0 < v {
                            top[p] = top[p - 1];
                            p -= 1;
                        }
                        top[p] = (v, (start + j) as u32);
                        kth = top[TOP_K - 1].0;
                    }
                } else if f & (f - 1) == 0 {
                    // Exactly one filter failed: only that filter's own chart counts the row.
                    match f {
                        1 => hist[b << 3 | s] += 1,
                        2 => stage_n[s] += 1,
                        4 => owner_n[o] += 1,
                        8 => city_n[c] += 1,
                        _ => {}
                    }
                }
            }
        }
        for b in 0..BINS {
            self.hist[b * 6..b * 6 + 6].copy_from_slice(&hist[b << 3..(b << 3) + 6]);
        }
        let (stage_n, owner_n) = (
            <[u32; 6]>::try_from(&stage_n[..6]).unwrap_or_default(),
            <[u32; 9]>::try_from(&owner_n[..9]).unwrap_or_default(),
        );
        self.stage_n = stage_n;
        self.owner_n = owner_n;
        self.city_n = city_n;
        self.matched = matched;
        self.open_sum = open_sum;
        self.won_sum = won_sum;
        self.won_n = won_n;
        self.lost_n = lost_n;
        self.top = top;
        self.dirty = false;
    }

    pub fn snapshot(&mut self) -> String {
        if self.dirty {
            self.recompute();
        }
        let pulses = std::mem::take(&mut self.pulses);
        let top = self
            .top
            .iter()
            .filter(|t| t.0 > 0)
            .map(|&(v, id)| {
                let i = id as usize;
                let (name, company) = self.name_company(i);
                TopRow(id, name, company, self.city[i], self.owner[i], self.stage[i], v, self.version[i])
            })
            .collect();
        let feed = self
            .feed
            .iter()
            .rev()
            .map(|e| {
                let (name, _) = self.name_company(e.id as usize);
                FeedView(e.seq, e.id, name, self.city[e.id as usize], e.kind, e.by, e.old_value, e.new_value, e.old_stage, e.new_stage)
            })
            .collect();
        let brush = if self.hi == ALL { None } else { Some([self.lo, self.hi]) };
        let snap = Snapshot {
            total: self.n,
            matched: self.matched,
            open_sum: self.open_sum,
            won_sum: self.won_sum,
            won_n: self.won_n,
            lost_n: self.lost_n,
            brush,
            sel: Sel {
                stage: bits_of(self.stage_mask, 6),
                owner: bits_of(self.owner_mask, 9),
                city: bits_of(self.city_mask, 32),
            },
            query: &self.query,
            query_hits: self.query_hits,
            hist: &self.hist,
            hist_base: &self.base_hist,
            stage: &self.stage_n,
            stage_base: &self.base_stage,
            owner: &self.owner_n,
            owner_base: &self.base_owner,
            city: &self.city_n,
            city_base: &self.base_city,
            top,
            feed,
            pulses,
            deltas: self.deltas,
        };
        serde_json::to_string(&snap).unwrap_or_default()
    }

    /// What the view needs once and never again: names, places and the chart geometry.
    pub fn meta() -> String {
        let cities: Vec<_> = CITIES
            .iter()
            .zip(GEO.iter())
            .map(|(n, (lat, lon))| serde_json::json!({"n": n, "lat": lat, "lon": lon}))
            .collect();
        serde_json::json!({
            "stages": STAGES, "owners": OWNERS, "cities": cities, "kinds": KINDS,
            "bins": BINS, "vmax": VMAX, "top_k": TOP_K,
        })
        .to_string()
    }

    // ------------------------------------------------------------ what the server sends

    /// Apply another user's edit. The client changes nothing on its own: rows move only here, and the base counts
    /// and the pulses follow from the change.
    pub fn apply(&mut self, json: &str) -> Result<(), String> {
        let e: Edit = serde_json::from_str(json).map_err(|e| e.to_string())?;
        let i = e.id as usize;
        if i >= self.n || e.version < self.version[i] {
            return Ok(());
        }
        if e.owner as usize >= OWNERS.len() || e.stage as usize >= STAGES.len() || e.value >= VMAX {
            return Err("edit out of range".into());
        }
        let (ov, os, oo, ob) = (self.value[i], self.stage[i], self.owner[i], self.bin[i]);
        let before = self.visible_in(i);
        self.base_hist[ob as usize] -= 1;
        self.base_stage[os as usize] -= 1;
        self.base_owner[oo as usize] -= 1;
        self.value[i] = e.value;
        self.stage[i] = e.stage;
        self.owner[i] = e.owner;
        self.version[i] = e.version;
        self.bin[i] = bin_of(e.value);
        self.base_hist[self.bin[i] as usize] += 1;
        self.base_stage[e.stage as usize] += 1;
        self.base_owner[e.owner as usize] += 1;
        let after = self.visible_in(i);
        self.seq += 1;
        self.deltas += 1;
        self.dirty = true;
        self.pulses.push(Pulse(self.seq, before | after, e.id, self.city[i], ob, self.bin[i], os, e.stage, oo, e.owner));
        self.feed.push(FeedItem {
            seq: self.seq,
            id: e.id,
            kind: e.kind,
            by: e.by,
            old_value: ov,
            new_value: e.value,
            old_stage: os,
            new_stage: e.stage,
        });
        if self.feed.len() > FEED_KEEP {
            self.feed.remove(0);
        }
        Ok(())
    }

    /// What the model's parts weigh, by capacity, allocator overhead excluded.
    pub fn weigh(&self) -> String {
        let cols = self.value.capacity() * 4 + self.version.capacity() * 4 + self.bin.capacity() + self.city.capacity()
            + self.owner.capacity() + self.stage.capacity();
        serde_json::json!({
            "columns": cols, "text": self.text.capacity() + self.row_at.capacity() * 4,
            "haystack": self.hay.capacity() + self.hay_start.capacity() * 4, "search_bits": self.search.capacity() * 8,
        })
        .to_string()
    }
}


// ---------------------------------------------------------------- C ABI

thread_local! {
    static CLIENT: RefCell<Option<Cf>> = const { RefCell::new(None) };
    static SERVER: RefCell<Option<Server>> = const { RefCell::new(None) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn emit(s: Vec<u8>) -> u32 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        *o = s;
        o.len() as u32
    })
}

unsafe fn input<'a>(p: *const u8, len: usize) -> &'a [u8] {
    if len == 0 {
        return &[];
    }
    std::slice::from_raw_parts(p, len)
}

unsafe fn input_str<'a>(p: *const u8, len: usize) -> &'a str {
    std::str::from_utf8(input(p, len)).unwrap_or("")
}

fn with_client<R: Default>(f: impl FnOnce(&mut Cf) -> R) -> R {
    CLIENT.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

fn with_server<R: Default>(f: impl FnOnce(&mut Server) -> R) -> R {
    SERVER.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

fn dim_of(kind: i32) -> Option<Dim> {
    match kind {
        0 => Some(Dim::Stage),
        1 => Some(Dim::Owner),
        2 => Some(Dim::City),
        _ => None,
    }
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `p` and `len` must come from one `alloc` call.
#[no_mangle]
pub unsafe extern "C" fn dealloc(p: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(p, 0, len));
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

/// Loads the book the server sent. Returns the row count, or -1 with the reason in the output buffer.
///
/// # Safety
/// `p..p+len` must be a live allocation.
#[no_mangle]
pub unsafe extern "C" fn vm_load(p: *const u8, len: usize) -> i32 {
    match Cf::from_book(input(p, len)) {
        Ok(c) => {
            let n = c.n as i32;
            CLIENT.with(|slot| *slot.borrow_mut() = Some(c));
            n
        }
        Err(e) => {
            emit(e.into_bytes());
            -1
        }
    }
}

#[no_mangle]
pub extern "C" fn vm_meta() -> u32 {
    emit(Cf::meta().into_bytes())
}

/// Brush the value histogram to [lo, hi). An empty or full range clears the brush.
#[no_mangle]
pub extern "C" fn vm_set_brush(lo: u32, hi: u32) {
    with_client(|c| c.set_brush(lo, hi));
}

/// Click on a bar or dot: kind 0 stage, 1 owner, 2 city.
#[no_mangle]
pub extern "C" fn vm_toggle(kind: i32, i: u32) {
    if let Some(d) = dim_of(kind) {
        with_client(|c| c.toggle(d, i.min(31) as u8));
    }
}

#[no_mangle]
pub extern "C" fn vm_only(kind: i32, i: u32) {
    if let Some(d) = dim_of(kind) {
        with_client(|c| c.only(d, i.min(31) as u8));
    }
}

/// Clear one filter: 0 stage, 1 owner, 2 city, 3 brush, 4 text, 5 all of them.
#[no_mangle]
pub extern "C" fn vm_clear(kind: i32) {
    with_client(|c| match kind {
        3 => c.set_brush(0, 0),
        4 => c.set_query(""),
        5 => c.clear_all(),
        k => {
            if let Some(d) = dim_of(k) {
                c.set_mask(d, ALL)
            }
        }
    });
}

/// # Safety
/// As `vm_load`; the bytes must be UTF-8.
#[no_mangle]
pub unsafe extern "C" fn vm_set_query(p: *const u8, len: usize) {
    let q = input_str(p, len);
    with_client(|c| c.set_query(q));
}

/// Runs the counting pass now if any filter or row changed, so JS can time it apart from serialization. Returns 1
/// if it ran.
#[no_mangle]
pub extern "C" fn vm_refresh() -> i32 {
    with_client(|c| {
        if c.dirty || c.search_dirty {
            c.recompute();
            1
        } else {
            0
        }
    })
}

/// Runs the pass if anything changed, then serializes everything the charts draw. Returns its length in bytes.
#[no_mangle]
pub extern "C" fn vm_snapshot() -> u32 {
    let s = with_client(|c| c.snapshot());
    emit(s.into_bytes())
}

/// Apply one edit the server sent. Returns 0 on success, 1 when it did not parse or was out of range.
///
/// # Safety
/// As `vm_set_query`.
#[no_mangle]
pub unsafe extern "C" fn vm_apply(p: *const u8, len: usize) -> i32 {
    let json = input_str(p, len);
    match with_client(|c| Some(c.apply(json))) {
        Some(Ok(())) => 0,
        _ => 1,
    }
}

/// Bytes the Rust heap holds now, and the most it has held.
#[no_mangle]
pub extern "C" fn vm_heap_live() -> u32 {
    LIVE.load(Ordering::Relaxed) as u32
}

#[no_mangle]
pub extern "C" fn vm_heap_peak() -> u32 {
    PEAK.load(Ordering::Relaxed) as u32
}

#[no_mangle]
pub extern "C" fn vm_weigh() -> u32 {
    let s = with_client(|c| c.weigh());
    emit(s.into_bytes())
}

#[no_mangle]
pub extern "C" fn srv_init(seed_lo: u32, seed_hi: u32, n: u32) -> u32 {
    let seed = (seed_hi as u64) << 32 | seed_lo as u64;
    SERVER.with(|s| *s.borrow_mut() = Some(Server::new(seed, n)));
    n
}

#[no_mangle]
pub extern "C" fn srv_book() -> u32 {
    let b = with_server(|s| s.book());
    emit(b)
}

/// Another user edits a random account. Returns the edit as JSON in the output buffer.
#[no_mangle]
pub extern "C" fn srv_edit() -> u32 {
    let r = with_server(|s| serde_json::to_string(&s.edit()).unwrap_or_default());
    emit(r.into_bytes())
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;

    /// A row-by-row recount that shares no code with the pass: the filters as plain predicates over `Account`s, one
    /// loop per chart, each skipping its own filter.
    struct Brute {
        hist: Vec<u32>,
        stage: [u32; 6],
        owner: [u32; 9],
        city: [u32; 32],
        matched: u32,
        open_sum: u64,
        won_sum: u64,
        won_n: u32,
        lost_n: u32,
        top: Vec<(u32, u32)>,
    }

    #[derive(Clone)]
    struct State {
        lo: u32,
        hi: u32,
        sm: u32,
        om: u32,
        cm: u32,
        query: String,
    }

    fn hays(rows: &[Account]) -> Vec<String> {
        rows.iter().map(|a| format!("{}\u{1}{}\u{1}{}", a.name, a.company, a.city).to_lowercase()).collect()
    }

    fn brute(rows: &[Account], hay: &[String], s: &State) -> Brute {
        let q = s.query.to_lowercase();
        let terms: Vec<&str> = q.split_whitespace().collect();
        // skip: 0 value range, 1 stage, 2 owner, 3 city, 4 none
        let pass = |i: usize, skip: usize| -> bool {
            let a = &rows[i];
            (skip == 0 || (a.value >= s.lo && a.value < s.hi))
                && (skip == 1 || (s.sm >> a.stage) & 1 == 1)
                && (skip == 2 || (s.om >> a.owner) & 1 == 1)
                && (skip == 3 || (s.cm >> city_index(&a.city)) & 1 == 1)
                && terms.iter().all(|t| hay[i].contains(t))
        };
        let mut b = Brute {
            hist: vec![0; BINS * 6],
            stage: [0; 6],
            owner: [0; 9],
            city: [0; 32],
            matched: 0,
            open_sum: 0,
            won_sum: 0,
            won_n: 0,
            lost_n: 0,
            top: Vec::new(),
        };
        for (i, a) in rows.iter().enumerate() {
            if pass(i, 0) {
                b.hist[(a.value as usize / 10_000).min(BINS - 1) * 6 + a.stage as usize] += 1;
            }
            if pass(i, 1) {
                b.stage[a.stage as usize] += 1;
            }
            if pass(i, 2) {
                b.owner[a.owner as usize] += 1;
            }
            if pass(i, 3) {
                b.city[city_index(&a.city) as usize] += 1;
            }
            if pass(i, 4) {
                b.matched += 1;
                if a.stage < 4 {
                    b.open_sum += a.value as u64;
                }
                if a.stage == 4 {
                    b.won_sum += a.value as u64;
                    b.won_n += 1;
                }
                if a.stage == 5 {
                    b.lost_n += 1;
                }
                b.top.push((a.value, a.id));
            }
        }
        b.top.sort_by(|x, y| y.0.cmp(&x.0).then(x.1.cmp(&y.1)));
        b.top.truncate(TOP_K);
        b
    }

    fn apply_state(cf: &mut Cf, s: &State) {
        cf.set_brush(s.lo, s.hi);
        cf.set_mask(Dim::Stage, s.sm);
        cf.set_mask(Dim::Owner, s.om);
        cf.set_mask(Dim::City, s.cm);
        cf.set_query(&s.query);
    }

    fn check(cf: &mut Cf, rows: &[Account], hay: &[String], s: &State, what: &str) {
        apply_state(cf, s);
        cf.recompute();
        let b = brute(rows, hay, s);
        assert_eq!(cf.hist, b.hist, "histogram, {what}");
        assert_eq!(cf.stage_n, b.stage, "stage bars, {what}");
        assert_eq!(cf.owner_n, b.owner, "owner bars, {what}");
        assert_eq!(cf.city_n, b.city, "city counts, {what}");
        assert_eq!(cf.matched, b.matched, "matched, {what}");
        assert_eq!((cf.open_sum, cf.won_sum, cf.won_n, cf.lost_n), (b.open_sum, b.won_sum, b.won_n, b.lost_n), "{what}");
        let top: Vec<(u32, u32)> = cf.top.iter().filter(|t| t.0 > 0).map(|&(v, i)| (v, i)).collect();
        assert_eq!(top, b.top.iter().map(|&(v, id)| (v, id)).collect::<Vec<_>>(), "top rows, {what}");
    }

    fn random_mask(r: &mut Rng, bits: u32) -> u32 {
        if r.below(2) == 0 {
            return ALL;
        }
        loop {
            let m = (r.next() as u32) & (((1u64 << bits) - 1) as u32);
            if m != 0 {
                return m;
            }
        }
    }

    fn random_state(r: &mut Rng) -> State {
        const QUERIES: [&str; 12] = ["", "", "", "oslo", "ada", "berg", "a", "stone works", "ow", "zzz", "k o", "GRANITE"];
        let (lo, hi) = if r.below(3) == 0 {
            (0, ALL)
        } else {
            let a = r.below(500) * 1_000;
            (a, a + 1_000 + r.below(500 - a / 1_000) * 1_000)
        };
        State {
            lo,
            hi,
            sm: random_mask(r, 6),
            om: random_mask(r, 9),
            cm: random_mask(r, 32),
            query: QUERIES[r.below(QUERIES.len() as u32) as usize].to_string(),
        }
    }

    #[test]
    fn crossfilter_counts_match_a_brute_force_recount() {
        let srv = Server::new(7, 6_000);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        let hay = hays(&srv.rows);
        let mut r = Rng(0x9E37_79B9_7F4A_7C15);
        for k in 0..300 {
            let s = random_state(&mut r);
            check(&mut cf, &srv.rows, &hay, &s, &format!("random state {k}"));
        }
        // Unfiltered, every chart counts every row.
        check(&mut cf, &srv.rows, &hay, &State { lo: 0, hi: ALL, sm: ALL, om: ALL, cm: ALL, query: String::new() }, "no filters");
        assert_eq!(cf.matched, 6_000);
        assert_eq!(cf.stage_n, cf.base_stage);
        assert_eq!(cf.owner_n, cf.base_owner);
        assert_eq!(cf.city_n, cf.base_city);
        let by_bin: Vec<u32> = cf.hist.chunks(6).map(|c| c.iter().sum()).collect();
        assert_eq!(by_bin, cf.base_hist);
    }

    #[test]
    fn a_chart_ignores_its_own_filter_and_obeys_the_others() {
        let srv = Server::new(3, 8_000);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        cf.recompute();
        let all_stage = cf.stage_n;
        cf.toggle(Dim::Stage, 4);
        cf.recompute();
        assert_eq!(cf.stage_n, all_stage, "the stage bars still show every stage while stage is filtered");
        assert!(cf.matched < 8_000 && cf.matched == all_stage[4]);
        assert!(cf.owner_n.iter().sum::<u32>() == all_stage[4], "the other charts count only the Won rows");
        cf.set_brush(100_000, 200_000);
        cf.recompute();
        assert_eq!(cf.stage_n.iter().sum::<u32>(), srv.rows.iter().filter(|a| (100_000..200_000).contains(&a.value)).count() as u32);
        assert_eq!(cf.hist.chunks(6).map(|c| c[4]).sum::<u32>(), all_stage[4], "the histogram ignores the brush, not the stage");
    }

    #[test]
    fn toggles_add_remove_and_clear() {
        let srv = Server::new(3, 100);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        cf.toggle(Dim::City, 5);
        assert_eq!(cf.city_mask, 1 << 5);
        cf.toggle(Dim::City, 9);
        assert_eq!(cf.city_mask, 1 << 5 | 1 << 9);
        cf.toggle(Dim::City, 5);
        cf.toggle(Dim::City, 9);
        assert_eq!(cf.city_mask, ALL, "emptying the selection clears the filter");
        cf.set_brush(5_000, 5_000);
        assert_eq!((cf.lo, cf.hi), (0, ALL), "an empty range is no brush");
        cf.set_brush(0, VMAX);
        assert_eq!((cf.lo, cf.hi), (0, ALL), "the full range is no brush");
    }

    #[test]
    fn edits_keep_every_count_exact() {
        let mut srv = Server::new(11, 6_000);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        let hay = hays(&srv.rows);
        let mut r = Rng(12345);
        let mut kinds = [0u32; 6];
        for step in 0..40 {
            for _ in 0..25 {
                let e = srv.edit();
                kinds[e.kind as usize] += 1;
                cf.apply(&serde_json::to_string(&e).unwrap()).unwrap();
            }
            for (i, a) in srv.rows.iter().enumerate() {
                assert_eq!((cf.value[i], cf.stage[i], cf.owner[i], cf.version[i]), (a.value, a.stage, a.owner, a.version));
            }
            let s = random_state(&mut r);
            check(&mut cf, &srv.rows, &hay, &s, &format!("after edit batch {step}"));
            let none = State { lo: 0, hi: ALL, sm: ALL, om: ALL, cm: ALL, query: String::new() };
            let b = brute(&srv.rows, &hay, &none);
            assert_eq!(cf.base_stage, b.stage);
            assert_eq!(cf.base_owner, b.owner);
            assert_eq!(cf.base_city, b.city);
            assert_eq!(cf.base_hist.to_vec(), b.hist.chunks(6).map(|c| c.iter().sum()).collect::<Vec<u32>>());
        }
        assert!(kinds.iter().all(|&k| k > 0), "every kind of edit occurs: {kinds:?}");
        assert_eq!(cf.deltas, 1_000);
        assert_eq!(cf.pulses.len(), 1_000, "one pulse per edit until a snapshot takes them");
    }

    #[test]
    fn a_stale_edit_is_ignored() {
        let mut srv = Server::new(5, 500);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        let e = srv.edit();
        cf.apply(&serde_json::to_string(&e).unwrap()).unwrap();
        let old = Edit { version: e.version - 1, value: 1_234, ..e };
        cf.apply(&serde_json::to_string(&old).unwrap()).unwrap();
        assert_eq!(cf.value[e.id as usize], e.value);
        assert!(cf.apply("{}").is_err());
    }

    #[test]
    fn pulses_say_which_charts_saw_the_edit() {
        let mut srv = Server::new(5, 2_000);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        cf.recompute();
        let e = srv.edit();
        cf.apply(&serde_json::to_string(&e).unwrap()).unwrap();
        assert_eq!(cf.pulses[0].1, 0b1111, "with no filters every chart sees the row");
        cf.set_mask(Dim::City, 1 << ((cf.city[e.id as usize] + 1) % 32));
        cf.recompute();
        let e2 = Edit { version: e.version + 1, value: (e.value % 400_000) + 1_000, ..e };
        cf.apply(&serde_json::to_string(&e2).unwrap()).unwrap();
        assert_eq!(cf.pulses[1].1, 0b1000, "a row outside the chosen city shows in the city map only");
    }

    #[test]
    fn the_book_round_trips_and_the_search_finds_what_contains_finds() {
        let srv = Server::new(20261219, 3_000);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        for (i, a) in srv.rows.iter().enumerate() {
            assert_eq!(cf.name_company(i), (a.name.as_str(), a.company.as_str()));
            assert_eq!(CITIES[cf.city[i] as usize], a.city);
            assert_eq!((cf.value[i], cf.version[i], cf.owner[i], cf.stage[i]), (a.value, a.version, a.owner, a.stage));
        }
        let hay = hays(&srv.rows);
        for q in ["a", "an", "oslo", "ada berg", "zzz", "", "graniteworks", "k", "  oslo  "] {
            cf.set_query(q);
            cf.recompute();
            let terms: Vec<String> = q.to_lowercase().split_whitespace().map(String::from).collect();
            let want = hay.iter().filter(|h| terms.iter().all(|t| h.contains(t.as_str()))).count();
            assert_eq!(cf.query_hits as usize, want, "query {q:?}");
        }
        assert!(Cf::from_book(b"nope").is_err());
        let mut b = srv.book();
        b.pop();
        assert!(Cf::from_book(&b).is_err());
    }

    /// The generator is the first prototype's, copied unchanged: this hash was taken from that crate's output for
    /// the same seed and size.
    #[test]
    fn the_generator_is_the_first_prototypes() {
        let rows = generate(20261219, 91_054);
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        let mut eat = |b: &[u8]| {
            for &x in b {
                h = (h ^ x as u64).wrapping_mul(0x0100_0000_01b3);
            }
        };
        for a in &rows {
            eat(a.name.as_bytes());
            eat(&[1]);
            eat(a.company.as_bytes());
            eat(&[1]);
            eat(a.city.as_bytes());
            eat(&[a.owner, a.stage]);
            eat(&a.value.to_le_bytes());
        }
        assert_eq!(rows.len(), 91_054);
        assert_eq!(h, FIRST_PROTOTYPE_HASH, "generator output changed");
    }

    const FIRST_PROTOTYPE_HASH: u64 = 829_369_213_358_713_106;

    #[test]
    fn a_snapshot_holds_aggregates_not_rows() {
        let srv = Server::new(20261219, 91_054);
        let mut cf = Cf::from_book(&srv.book()).unwrap();
        cf.set_brush(120_000, 260_000);
        let text = cf.snapshot();
        assert!(text.len() < 4_000, "snapshot is {} bytes", text.len());
        let v: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["hist"].as_array().unwrap().len(), BINS * 6);
        assert_eq!(v["city"].as_array().unwrap().len(), 32);
        assert_eq!(v["top"].as_array().unwrap().len(), TOP_K);
        assert_eq!(v["brush"], serde_json::json!([120_000, 260_000]));
        assert_eq!(v["total"], 91_054);
        let again: serde_json::Value = serde_json::from_str(&cf.snapshot()).unwrap();
        assert_eq!(again["pulses"].as_array().unwrap().len(), 0);
        let meta: serde_json::Value = serde_json::from_str(&Cf::meta()).unwrap();
        assert_eq!(meta["cities"].as_array().unwrap().len(), 32);
    }
}
