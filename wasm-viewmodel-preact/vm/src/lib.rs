//! A CRM ViewModel in Rust, compiled once to WebAssembly and run twice: as the browser's ViewModel on the main
//! thread, and as a stand-in server in a Web Worker. Both instances run the same `offer` and `transition`, so the
//! buttons the view shows and the check the server makes come from one function.
//!
//! The ABI is plain C exports with no wasm-bindgen: JS passes strings in through `alloc`, and every call that
//! answers writes JSON into one output buffer that JS reads with `out_ptr` and the returned length. Each user
//! action crosses the boundary once, as a snapshot of what the view shows (a window of rows, the counts and the
//! selected row's offers), never as a getter per field.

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

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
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

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Action {
    Claim,
    Advance,
    Lose,
    Reopen,
}
pub const ACTIONS: [Action; 4] = [Action::Claim, Action::Advance, Action::Lose, Action::Reopen];

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Rep,
    Manager,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Actor {
    pub user: u8,
    pub role: Role,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Offer {
    Enabled,
    Disabled(String),
    Hidden,
}

/// The one rule. The view calls it to draw buttons; the server calls it (through `transition`) to guard a commit.
pub fn offer(a: &Account, who: Actor, act: Action) -> Offer {
    let closed = a.stage >= WON;
    let manager = who.role == Role::Manager;
    match act {
        Action::Claim => {
            if a.owner != 0 || closed {
                Offer::Hidden
            } else {
                Offer::Enabled
            }
        }
        Action::Advance | Action::Lose => {
            if closed {
                Offer::Hidden
            } else if a.owner == 0 {
                Offer::Disabled("Unassigned: claim it first".into())
            } else if a.owner != who.user && !manager {
                Offer::Disabled(format!("Owned by {}", OWNERS[a.owner as usize]))
            } else {
                Offer::Enabled
            }
        }
        Action::Reopen => {
            if a.stage != LOST {
                Offer::Hidden
            } else if !manager {
                Offer::Disabled("Only a manager can reopen a lost deal".into())
            } else {
                Offer::Enabled
            }
        }
    }
}

pub fn label(a: &Account, act: Action) -> &'static str {
    match act {
        Action::Claim => "Claim",
        Action::Advance => match a.stage {
            0 => "Qualify",
            1 => "Send proposal",
            2 => "Negotiate",
            _ => "Mark won",
        },
        Action::Lose => "Mark lost",
        Action::Reopen => "Reopen",
    }
}

pub fn transition(a: &Account, who: Actor, act: Action) -> Result<Account, String> {
    match offer(a, who, act) {
        Offer::Enabled => {}
        Offer::Disabled(reason) => return Err(reason),
        Offer::Hidden => return Err(format!("{} is not available for this account", label(a, act))),
    }
    let mut next = a.clone();
    next.version += 1;
    match act {
        Action::Claim => next.owner = who.user,
        Action::Advance => next.stage = (a.stage + 1).min(WON),
        Action::Lose => next.stage = LOST,
        Action::Reopen => next.stage = 0,
    }
    Ok(next)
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

// ---------------------------------------------------------------- the browser's ViewModel

#[derive(Clone, Debug, PartialEq)]
enum IntentStatus {
    Sending,
    Confirmed,
    Refused(String),
}

struct Intent {
    id: String,
    row: u32,
    label: &'static str,
    status: IntentStatus,
}

pub struct Client {
    rows: Vec<Account>,
    hay: Vec<String>,
    // The same haystacks laid end to end, separated by \x02, with each row's start offset: one buffer to scan.
    hay_all: Vec<u8>,
    hay_start: Vec<u32>,
    strategy: u32,
    by_value: Vec<u32>,
    by_name: Vec<u32>,
    query: String,
    stage: i32,
    sort: u32,
    offset: usize,
    window: usize,
    selected: Option<u32>,
    actor: Actor,
    matched: Vec<u32>,
    counts: [u32; 6],
    query_matched: u32,
    dirty: bool,
    intents: Vec<Intent>,
    deltas: u32,
}

#[derive(Serialize)]
struct RowView<'a> {
    id: u32,
    name: &'a str,
    company: &'a str,
    city: &'a str,
    owner: &'static str,
    stage: &'static str,
    stage_i: u8,
    value: u32,
    version: u32,
    pending: bool,
}

