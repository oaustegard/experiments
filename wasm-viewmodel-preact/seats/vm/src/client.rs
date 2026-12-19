//! The browser's ViewModel. It holds a replica of the ledger that only the server's messages change, the user's
//! filters, and one byte per seat that the canvas reads straight out of WASM memory: no JSON on the map's path.
//! Panels (stats, cart, the selected seat and its offers) come out as JSON snapshots.

use crate::rule::*;
use crate::venue::*;
use serde::{Deserialize, Serialize};

// bits of the per-seat state byte the canvas reads
pub const ST_MASK: u8 = 3; // 0 free, 1 held by another buyer, 2 sold to another buyer, 3 mine
pub const LIT: u8 = 4; // the seat matches every filter, including N together
pub const LOCKED: u8 = 8; // a free seat this buyer cannot take now (presale or access)
pub const PENDING: u8 = 16; // a command of this buyer's is in flight on the seat
pub const BOUGHT: u8 = 32; // mine, and paid for

#[derive(Clone, Debug)]
enum Tok {
    Ring(u8),
    Label(String),
}

fn parse_token(raw: &str) -> Option<Tok> {
    let t = raw.to_lowercase();
    if t.is_empty() {
        return None;
    }
    for (word, ring, min) in [("floor", 0u8, 1usize), ("pit", 0, 2), ("lower", 1, 1), ("club", 2, 1), ("upper", 3, 1)] {
        if t.len() >= min && word.starts_with(&t) {
            return Some(Tok::Ring(ring));
        }
    }
    let s_suffix = t.ends_with('s');
    let body = if s_suffix { &t[..t.len() - 1] } else { &t[..] };
    let body = body.strip_suffix("xx").unwrap_or(body);
    if body.is_empty() || !body.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let prefix = if s_suffix || body.ends_with("00") || t.ends_with("xx") { body.trim_end_matches('0') } else { body };
    if prefix.is_empty() {
        return None;
    }
    Some(Tok::Label(prefix.to_string()))
}

fn tok_matches(t: &Tok, s: &Section) -> bool {
    match t {
        Tok::Ring(r) => s.ring == *r,
        Tok::Label(p) => s.ring > 0 && s.label.starts_with(p.as_str()),
    }
}

#[derive(Serialize, Clone)]
pub struct OfferView {
    action: &'static str,
    label: String,
    state: &'static str,
    reason: Option<String>,
}

#[derive(Serialize)]
pub struct SeatView {
    id: u32,
    label: String,
    section: String,
    ring: u8,
    row: String,
    num: u8,
    price: u32,
    tier: u8,
    tier_name: &'static str,
    aisle: bool,
    accessible: bool,
    status: &'static str,
    ver: u32,
    x: f32,
    y: f32,
    block: Vec<u32>,
    offers: Vec<OfferView>,
}

#[derive(Serialize, Clone)]
struct Intent {
    id: String,
    action: &'static str,
    label: String,
    status: &'static str,
    reason: Option<String>,
    detail: Option<String>,
    seat: u32,
    seen: u32,
    seats: Vec<u32>,
}

#[derive(Serialize, Clone)]
struct Event {
    seq: u32,
    kind: &'static str,
    text: String,
    seat: i64,
}

#[derive(Default, Deserialize, Serialize, Clone)]
pub struct ServerStats {
    #[serde(default)]
    pub now: u32,
    #[serde(default)]
    pub active: u32,
    #[serde(default)]
    pub commits: u64,
    #[serde(default)]
    pub refused: u64,
    #[serde(default)]
    pub commits_s: u32,
    #[serde(default)]
    pub wave: String,
    #[serde(default)]
    pub wave_n: u32,
}

#[derive(Deserialize)]
struct SeatRec {
    i: u32,
    s: u8,
    w: u32,
    v: u32,
    #[serde(default)]
    u: u32,
}

#[derive(Deserialize)]
struct Reply {
    kind: String,
    intent: String,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    stale: bool,
    #[serde(default)]
    seats: Vec<SeatRec>,
}