#[derive(Serialize)]
struct OfferView {
    action: Action,
    label: &'static str,
    state: &'static str,
    reason: Option<String>,
}

#[derive(Serialize)]
struct Detail<'a> {
    row: RowView<'a>,
    offers: Vec<OfferView>,
}

#[derive(Serialize)]
struct IntentView<'a> {
    id: &'a str,
    row: u32,
    label: &'static str,
    status: &'static str,
    reason: Option<&'a str>,
}

#[derive(Serialize)]
struct Snapshot<'a> {
    total: usize,
    query_matched: u32,
    matched: usize,
    counts: [u32; 6],
    stage: i32,
    sort: u32,
    offset: usize,
    rows: Vec<RowView<'a>>,
    selected: Option<Detail<'a>>,
    intents: Vec<IntentView<'a>>,
    role: Role,
    user: &'static str,
    deltas: u32,
}

/// What the server sends back: a confirmed row (from a command or from someone else's edit) or a refusal.
#[derive(Serialize, Deserialize)]
pub struct Reply {
    pub kind: String,
    pub intent: Option<String>,
    pub row: Option<Account>,
    pub reason: Option<String>,
    pub by: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Command {
    pub intent: String,
    pub id: u32,
    pub version: u32,
    pub action: Action,
    pub actor: Actor,
}

type WireRow = (u32, String, String, String, u8, u8, u32, u32);

impl Client {
    pub fn from_rows(rows: Vec<Account>) -> Client {
        let hay: Vec<String> = rows
            .iter()
            .map(|a| format!("{}\u{1}{}\u{1}{}", a.name, a.company, a.city).to_lowercase())
            .collect();
        let mut hay_all = Vec::with_capacity(hay.iter().map(|h| h.len() + 1).sum());
        let mut hay_start = Vec::with_capacity(hay.len() + 1);
        for h in &hay {
            hay_start.push(hay_all.len() as u32);
            hay_all.extend_from_slice(h.as_bytes());
            hay_all.push(2);
        }
        hay_start.push(hay_all.len() as u32);
        let mut by_value: Vec<u32> = (0..rows.len() as u32).collect();
        by_value.sort_by(|&x, &y| rows[y as usize].value.cmp(&rows[x as usize].value).then(x.cmp(&y)));
        let mut by_name: Vec<u32> = (0..rows.len() as u32).collect();
        by_name.sort_by(|&x, &y| rows[x as usize].name.cmp(&rows[y as usize].name).then(x.cmp(&y)));
        Client {
            rows,
            hay,
            hay_all,
            hay_start,
            strategy: 2,
            by_value,
            by_name,
            query: String::new(),
            stage: -1,
            sort: 0,
            offset: 0,
            window: 40,
            selected: None,
            actor: Actor { user: 1, role: Role::Rep },
            matched: Vec::new(),
            counts: [0; 6],
            query_matched: 0,
            dirty: true,
            intents: Vec::new(),
            deltas: 0,
        }
    }

    pub fn from_book(json: &str) -> Result<Client, String> {
        let wire: Vec<WireRow> = serde_json::from_str(json).map_err(|e| e.to_string())?;
        let rows = wire
            .into_iter()
            .map(|(id, name, company, city, owner, stage, value, version)| Account {
                id,
                name,
                company,
                city,
                owner,
                stage,
                value,
                version,
            })
            .collect();
        Ok(Client::from_rows(rows))
    }

    /// Search, stage filter and both sort orders in one pass: the sort is a precomputed permutation, so a query
    /// is a filter over it and never sorts. Terms are ANDed substrings of name, company and city.
    ///
    /// Three ways to test a row, picked by `strategy`, so they can be timed against each other in one build:
    /// 0 `str::contains` per row, 1 a prebuilt `memchr` Finder per row, 2 one Finder pass over `hay_all` that
    /// marks matching rows in a bitset before the permutation is walked.
    fn recompute(&mut self) {
        let q = self.query.to_lowercase();
        let terms: Vec<&str> = q.split_whitespace().collect();
        let mask = if terms.is_empty() || self.strategy != 2 { None } else { Some(self.scan(&terms)) };
        let finders: Vec<Finder> = terms.iter().map(|t| Finder::new(t.as_bytes())).collect();
        let perm = if self.sort == 0 { &self.by_value } else { &self.by_name };
        self.matched.clear();
        self.counts = [0; 6];
        let mut qm = 0;
        for &i in perm {
            let hit = match (&mask, self.strategy) {
                (Some(bits), _) => bits[i as usize >> 6] >> (i & 63) & 1 == 1,
                (None, 0) => {
                    let h = &self.hay[i as usize];
                    terms.iter().all(|t| h.contains(t))
                }
                (None, _) => {
                    let h = self.hay[i as usize].as_bytes();
                    finders.iter().all(|f| f.find(h).is_some())
                }
            };
            if hit {
                qm += 1;
                let s = self.rows[i as usize].stage;
                self.counts[s as usize] += 1;
                if self.stage < 0 || s as i32 == self.stage {
                    self.matched.push(i);
                }
            }
        }
        self.query_matched = qm;
        self.offset = self.offset.min(self.matched.len().saturating_sub(1));
        self.dirty = false;
    }

    /// Strategy 2: for each term, find its next occurrence in the one buffer, mark that row, and resume the search
    /// at the next row's start. Rows only advance, so locating a hit's row is a forward walk, not a search.
    fn scan(&self, terms: &[&str]) -> Vec<u64> {
        let n = self.rows.len();
        let words = n.div_ceil(64);
        let mut all = vec![u64::MAX; words];
        for t in terms {
            let f = Finder::new(t.as_bytes());
            let mut bits = vec![0u64; words];
            let (mut from, mut row) = (0usize, 0usize);
            while let Some(p) = f.find(&self.hay_all[from..]) {
                let at = from + p;
                while self.hay_start[row + 1] as usize <= at {
                    row += 1;
                }
                bits[row >> 6] |= 1 << (row & 63);
                from = self.hay_start[row + 1] as usize;
                if from >= self.hay_all.len() {
                    break;
                }
            }
            for (a, b) in all.iter_mut().zip(bits) {
                *a &= b;
            }
        }
        all
    }

    fn sending(&self, row: u32) -> bool {
        self.intents.iter().any(|t| t.row == row && t.status == IntentStatus::Sending)
    }

    fn row_view(&self, i: u32) -> RowView<'_> {
        let a = &self.rows[i as usize];
        RowView {
            id: a.id,
            name: &a.name,
            company: &a.company,
            city: &a.city,
            owner: OWNERS[a.owner as usize],
            stage: STAGES[a.stage as usize],
            stage_i: a.stage,
            value: a.value,
            version: a.version,
            pending: self.sending(a.id),
        }
    }

    pub fn snapshot(&mut self) -> String {
        if self.dirty {
            self.recompute();
        }
        let end = (self.offset + self.window).min(self.matched.len());
        let rows = self.matched[self.offset..end].iter().map(|&i| self.row_view(i)).collect();
        let selected = self.selected.map(|id| {
            let a = &self.rows[id as usize];
            let waiting = self.sending(id);
            let offers = ACTIONS
                .iter()
                .filter_map(|&act| {
                    let (state, reason) = match offer(a, self.actor, act) {
                        Offer::Hidden => return None,
                        _ if waiting => ("disabled", Some("Waiting for the server".to_string())),
                        Offer::Enabled => ("enabled", None),
                        Offer::Disabled(r) => ("disabled", Some(r)),
                    };
                    Some(OfferView { action: act, label: label(a, act), state, reason })
                })
                .collect();
            Detail { row: self.row_view(id), offers }
        });
        let intents = self
            .intents
            .iter()
            .rev()
            .take(6)
            .map(|t| IntentView {
                id: &t.id,
                row: t.row,
                label: t.label,
                status: match t.status {
                    IntentStatus::Sending => "sending",
                    IntentStatus::Confirmed => "confirmed",
                    IntentStatus::Refused(_) => "refused",
                },
                reason: match &t.status {
                    IntentStatus::Refused(r) => Some(r.as_str()),
                    _ => None,
                },
            })
            .collect();
        let snap = Snapshot {
            total: self.rows.len(),
            query_matched: self.query_matched,
            matched: self.matched.len(),
            counts: self.counts,
            stage: self.stage,
            sort: self.sort,
            offset: self.offset,
            rows,
            selected,
            intents,
            role: self.actor.role,
            user: OWNERS[self.actor.user as usize],
            deltas: self.deltas,
        };
        serde_json::to_string(&snap).unwrap_or_default()
    }