pub struct Client {
    pub v: Venue,
    pub me: Buyer,
    pub now: u32,
    pub max_price: u32,
    text: String,
    toks: Vec<(String, Option<Tok>)>,
    pub aisle: bool,
    pub access_only: bool,
    pub n: u8,
    sec_ok: Vec<bool>,
    static_ok: Vec<bool>,
    pub state: Vec<u8>,
    pub heat: Vec<u8>,
    hot: Vec<u32>,
    pub lit: u32,
    lit_min: u32,
    lit_max: u32,
    dirty_static: bool,
    dirty_dyn: bool,
    held: Vec<(u32, u32)>,
    bought: Vec<u32>,
    pub sel: Option<u32>,
    intents: Vec<Intent>,
    next_intent: u32,
    events: Vec<Event>,
    seq: u32,
    pub server: ServerStats,
}

impl Client {
    pub fn new() -> Client {
        Client::with_venue(Venue::arena())
    }

    pub fn with_venue(v: Venue) -> Client {
        let n = v.n;
        let ns = v.secs.len();
        let mut c = Client {
            v,
            me: Buyer { id: ME, group: Group::Fan, access: false },
            now: 0,
            max_price: 300,
            text: String::new(),
            toks: Vec::new(),
            aisle: false,
            access_only: false,
            n: 2,
            sec_ok: vec![true; ns],
            static_ok: vec![true; n],
            state: vec![0; n],
            heat: vec![0; n],
            hot: Vec::new(),
            lit: 0,
            lit_min: 0,
            lit_max: 0,
            dirty_static: true,
            dirty_dyn: true,
            held: Vec::new(),
            bought: Vec::new(),
            sel: None,
            intents: Vec::new(),
            next_intent: 1,
            events: Vec::new(),
            seq: 0,
            server: ServerStats::default(),
        };
        c.refresh();
        c
    }

    /// Back to an empty ledger: a new drop.
    pub fn reset(&mut self) {
        self.v.clear_ledger();
        self.held.clear();
        self.bought.clear();
        self.intents.clear();
        self.hot.clear();
        self.heat.iter_mut().for_each(|h| *h = 0);
        self.sel = None;
        self.dirty_dyn = true;
        self.event("info", "A new drop starts: the arena is open again".into(), -1);
    }

    // ---------------------------------------------------------------- user intent that stays local

    pub fn set_text(&mut self, t: &str) {
        if t == self.text {
            return;
        }
        self.text = t.to_string();
        self.toks = t
            .split(|c: char| c.is_whitespace() || c == ',' || c == ';')
            .filter(|s| !s.is_empty())
            .map(|s| (s.to_string(), parse_token(s)))
            .collect();
        self.dirty_static = true;
    }
    pub fn set_max_price(&mut self, p: u32) {
        if p != self.max_price {
            self.max_price = p;
            self.dirty_static = true;
        }
    }
    pub fn set_aisle(&mut self, on: bool) {
        if on != self.aisle {
            self.aisle = on;
            self.dirty_dyn = true;
        }
    }
    pub fn set_access_only(&mut self, on: bool) {
        if on != self.access_only {
            self.access_only = on;
            self.dirty_static = true;
        }
    }
    pub fn set_n(&mut self, n: u8) {
        let n = n.clamp(1, LIMIT);
        if n != self.n {
            self.n = n;
            self.dirty_dyn = true;
        }
    }
    pub fn set_group(&mut self, fan: bool, access: bool) {
        let g = if fan { Group::Fan } else { Group::Public };
        if g != self.me.group || access != self.me.access {
            self.me.group = g;
            self.me.access = access;
            self.dirty_dyn = true;
        }
    }
    pub fn set_now(&mut self, now: u32) {
        let crossed = self.now < OPEN_MS && now >= OPEN_MS;
        self.now = now;
        if crossed {
            self.dirty_dyn = true;
        }
    }
    pub fn select(&mut self, id: i64) {
        self.sel = if id >= 0 && (id as usize) < self.v.n { Some(id as u32) } else { None };
    }

    // ---------------------------------------------------------------- the byte array the canvas reads

    /// Brings the state bytes up to date. Returns whether anything was recomputed.
    pub fn refresh(&mut self) -> bool {
        if !self.dirty_static && !self.dirty_dyn {
            return false;
        }
        if self.dirty_static {
            self.recompute_static();
        }
        self.recompute_state();
        self.dirty_static = false;
        self.dirty_dyn = false;
        true
    }

    fn recompute_static(&mut self) {
        let any_tok = self.toks.iter().any(|t| t.1.is_some());
        let blank = self.toks.is_empty();
        for (si, s) in self.v.secs.iter().enumerate() {
            self.sec_ok[si] = blank || (any_tok && self.toks.iter().any(|(_, t)| t.as_ref().is_some_and(|t| tok_matches(t, s))));
        }
        let v = &self.v;
        for i in 0..v.n {
            self.static_ok[i] = self.sec_ok[v.sec[i] as usize]
                && (v.price[i] as u32) <= self.max_price
                && (!self.access_only || v.flags[i] & ACCESS != 0);
        }
    }

    fn recompute_state(&mut self) {
        let v = &self.v;
        let me = self.me;
        let open: [bool; 5] = std::array::from_fn(|t| tier_open(me.group, t as u8, self.now));
        for i in 0..v.n {
            let st = match v.status[i] {
                FREE => {
                    let locked = !open[v.tier[i] as usize] || (v.flags[i] & ACCESS != 0 && !me.access);
                    if locked { LOCKED } else { 0 }
                }
                HELD => {
                    if v.who[i] == ME { 3 } else { 1 }
                }
                _ => {
                    if v.who[i] == ME { 3 | BOUGHT } else { 2 }
                }
            };
            self.state[i] = st;
        }
        for it in &self.intents {
            if it.status == "sending" {
                for &s in &it.seats {
                    self.state[s as usize] |= PENDING;
                }
            }
        }
        let n = self.n as usize;
        // an accessible seat cannot sit in a block without an access code, so it breaks the run
        let elig = |i: usize| v.status[i] == FREE && self.static_ok[i] && (me.access || v.flags[i] & ACCESS == 0);
        for &(a, e) in v.rows.iter() {
            let (a, e) = (a as usize, e as usize);
            let mut i = a;
            while i < e {
                if !elig(i) {
                    i += 1;
                    continue;
                }
                let s = i;
                while i < e && elig(i) {
                    i += 1;
                }
                if i - s < n {
                    continue;
                }
                if !self.aisle {
                    for k in s..i {
                        self.state[k] |= LIT;
                    }
                } else {
                    // a block counts when it takes an aisle seat
                    for p in s..i {
                        if v.flags[p] & AISLE != 0 {
                            let lo = (p + 1).saturating_sub(n).max(s);
                            let hi = p.min(i - n);
                            if lo <= hi {
                                for k in lo..hi + n {
                                    self.state[k] |= LIT;
                                }
                            }
                        }
                    }
                }
            }
        }
        let (mut lit, mut lo, mut hi) = (0u32, u32::MAX, 0u32);
        for i in 0..v.n {
            // accessible seats the buyer cannot take still light up when they match, shown as locked
            if !me.access && v.flags[i] & ACCESS != 0 && v.status[i] == FREE && self.static_ok[i] && (!self.aisle || v.flags[i] & AISLE != 0) {
                self.state[i] |= LIT;
            }
            if self.state[i] & LIT != 0 {
                lit += 1;
                let p = v.price[i] as u32;
                lo = lo.min(p);
                hi = hi.max(p);
            }
        }
        self.lit = lit;
        self.lit_min = if lit == 0 { 0 } else { lo };
        self.lit_max = hi;
    }

    /// Decays the flash of recently changed seats.
    pub fn tick(&mut self, dt_ms: u32) {
        if self.hot.is_empty() {
            return;
        }
        let d = ((dt_ms as f32) * 0.2).max(1.0) as u8;
        let heat = &mut self.heat;
        self.hot.retain(|&i| {
            let h = heat[i as usize].saturating_sub(d);
            heat[i as usize] = h;
            h > 0
        });
    }