    pub fn set_query(&mut self, q: &str) {
        self.query = q.to_string();
        self.offset = 0;
        self.dirty = true;
    }
    pub fn set_stage(&mut self, s: i32) {
        self.stage = s;
        self.offset = 0;
        self.dirty = true;
    }
    pub fn set_sort(&mut self, s: u32) {
        self.sort = s;
        self.offset = 0;
        self.dirty = true;
    }
    pub fn set_offset(&mut self, o: usize) {
        self.offset = o;
    }
    pub fn set_window(&mut self, w: usize) {
        self.window = w.clamp(1, 500);
    }
    pub fn select(&mut self, id: i64) {
        self.selected = if id >= 0 && (id as usize) < self.rows.len() { Some(id as u32) } else { None };
    }
    /// What the model's parts weigh, by capacity: the rows, the per-row haystacks (strategies 0 and 1), the
    /// one-buffer haystack (strategy 2) and the two sort permutations. Allocator overhead is not included.
    pub fn weigh(&self) -> String {
        let s = |x: &String| x.capacity();
        let rows = self.rows.capacity() * std::mem::size_of::<Account>()
            + self.rows.iter().map(|a| s(&a.name) + s(&a.company) + s(&a.city)).sum::<usize>();
        let hay = self.hay.capacity() * std::mem::size_of::<String>() + self.hay.iter().map(s).sum::<usize>();
        let hay_all = self.hay_all.capacity() + self.hay_start.capacity() * 4;
        let perms = (self.by_value.capacity() + self.by_name.capacity() + self.matched.capacity()) * 4;
        format!(
            r#"{{"rows":{rows},"account_struct":{},"hay":{hay},"hay_all":{hay_all},"perms":{perms}}}"#,
            std::mem::size_of::<Account>()
        )
    }

    pub fn set_strategy(&mut self, k: u32) {
        self.strategy = k.min(2);
        self.dirty = true;
    }
    pub fn set_role(&mut self, manager: bool) {
        self.actor.role = if manager { Role::Manager } else { Role::Rep };
    }

    /// Journal an intent and return the command to send. Nothing in the model changes until the server answers.
    pub fn dispatch(&mut self, act: Action, intent: &str) -> Option<String> {
        let id = self.selected?;
        let a = &self.rows[id as usize];
        if self.sending(id) || offer(a, self.actor, act) != Offer::Enabled {
            return None;
        }
        let cmd = Command { intent: intent.to_string(), id, version: a.version, action: act, actor: self.actor };
        self.intents.push(Intent { id: intent.to_string(), row: id, label: label(a, act), status: IntentStatus::Sending });
        serde_json::to_string(&cmd).ok()
    }

    /// Apply what the server sent. Confirmed state enters the model only here.
    pub fn apply(&mut self, json: &str) -> Result<(), String> {
        let reply: Reply = serde_json::from_str(json).map_err(|e| e.to_string())?;
        if let Some(row) = reply.row {
            let i = row.id as usize;
            if i < self.rows.len() && row.version >= self.rows[i].version {
                self.rows[i] = row;
                self.deltas += 1;
                self.dirty = true;
            }
        }
        if let Some(id) = reply.intent {
            if let Some(t) = self.intents.iter_mut().find(|t| t.id == id) {
                t.status = if reply.kind == "refused" {
                    IntentStatus::Refused(reply.reason.unwrap_or_default())
                } else {
                    IntentStatus::Confirmed
                };
            }
        }
        Ok(())
    }
}

// ---------------------------------------------------------------- the stand-in server

pub struct Server {
    rows: Vec<Account>,
    rng: Rng,
}

impl Server {
    pub fn new(seed: u64, n: u32) -> Server {
        Server { rows: generate(seed, n), rng: Rng(seed.wrapping_mul(31) | 1) }
    }

    pub fn book(&self) -> String {
        let wire: Vec<(u32, &str, &str, &str, u8, u8, u32, u32)> = self
            .rows
            .iter()
            .map(|a| (a.id, a.name.as_str(), a.company.as_str(), a.city.as_str(), a.owner, a.stage, a.value, a.version))
            .collect();
        serde_json::to_string(&wire).unwrap_or_default()
    }

    /// The authoritative check: the command's version must be current, then the same `transition` the view's
    /// offers came from decides.
    pub fn handle(&mut self, json: &str) -> Reply {
        let cmd: Command = match serde_json::from_str(json) {
            Ok(c) => c,
            Err(e) => return Reply { kind: "refused".into(), intent: None, row: None, reason: Some(e.to_string()), by: None },
        };
        let Some(cur) = self.rows.get(cmd.id as usize) else {
            return Reply { kind: "refused".into(), intent: Some(cmd.intent), row: None, reason: Some("No such account".into()), by: None };
        };
        if cur.version != cmd.version {
            return Reply {
                kind: "refused".into(),
                intent: Some(cmd.intent),
                row: Some(cur.clone()),
                reason: Some(format!("Changed since you looked (v{} is now v{})", cmd.version, cur.version)),
                by: None,
            };
        }
        match transition(cur, cmd.actor, cmd.action) {
            Ok(next) => {
                self.rows[cmd.id as usize] = next.clone();
                Reply { kind: "delta".into(), intent: Some(cmd.intent), row: Some(next), reason: None, by: None }
            }
            Err(reason) => Reply { kind: "refused".into(), intent: Some(cmd.intent), row: Some(cur.clone()), reason: Some(reason), by: None },
        }
    }

    /// Someone else edits a row: a random other user, acting as a manager, takes the first action open to them.
    pub fn other_user_edit(&mut self, id: Option<u32>) -> Option<Reply> {
        let n = self.rows.len() as u32;
        let id = id.unwrap_or_else(|| self.rng.below(n)) as usize;
        let cur = self.rows.get(id)?.clone();
        let user = 2 + self.rng.below(7) as u8;
        let who = Actor { user, role: Role::Manager };
        let start = self.rng.below(4) as usize;
        for k in 0..4 {
            let act = ACTIONS[(start + k) % 4];
            if let Ok(next) = transition(&cur, who, act) {
                self.rows[id] = next.clone();
                return Some(Reply {
                    kind: "delta".into(),
                    intent: None,
                    row: Some(next),
                    reason: None,
                    by: Some(format!("{} ({})", OWNERS[user as usize], label(&cur, act))),
                });
            }
        }
        None
    }
}

// ---------------------------------------------------------------- C ABI

thread_local! {
    static CLIENT: RefCell<Option<Client>> = const { RefCell::new(None) };
    static SERVER: RefCell<Option<Server>> = const { RefCell::new(None) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn emit(s: String) -> u32 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        *o = s.into_bytes();
        o.len() as u32
    })
}

unsafe fn input<'a>(p: *const u8, len: usize) -> &'a str {
    if len == 0 {
        return "";
    }
    std::str::from_utf8(std::slice::from_raw_parts(p, len)).unwrap_or("")
}