    fn touch(&mut self, i: usize) {
        if self.heat[i] == 0 {
            self.hot.push(i as u32);
        }
        self.heat[i] = 255;
    }

    // ---------------------------------------------------------------- what the server says

    fn apply_state(&mut self, i: usize, st: u8, who: u32, ver: u32, until: u32) {
        if i >= self.v.n || ver < self.v.ver[i] {
            return;
        }
        let (os, ow) = (self.v.status[i], self.v.who[i]);
        let changed = self.v.set(i, st, who, ver);
        if changed {
            self.touch(i);
            self.dirty_dyn = true;
            if os == HELD && ow == ME {
                self.held.retain(|h| h.0 != i as u32);
            }
            if os == SOLD && ow == ME {
                self.bought.retain(|&b| b != i as u32);
            }
            if st == HELD && who == ME {
                self.held.push((i as u32, until));
            }
            if st == SOLD && who == ME {
                self.bought.push(i as u32);
            }
        } else if st == HELD && who == ME && until > 0 {
            if let Some(h) = self.held.iter_mut().find(|h| h.0 == i as u32) {
                h.1 = until;
            }
        }
    }

    /// Binary deltas from the server: 16-byte records of seat, version, buyer (u32 each), status (u8) and padding.
    pub fn apply_deltas(&mut self, b: &[u8]) -> u32 {
        let mut n = 0;
        for r in b.chunks_exact(16) {
            let seat = u32::from_le_bytes([r[0], r[1], r[2], r[3]]);
            let ver = u32::from_le_bytes([r[4], r[5], r[6], r[7]]);
            let who = u32::from_le_bytes([r[8], r[9], r[10], r[11]]);
            self.apply_state(seat as usize, r[12], who, ver, 0);
            n += 1;
        }
        n
    }

    pub fn apply_server(&mut self, json: &str) -> bool {
        match serde_json::from_str::<ServerStats>(json) {
            Ok(s) => {
                self.server = s;
                true
            }
            Err(_) => false,
        }
    }

    fn event(&mut self, kind: &'static str, text: String, seat: i64) {
        self.seq += 1;
        self.events.push(Event { seq: self.seq, kind, text, seat });
        if self.events.len() > 12 {
            self.events.remove(0);
        }
    }

    /// The server's answer to one of this buyer's commands. Returns 1 confirmed, 0 refused, -1 unreadable.
    pub fn apply_reply(&mut self, json: &str) -> i32 {
        let r: Reply = match serde_json::from_str(json) {
            Ok(r) => r,
            Err(_) => return -1,
        };
        for s in &r.seats {
            self.apply_state(s.i as usize, s.s, s.w, s.v, s.u);
        }
        let ok = r.kind == "ok";
        let Some(k) = self.intents.iter().position(|t| t.id == r.intent) else { return if ok { 1 } else { 0 } };
        let (label, action, seat, seen, seats) = {
            let t = &self.intents[k];
            (t.label.clone(), t.action, t.seat, t.seen, t.seats.clone())
        };
        let ver_now = r.seats.first().map(|s| s.v).unwrap_or(seen);
        {
            let t = &mut self.intents[k];
            t.status = if ok { "confirmed" } else { "refused" };
            t.reason = r.reason.clone();
            if !ok && r.stale {
                t.detail = Some(format!("you saw v{seen}, the server had v{ver_now}"));
            }
        }
        let total: u32 = seats.iter().map(|&s| self.v.price[s as usize] as u32).sum();
        if ok {
            let text = match action {
                "take" => format!("Holding {} · ${}", label, total),
                "buy" => format!("Bought {} seats · ${} · {}", seats.len(), total, label),
                _ => format!("Released {label}"),
            };
            self.event(if action == "buy" { "bought" } else { "ok" }, text, seat as i64);
        } else {
            let why = r.reason.clone().unwrap_or_else(|| "Refused".into());
            let text = if r.stale { format!("{why} · {label} · you saw v{seen}, the server had v{ver_now}") } else { format!("{why} · {label}") };
            self.event("refused", text, seat as i64);
        }
        self.dirty_dyn = true;
        if ok { 1 } else { 0 }
    }