fn with_client<R: Default>(f: impl FnOnce(&mut Client) -> R) -> R {
    CLIENT.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

fn with_server<R: Default>(f: impl FnOnce(&mut Server) -> R) -> R {
    SERVER.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

fn action_of(i: i32) -> Option<Action> {
    ACTIONS.get(usize::try_from(i).ok()?).copied()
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

/// # Safety
/// `p..p+len` must be a live allocation holding UTF-8.
#[no_mangle]
pub unsafe extern "C" fn vm_load(p: *const u8, len: usize) -> i32 {
    match Client::from_book(input(p, len)) {
        Ok(c) => {
            let n = c.rows.len() as i32;
            CLIENT.with(|slot| *slot.borrow_mut() = Some(c));
            n
        }
        Err(e) => {
            emit(e);
            -1
        }
    }
}

/// # Safety
/// As `vm_load`.
#[no_mangle]
pub unsafe extern "C" fn vm_set_query(p: *const u8, len: usize) {
    let q = input(p, len);
    with_client(|c| c.set_query(q));
}

#[no_mangle]
pub extern "C" fn vm_set_stage(s: i32) {
    with_client(|c| c.set_stage(s));
}
#[no_mangle]
pub extern "C" fn vm_set_sort(s: u32) {
    with_client(|c| c.set_sort(s));
}
#[no_mangle]
pub extern "C" fn vm_set_offset(o: u32) {
    with_client(|c| c.set_offset(o as usize));
}
#[no_mangle]
pub extern "C" fn vm_set_window(w: u32) {
    with_client(|c| c.set_window(w as usize));
}
#[no_mangle]
pub extern "C" fn vm_select(id: i32) {
    with_client(|c| c.select(id as i64));
}
#[no_mangle]
pub extern "C" fn vm_set_strategy(k: u32) {
    with_client(|c| c.set_strategy(k));
}
/// Bytes the Rust heap holds now, and the most it has held; WASM memory itself never shrinks below the peak.
#[no_mangle]
pub extern "C" fn vm_heap_live() -> u32 {
    LIVE.load(Ordering::Relaxed) as u32
}
#[no_mangle]
pub extern "C" fn vm_weigh() -> u32 {
    let s = with_client(|c| c.weigh());
    emit(s)
}
#[no_mangle]
pub extern "C" fn vm_heap_peak() -> u32 {
    PEAK.load(Ordering::Relaxed) as u32
}
#[no_mangle]
pub extern "C" fn vm_set_role(manager: i32) {
    with_client(|c| c.set_role(manager != 0));
}

/// Runs the query if anything changed, then serializes the view's state. Returns its length in bytes.
#[no_mangle]
pub extern "C" fn vm_snapshot() -> u32 {
    let s = with_client(|c| c.snapshot());
    emit(s)
}

/// Runs the query now if anything changed, so JS can time it apart from serialization. Returns 1 if it ran.
#[no_mangle]
pub extern "C" fn vm_refresh() -> i32 {
    with_client(|c| {
        if c.dirty {
            c.recompute();
            1
        } else {
            0
        }
    })
}

/// # Safety
/// As `vm_load`. Returns the command's length, or 0 when the offer is not enabled.
#[no_mangle]
pub unsafe extern "C" fn vm_dispatch(action: i32, p: *const u8, len: usize) -> u32 {
    let intent = input(p, len).to_string();
    let Some(act) = action_of(action) else { return 0 };
    match with_client(|c| c.dispatch(act, &intent)) {
        Some(cmd) => emit(cmd),
        None => 0,
    }
}

/// # Safety
/// As `vm_load`. Returns 0 on success, 1 on a parse error.
#[no_mangle]
pub unsafe extern "C" fn vm_apply(p: *const u8, len: usize) -> i32 {
    let json = input(p, len);
    match with_client(|c| Some(c.apply(json))) {
        Some(Ok(())) => 0,
        _ => 1,
    }
}

#[no_mangle]
pub extern "C" fn srv_init(seed_lo: u32, seed_hi: u32, n: u32) -> u32 {
    let seed = (seed_hi as u64) << 32 | seed_lo as u64;
    SERVER.with(|s| *s.borrow_mut() = Some(Server::new(seed, n)));
    n
}

#[no_mangle]
pub extern "C" fn srv_book() -> u32 {
    let s = with_server(|s| s.book());
    emit(s)
}

/// # Safety
/// As `vm_load`.
#[no_mangle]
pub unsafe extern "C" fn srv_handle(p: *const u8, len: usize) -> u32 {
    let json = input(p, len);
    let r = with_server(|s| serde_json::to_string(&s.handle(json)).unwrap_or_default());
    emit(r)
}

/// Someone else edits row `id`, or a random row when `id` is negative. Returns 0 when nothing was open to them.
#[no_mangle]
pub extern "C" fn srv_other(id: i32) -> u32 {
    let target = u32::try_from(id).ok();
    let r = with_server(|s| s.other_user_edit(target).map(|r| serde_json::to_string(&r).unwrap_or_default()));
    match r {
        Some(s) => emit(s),
        None => 0,
    }
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;

    fn acct(owner: u8, stage: u8) -> Account {
        Account { id: 0, name: "A".into(), company: "B".into(), city: "C".into(), owner, stage, value: 1, version: 1 }
    }
    const AVA: Actor = Actor { user: 1, role: Role::Rep };
    const BOSS: Actor = Actor { user: 1, role: Role::Manager };

    #[test]
    fn offers_follow_ownership_and_role() {
        assert_eq!(offer(&acct(1, 0), AVA, Action::Advance), Offer::Enabled);
        assert_eq!(offer(&acct(2, 0), AVA, Action::Advance), Offer::Disabled("Owned by Ben".into()));
        assert_eq!(offer(&acct(2, 0), BOSS, Action::Advance), Offer::Enabled);
        assert_eq!(offer(&acct(0, 0), AVA, Action::Claim), Offer::Enabled);
        assert_eq!(offer(&acct(1, 0), AVA, Action::Claim), Offer::Hidden);
        assert_eq!(offer(&acct(1, LOST), AVA, Action::Reopen), Offer::Disabled("Only a manager can reopen a lost deal".into()));
        assert_eq!(offer(&acct(1, WON), AVA, Action::Lose), Offer::Hidden);
    }

    #[test]
    fn transition_refuses_whatever_offer_refuses() {
        for owner in 0..9 {
            for stage in 0..6 {
                for who in [AVA, BOSS] {
                    for act in ACTIONS {
                        let a = acct(owner, stage);
                        assert_eq!(offer(&a, who, act) == Offer::Enabled, transition(&a, who, act).is_ok());
                    }
                }
            }
        }
    }

    #[test]
    fn server_refuses_a_stale_version_and_client_waits_for_the_server() {
        let mut srv = Server::new(7, 200);
        let mut cli = Client::from_book(&srv.book()).unwrap();
        cli.set_role(true);
        let id = (0..200).find(|&i| offer(&cli.rows[i], cli.actor, Action::Lose) == Offer::Enabled).unwrap() as u32;
        cli.select(id as i64);
        let cmd = cli.dispatch(Action::Lose, "t1").unwrap();
        assert!(cli.dispatch(Action::Lose, "t2").is_none(), "a second click while sending is refused locally");
        assert_ne!(cli.rows[id as usize].stage, LOST, "no optimistic write");
        let other = srv.other_user_edit(Some(id)).unwrap();
        let reply = srv.handle(&cmd);
        assert_eq!(reply.kind, "refused");
        cli.apply(&serde_json::to_string(&other).unwrap()).unwrap();
        cli.apply(&serde_json::to_string(&reply).unwrap()).unwrap();
        assert_eq!(cli.rows[id as usize], srv.rows[id as usize]);
    }

    #[test]
    fn the_three_search_strategies_agree() {
        let srv = Server::new(11, 20_000);
        let mut cli = Client::from_book(&srv.book()).unwrap();
        for q in ["a", "an", "oslo", "ada berg", "zzz", "", "graniteworks", "s\u{1}o", "k"] {
            let mut got = Vec::new();
            for k in 0..3 {
                cli.set_strategy(k);
                cli.set_query(q);
                cli.recompute();
                got.push((cli.query_matched, cli.counts, cli.matched.clone()));
            }
            assert!(got[0] == got[1] && got[1] == got[2], "strategies disagree on {q:?}");
        }
    }

    #[test]
    fn search_counts_and_window() {
        let srv = Server::new(7, 5_000);
        let mut cli = Client::from_book(&srv.book()).unwrap();
        cli.set_query("oslo");
        let snap: serde_json::Value = serde_json::from_str(&cli.snapshot()).unwrap();
        let want = srv.rows.iter().filter(|a| a.city == "Oslo" || a.name.to_lowercase().contains("oslo") || a.company.to_lowercase().contains("oslo")).count();
        assert_eq!(snap["query_matched"].as_u64().unwrap() as usize, want);
        assert_eq!(snap["counts"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).sum::<u64>() as usize, want);
        assert!(snap["rows"].as_array().unwrap().len() <= 40);
    }
}