    // ---------------------------------------------------------------- commands

    fn sending(&self) -> bool {
        self.intents.iter().any(|t| t.status == "sending")
    }

    fn new_intent(&mut self, action: &'static str, label: String, seat: u32, seats: Vec<u32>) -> String {
        let id = format!("i{}", self.next_intent);
        self.next_intent += 1;
        self.intents.push(Intent {
            id: id.clone(),
            action,
            label,
            status: "sending",
            reason: None,
            detail: None,
            seat,
            seen: self.v.ver.get(seat as usize).copied().unwrap_or(0),
            seats,
        });
        if self.intents.len() > 6 {
            self.intents.remove(0);
        }
        self.dirty_dyn = true;
        id
    }

    /// Builds the command for the server when the rule offers it. The ledger does not change here.
    pub fn take(&mut self, seat: u32) -> Option<String> {
        let cmd = Cmd::Take { seat, n: self.n };
        if self.sending() || offer(&self.v, &self.me, &cmd, self.now) != Offer::Enabled {
            return None;
        }
        let (w, len) = plan_take(&self.v, &self.me, seat, self.n, self.now).ok()?;
        let label = self.v.label(w as usize) + &if len > 1 { format!(" (+{})", len - 1) } else { String::new() };
        let id = self.new_intent("take", label, seat, (w..w + len).collect());
        Some(format!("{{\"kind\":\"take\",\"intent\":\"{id}\",\"seat\":{seat},\"n\":{},\"v\":{}}}", self.n, self.v.ver[seat as usize]))
    }

    pub fn release(&mut self, seat: u32) -> Option<String> {
        if self.sending() || offer(&self.v, &self.me, &Cmd::Release { seat }, self.now) != Offer::Enabled {
            return None;
        }
        let label = self.v.label(seat as usize);
        let id = self.new_intent("release", label, seat, vec![seat]);
        Some(format!("{{\"kind\":\"release\",\"intent\":\"{id}\",\"seat\":{seat},\"v\":{}}}", self.v.ver[seat as usize]))
    }

    pub fn buy(&mut self) -> Option<String> {
        let seats: Vec<u32> = self.held.iter().map(|h| h.0).collect();
        if self.sending() || offer(&self.v, &self.me, &Cmd::Buy { seats: seats.clone() }, self.now) != Offer::Enabled {
            return None;
        }
        let label = seats.iter().map(|&s| self.v.label(s as usize)).collect::<Vec<_>>().join(" | ");
        let first = seats[0];
        let list = seats.iter().map(|s| s.to_string()).collect::<Vec<_>>().join(",");
        let id = self.new_intent("buy", label, first, seats);
        Some(format!("{{\"kind\":\"buy\",\"intent\":\"{id}\",\"seat\":{first},\"seats\":[{list}],\"v\":{}}}", self.v.ver[first as usize]))
    }

    /// The best seat that is lit and open to this buyer: lowest tier, then nearest the stage's centre line.
    pub fn best(&self) -> Option<u32> {
        let mut best: Option<(f32, u32)> = None;
        for i in 0..self.v.n {
            let s = self.state[i];
            if s & LIT == 0 || s & LOCKED != 0 || s & ST_MASK != 0 {
                continue;
            }
            let (dx, dy) = (self.v.x[i], self.v.y[i] + 50.0);
            let score = self.v.tier[i] as f32 * 100_000.0 + dx * dx + dy * dy;
            if best.is_none_or(|b| score < b.0) && offer(&self.v, &self.me, &Cmd::Take { seat: i as u32, n: self.n }, self.now) == Offer::Enabled {
                best = Some((score, i as u32));
            }
        }
        best.map(|b| b.1)
    }

    // ---------------------------------------------------------------- JSON for the panels

    fn status_name(&self, i: usize) -> &'static str {
        match self.v.status[i] {
            FREE => "free",
            HELD => {
                if self.v.who[i] == ME { "cart" } else { "held" }
            }
            _ => {
                if self.v.who[i] == ME { "bought" } else { "sold" }
            }
        }
    }

    fn offer_view(action: &'static str, label: String, o: Offer) -> OfferView {
        match o {
            Offer::Enabled => OfferView { action, label, state: "enabled", reason: None },
            Offer::Disabled(r) => OfferView { action, label, state: "disabled", reason: Some(r) },
            Offer::Hidden => OfferView { action, label, state: "hidden", reason: None },
        }
    }

    pub fn inspect(&self, id: u32) -> Option<SeatView> {
        let i = id as usize;
        if i >= self.v.n {
            return None;
        }
        let v = &self.v;
        let sec = &v.secs[v.sec[i] as usize];
        let mut offers = Vec::new();
        let take = Cmd::Take { seat: id, n: self.n };
        let o = offer(v, &self.me, &take, self.now);
        let block = plan_take(v, &self.me, id, self.n, self.now).ok();
        let (w, len) = block.unwrap_or((id, 1));
        let total: u32 = (w..w + len).map(|s| v.price[s as usize] as u32).sum();
        let label = if self.n == 1 { format!("Add seat · ${total}") } else { format!("Add {} together · ${total}", self.n) };
        let mut ov = Self::offer_view("take", label, o);
        if ov.state == "enabled" && self.sending() {
            ov.state = "disabled";
            ov.reason = Some("Waiting for the server's answer".into());
        }
        offers.push(ov);
        let rel = Self::offer_view("release", "Remove from cart".into(), offer(v, &self.me, &Cmd::Release { seat: id }, self.now));
        if rel.state != "hidden" {
            offers.push(rel);
        }
        Some(SeatView {
            id,
            label: v.label(i),
            section: sec.label.clone(),
            ring: sec.ring,
            row: v.row_label(i),
            num: v.num[i],
            price: v.price[i] as u32,
            tier: v.tier[i],
            tier_name: TIER_NAMES[v.tier[i] as usize],
            aisle: v.flags[i] & AISLE != 0,
            accessible: v.flags[i] & ACCESS != 0,
            status: self.status_name(i),
            ver: v.ver[i],
            x: v.x[i],
            y: v.y[i],
            block: if block.is_some() { (w..w + len).collect() } else { Vec::new() },
            offers,
        })
    }

    pub fn snapshot(&self) -> String {
        #[derive(Serialize)]
        struct Tokv {
            t: String,
            ok: bool,
        }
        #[derive(Serialize)]
        struct CartSeat {
            id: u32,
            label: String,
            price: u32,
            left_s: i32,
        }
        let v = &self.v;
        let held: Vec<CartSeat> = self
            .held
            .iter()
            .map(|&(s, until)| CartSeat {
                id: s,
                label: v.label(s as usize),
                price: v.price[s as usize] as u32,
                left_s: if until > self.now { ((until - self.now) / 1000) as i32 } else { 0 },
            })
            .collect();
        let bought: Vec<CartSeat> = self
            .bought
            .iter()
            .map(|&s| CartSeat { id: s, label: v.label(s as usize), price: v.price[s as usize] as u32, left_s: 0 })
            .collect();
        let held_ids: Vec<u32> = self.held.iter().map(|h| h.0).collect();
        let mut buy = Self::offer_view("buy", format!("Buy {} seat{} · ${}", held.len(), if held.len() == 1 { "" } else { "s" }, held.iter().map(|h| h.price).sum::<u32>()), offer(v, &self.me, &Cmd::Buy { seats: held_ids }, self.now));
        if buy.state == "enabled" && self.sending() {
            buy.state = "disabled";
            buy.reason = Some("Waiting for the server's answer".into());
        }
        let secs = self
            .toks
            .iter()
            .map(|(t, k)| Tokv { t: t.clone(), ok: k.as_ref().is_some_and(|k| v.secs.iter().any(|s| tok_matches(k, s))) })
            .collect::<Vec<_>>();
        let sold = v.counts[SOLD as usize];
        let clock_s = CLOCK0_S + self.now / 1000;
        let snap = serde_json::json!({
            "t": self.now,
            "clock": format!("{:02}:{:02}:{:02}", clock_s / 3600, clock_s / 60 % 60, clock_s % 60),
            "open": self.now >= OPEN_MS,
            "opens_in": if self.now >= OPEN_MS { 0 } else { (OPEN_MS - self.now).div_ceil(1000) },
            "n": v.n,
            "stats": {
                "free": v.counts[FREE as usize], "held": v.counts[HELD as usize], "sold": sold,
                "sold_pct": sold as f64 * 100.0 / v.n as f64,
                "active": self.server.active, "commits_s": self.server.commits_s,
                "commits": self.server.commits, "refused": self.server.refused,
                "wave": self.server.wave, "wave_n": self.server.wave_n,
            },
            "group": if self.me.group == Group::Fan { "fan" } else { "public" },
            "access": self.me.access,
            "filter": {
                "max_price": self.max_price, "text": self.text, "tokens": secs, "aisle": self.aisle,
                "access": self.access_only, "n": self.n,
                "lit": self.lit, "lit_min": self.lit_min, "lit_max": self.lit_max,
            },
            "cart": {
                "held": held, "bought": bought, "owned": v.owned(ME), "limit": LIMIT,
                "total": self.held.iter().map(|h| v.price[h.0 as usize] as u32).sum::<u32>(),
                "buy": buy,
            },
            "sel": self.sel.and_then(|s| self.inspect(s)),
            "intents": self.intents.iter().rev().take(4).collect::<Vec<_>>(),
            "events": self.events.iter().rev().take(8).collect::<Vec<_>>(),
        });
        snap.to_string()
    }

    pub fn layout(&self) -> String {
        let v = &self.v;
        serde_json::json!({
            "n": v.n,
            "bounds": v.bounds,
            "stage": STAGE,
            "tiers": TIER_NAMES,
            "rings": RING_NAMES,
            "sections": v.secs.iter().map(|s| serde_json::json!({"l": s.short, "r": s.ring, "x": s.cx, "y": s.cy})).collect::<Vec<_>>(),
        })
        .to_string()
    }
}

impl Default for Client {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lit_of(c: &Client) -> Vec<usize> {
        (0..c.v.n).filter(|&i| c.state[i] & LIT != 0).collect()
    }

    #[test]
    fn tokens_parse_rings_and_labels() {
        assert!(matches!(parse_token("200s"), Some(Tok::Label(p)) if p == "2"));
        assert!(matches!(parse_token("2xx"), Some(Tok::Label(p)) if p == "2"));
        assert!(matches!(parse_token("214"), Some(Tok::Label(p)) if p == "214"));
        assert!(matches!(parse_token("21"), Some(Tok::Label(p)) if p == "21"));
        assert!(matches!(parse_token("Floor"), Some(Tok::Ring(0))));
        assert!(matches!(parse_token("flo"), Some(Tok::Ring(0))));
        assert!(matches!(parse_token("upper"), Some(Tok::Ring(3))));
        assert!(parse_token("zzz").is_none());
        assert!(parse_token("s").is_none());
    }

    #[test]
    fn filters_light_the_map() {
        let mut c = Client::new();
        c.set_n(1);
        c.refresh();
        assert_eq!(c.lit as usize, c.v.n, "everything is lit with no filter");
        c.set_text("200s");
        c.refresh();
        let lit = lit_of(&c);
        assert!(lit.len() > 10_000 && lit.iter().all(|&i| c.v.secs[c.v.sec[i] as usize].ring == 2));
        c.set_text("floor");
        c.refresh();
        assert!(lit_of(&c).iter().all(|&i| c.v.secs[c.v.sec[i] as usize].ring == 0));
        c.set_text("");
        c.set_max_price(100);
        c.refresh();
        assert!(lit_of(&c).iter().all(|&i| c.v.price[i] <= 100));
        c.set_max_price(300);
        c.set_aisle(true);
        c.refresh();
        assert!(lit_of(&c).iter().all(|&i| c.v.flags[i] & AISLE != 0), "N=1 with aisle lights aisle seats only");
        c.set_text("zzz");
        c.refresh();
        assert_eq!(c.lit, 0, "text that names nothing lights nothing");
    }

    #[test]
    fn n_together_needs_a_run_in_one_row() {
        let mut c = Client::with_venue(Venue::from_rows(&[(1, &[1, 0, 0, 0, 1]), (1, &[1, 0, 1])]));
        c.set_n(2);
        c.refresh();
        assert_eq!(lit_of(&c), vec![0, 1, 2, 3, 4, 5, 6, 7]);
        c.v.set(2, SOLD, 9, 1);
        c.dirty_dyn = true;
        c.refresh();
        assert_eq!(lit_of(&c), vec![0, 1, 3, 4, 5, 6, 7], "seat 2 sold splits the first row into 2 + 2");
        c.v.set(1, SOLD, 9, 1);
        c.dirty_dyn = true;
        c.refresh();
        assert_eq!(lit_of(&c), vec![3, 4, 5, 6, 7], "a single seat left over is not 2 together");
        c.set_n(3);
        c.refresh();
        assert_eq!(lit_of(&c), vec![5, 6, 7]);
        // aisle: a block of 2 must take an end seat
        c.set_n(2);
        c.set_aisle(true);
        c.v.set(2, FREE, 0, 2);
        c.v.set(1, FREE, 0, 2);
        c.dirty_dyn = true;
        c.refresh();
        assert_eq!(lit_of(&c), vec![0, 1, 3, 4, 5, 6, 7], "first row: windows 0-1 and 3-4 touch an aisle seat");
        c.v.set(0, SOLD, 9, 3);
        c.dirty_dyn = true;
        c.refresh();
        assert_eq!(lit_of(&c), vec![3, 4, 5, 6, 7]);
    }

    #[test]
    fn the_client_changes_a_seat_only_when_the_server_confirms() {
        let mut c = Client::with_venue(Venue::from_rows(&[(1, &[0; 8])]));
        c.set_n(2);
        c.set_now(1000);
        c.refresh();
        let cmd = c.take(3).expect("offered");
        assert!(c.take(5).is_none(), "a second command while one is in flight is refused locally");
        assert_eq!(c.v.status[3], FREE, "no optimistic write");
        c.refresh();
        assert!(c.state[3] & PENDING != 0 && c.state[4] & PENDING != 0, "the block shows as pending");
        // the server answers: refused, someone got seat 4
        let reply = r#"{"kind":"refused","intent":"i1","reason":"Held by another buyer","stale":true,"seats":[{"i":3,"s":0,"w":0,"v":2},{"i":4,"s":1,"w":77,"v":3}]}"#;
        assert_eq!(c.apply_reply(reply), 0);
        c.refresh();
        assert_eq!(c.v.status[4], HELD);
        assert_eq!(c.v.who[4], 77);
        assert_eq!(c.state[4] & ST_MASK, 1);
        assert_eq!(c.state[3] & PENDING, 0);
        let snap: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(snap["intents"][0]["status"], "refused");
        assert!(snap["events"][0]["text"].as_str().unwrap().contains("Held by another buyer"));
        assert!(cmd.contains("\"kind\":\"take\""));
        // a stale delta never rolls a seat back
        let old = [4u32.to_le_bytes(), 1u32.to_le_bytes(), 0u32.to_le_bytes(), [0, 0, 0, 0]].concat();
        c.apply_deltas(&old);
        assert_eq!(c.v.status[4], HELD);
    }

    #[test]
    fn the_snapshot_carries_stats_cart_and_offers() {
        let mut c = Client::with_venue(Venue::from_rows(&[(1, &[0; 6])]));
        c.set_n(1);
        c.set_now(500);
        c.apply_deltas(&[[1u32.to_le_bytes(), 1u32.to_le_bytes(), 0u32.to_le_bytes(), [HELD, 0, 0, 0]].concat()].concat());
        c.refresh();
        c.select(1);
        let s: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(s["stats"]["held"], 1);
        assert_eq!(s["sel"]["status"], "cart");
        assert_eq!(s["sel"]["offers"][1]["action"], "release");
        assert_eq!(s["clock"], "19:59:44");
        assert_eq!(s["opens_in"], 16);
    }
}
