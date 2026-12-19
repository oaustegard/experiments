//! The stand-in server, run by the same module inside a Web Worker. It owns the authoritative ledger, runs the
//! crowd of bots through the same `transition` the page's offers come from, and answers the user's commands.
//! Every change leaves as a versioned delta.

use crate::rule::*;
use crate::venue::*;
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, VecDeque};

pub struct Rng(pub u64);

impl Rng {
    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    pub fn below(&mut self, n: u32) -> u32 {
        if n == 0 { 0 } else { (((self.next_u64() >> 32) as u32 as u64 * n as u64) >> 32) as u32 }
    }
    pub fn f(&mut self) -> f32 {
        (self.next_u64() >> 40) as f32 / (1u64 << 24) as f32
    }
    pub fn range(&mut self, lo: u32, hi: u32) -> u32 {
        lo + self.below(hi - lo + 1)
    }
}

#[derive(Clone)]
struct Wave {
    ring: i8,
    sec: i32,
    t0: u32,
    strength: f32,
    tau: f32,
}

impl Wave {
    fn intensity(&self, now: u32) -> f32 {
        if now < self.t0 {
            return 0.0;
        }
        self.strength * (-((now - self.t0) as f32) / self.tau).exp()
    }
}

struct Bot {
    b: Buyer,
    party: u8,
    tries: u8,
    held: Vec<u32>,
    stage: u8,
    ring: i8,
    sec: i32,
}

#[derive(Deserialize)]
struct CmdIn {
    kind: String,
    intent: String,
    #[serde(default)]
    seat: u32,
    #[serde(default)]
    n: u8,
    #[serde(default)]
    seats: Vec<u32>,
    #[serde(default)]
    v: u32,
}

#[derive(Serialize)]
struct SeatRec {
    i: u32,
    s: u8,
    w: u32,
    v: u32,
    u: u32,
}

#[derive(Serialize)]
struct Reply<'a> {
    kind: &'a str,
    action: &'a str,
    intent: &'a str,
    reason: Option<String>,
    stale: bool,
    now: u32,
    seats: Vec<SeatRec>,
}

pub struct Server {
    pub v: Venue,
    pub now: u32,
    rng: Rng,
    pub user: Buyer,
    bots: Vec<Option<Bot>>,
    free_slots: Vec<u32>,
    events: BinaryHeap<Reverse<(u32, u32)>>,
    expiry: BinaryHeap<Reverse<(u32, u32, u32)>>,
    waves: Vec<Wave>,
    wave_label: String,
    pub wave_n: u32,
    next_wave: u32,
    next_bot: u32,
    carry: f32,
    pub active: u32,
    pub commits: u64,
    pub refused: u64,
    hist: VecDeque<(u32, u64)>,
    ring_secs: [(u32, u32); 4],
    pub scale: f32,
}

impl Server {
    pub fn new(seed: u64) -> Server {
        Server::with_venue(Venue::arena(), seed)
    }

    pub fn with_venue(v: Venue, seed: u64) -> Server {
        let mut ring_secs = [(u32::MAX, 0u32); 4];
        for (i, s) in v.secs.iter().enumerate() {
            let r = &mut ring_secs[s.ring as usize];
            r.0 = r.0.min(i as u32);
            r.1 = r.1.max(i as u32 + 1);
        }
        let mut s = Server {
            v,
            now: 0,
            rng: Rng(seed ^ 0xA5A5_1234_5678_9ABC),
            user: Buyer { id: ME, group: Group::Fan, access: false },
            bots: Vec::new(),
            free_slots: Vec::new(),
            events: BinaryHeap::new(),
            expiry: BinaryHeap::new(),
            waves: Vec::new(),
            wave_label: String::new(),
            wave_n: 0,
            next_wave: 0,
            next_bot: 1,
            carry: 0.0,
            active: 0,
            commits: 0,
            refused: 0,
            hist: VecDeque::new(),
            ring_secs,
            scale: 1.0,
        };
        s.plan_wave(0);
        s
    }

    pub fn reset(&mut self, seed: u64) {
        let v = std::mem::take(&mut self.v);
        let user = self.user;
        let scale = self.scale;
        *self = Server::with_venue(v, seed);
        self.v.clear_ledger();
        self.user = user;
        self.scale = scale;
    }

    // ---------------------------------------------------------------- the crowd

    fn plan_wave(&mut self, now: u32) {
        self.wave_n += 1;
        let open = now >= OPEN_MS;
        let (ring, strength, tau): (i8, f32, f32) = if now == 0 {
            (0, 900.0, 1000.0)
        } else if !open {
            (1 + (self.wave_n % 2) as i8, 300.0, 1200.0)
        } else {
            // the wave goes where the free seats are, with a taste for the good ones
            let mut w = [0f32; 4];
            for (r, &(a, e)) in self.ring_secs.iter().enumerate() {
                let (ra, re) = (self.v.secs[a as usize].rows.0, self.v.secs[e as usize - 1].rows.1);
                let first = self.v.rows[ra as usize].0 as usize;
                let last = self.v.rows[re as usize - 1].1 as usize;
                let free = (first..last).filter(|&i| self.v.status[i] == FREE).count() as f32;
                w[r] = free * [1.9, 1.5, 1.1, 0.8][r];
            }
            let total: f32 = w.iter().sum();
            let mut pick = self.rng.f() * total;
            let mut ring = 3;
            for (r, x) in w.iter().enumerate() {
                if pick < *x {
                    ring = r;
                    break;
                }
                pick -= x;
            }
            (ring as i8, 1500.0 + self.rng.f() * 900.0, 1100.0)
        };
        let (a, e) = self.ring_secs[ring as usize];
        let sec = (a + self.rng.below(e - a)) as i32;
        let name = RING_NAMES[ring as usize];
        self.wave_label = if now == 0 {
            "Floor rush".into()
        } else if ring == 0 {
            format!("Wave {} · Floor", self.wave_n)
        } else {
            format!("Wave {} · {} {}", self.wave_n, name, self.v.secs[sec as usize].label)
        };
        self.waves.push(Wave { ring, sec: if ring == 0 { -1 } else { sec }, t0: now, strength, tau });
        if self.waves.len() > 6 {
            self.waves.remove(0);
        }
        self.next_wave = now + if open { 3600 } else { 4800 };
    }

    fn lambda(&self) -> f32 {
        let free = self.v.counts[FREE as usize] as f32 / self.v.n as f32;
        let base = if self.now < OPEN_MS { 70.0 } else { 340.0 * free.powf(0.4) + 30.0 };
        let waves: f32 = self.waves.iter().map(|w| w.intensity(self.now)).sum();
        (base + waves * free.sqrt().max(0.3)) * self.scale
    }

    fn arrive(&mut self) {
        let waves: Vec<f32> = self.waves.iter().map(|w| w.intensity(self.now)).collect();
        let wsum: f32 = waves.iter().sum();
        let base = if self.now < OPEN_MS { 70.0 } else { 330.0 };
        let (ring, sec) = if self.rng.f() * (wsum + base) < wsum {
            let mut pick = self.rng.f() * wsum;
            let mut chosen = 0;
            for (k, w) in waves.iter().enumerate() {
                if pick < *w {
                    chosen = k;
                    break;
                }
                pick -= w;
            }
            (self.waves[chosen].ring, self.waves[chosen].sec)
        } else {
            let weights: [f32; 4] = if self.now < OPEN_MS { [0.40, 0.35, 0.25, 0.0] } else { [0.15, 0.25, 0.3, 0.3] };
            (self.weighted_ring(&weights), -1)
        };
        let ring = if ring < 0 { self.weighted_ring(&[0.15, 0.25, 0.3, 0.3]) } else { ring };
        let thin = (self.v.counts[FREE as usize] as f32) < 0.35 * self.v.n as f32;
        let party = if thin { [1u8, 1, 2, 2, 2, 3, 4][self.rng.below(7) as usize] } else { [1u8, 2, 2, 2, 3, 3, 4][self.rng.below(7) as usize] };
        let fan = self.now < OPEN_MS || self.rng.f() < 0.3;
        let id = self.next_bot;
        self.next_bot += 1;
        let bot = Bot { b: Buyer { id, group: if fan { Group::Fan } else { Group::Public }, access: false }, party, tries: 0, held: Vec::new(), stage: 0, ring, sec };
        let slot = if let Some(s) = self.free_slots.pop() {
            self.bots[s as usize] = Some(bot);
            s
        } else {
            self.bots.push(Some(bot));
            self.bots.len() as u32 - 1
        };
        self.active += 1;
        let due = self.now + self.rng.range(30, 380);
        self.events.push(Reverse((due, slot)));
    }

    fn weighted_ring(&mut self, weights: &[f32; 4]) -> i8 {
        let mut pick = self.rng.f();
        let mut r = 0;
        for (k, w) in weights.iter().enumerate() {
            r = k;
            if pick < *w {
                break;
            }
            pick -= w;
        }
        r as i8
    }

    fn pick_seat(&mut self, bot: &Bot) -> u32 {
        let (a, e) = self.ring_secs[bot.ring.max(0) as usize];
        let sec = if bot.sec >= 0 {
            (bot.sec + self.rng.below(5) as i32 - 2).clamp(a as i32, e as i32 - 1) as u32
        } else {
            a + self.rng.below(e - a)
        };
        let thin = (self.v.counts[FREE as usize] as f32) < 0.35 * self.v.n as f32;
        let mut seat = 0;
        for _ in 0..if thin { 24 } else { 1 } {
            let s = &self.v.secs[sec as usize];
            let nrows = s.rows.1 - s.rows.0;
            let u = self.rng.f();
            let r = ((u.powf(1.5)) * nrows as f32) as u32;
            let row = s.rows.0 + r.min(nrows - 1);
            let (ra, re) = self.v.rows[row as usize];
            seat = ra + self.rng.below(re - ra);
            if self.v.status[seat as usize] == FREE && self.v.flags[seat as usize] & ACCESS == 0 {
                break;
            }
        }
        seat
    }

    fn bot_act(&mut self, slot: u32) {
        let Some(mut bot) = self.bots[slot as usize].take() else { return };
        let mut leave = true;
        if bot.stage == 0 {
            let seat = self.pick_seat(&bot);
            if self.v.flags[seat as usize] & ACCESS != 0 {
                bot.tries += 1;
            } else {
                match transition(&mut self.v, &bot.b, &Cmd::Take { seat, n: bot.party }, self.now) {
                    Ok(block) => {
                        self.commits += 1;
                        bot.held = block;
                        bot.stage = 1;
                        let due = self.now + self.rng.range(350, 2200);
                        self.events.push(Reverse((due, slot)));
                        leave = false;
                    }
                    Err(_) => {
                        self.refused += 1;
                        bot.tries += 1;
                    }
                }
            }
            if leave && bot.tries < 4 {
                // try again, a little further along the row
                let due = self.now + self.rng.range(60, 260);
                self.events.push(Reverse((due, slot)));
                leave = false;
            }
        } else if self.rng.f() < 0.22 {
            // abandon the cart: the seats come back
            for &s in &bot.held {
                let _ = transition(&mut self.v, &bot.b, &Cmd::Release { seat: s }, self.now);
            }
            self.commits += 1;
        } else {
            match transition(&mut self.v, &bot.b, &Cmd::Buy { seats: bot.held.clone() }, self.now) {
                Ok(_) => self.commits += 1,
                Err(_) => self.refused += 1,
            }
        }
        if leave {
            self.active -= 1;
            self.free_slots.push(slot);
        } else {
            self.bots[slot as usize] = Some(bot);
        }
    }

    /// Advances the sale clock by `dt` ms and runs everything that came due.
    pub fn tick(&mut self, dt: u32) {
        let target = self.now + dt;
        // arrivals are spread over the interval, events run in time order
        let was = self.now;
        self.carry += self.lambda() * dt as f32 / 1000.0;
        let mut arrivals = self.carry.floor() as u32;
        self.carry -= arrivals as f32;
        arrivals = arrivals.min(6000);
        let mut done = 0u32;
        let step = if arrivals > 0 { dt as f32 / arrivals as f32 } else { 0.0 };
        let mut spawned = 0u32;
        loop {
            let next_arrival = if spawned < arrivals { was + (step * (spawned as f32 + 0.5)) as u32 } else { u32::MAX };
            let next_event = self.events.peek().map(|e| (e.0).0).unwrap_or(u32::MAX);
            if next_arrival.min(next_event) > target {
                break;
            }
            if next_arrival <= next_event {
                self.now = next_arrival.max(self.now);
                self.arrive();
                spawned += 1;
            } else {
                let Reverse((due, slot)) = self.events.pop().unwrap();
                self.now = due.max(self.now);
                self.bot_act(slot);
            }
            done += 1;
            if done > 60_000 {
                break;
            }
        }
        self.now = target;
        while let Some(&Reverse((due, seat, ver))) = self.expiry.peek() {
            if due > self.now {
                break;
            }
            self.expiry.pop();
            let i = seat as usize;
            if self.v.status[i] == HELD && self.v.who[i] == ME && self.v.ver[i] == ver {
                self.v.bump(i, FREE, 0);
            }
        }
        if self.now >= self.next_wave {
            self.plan_wave(self.now);
        }
        if self.now >= OPEN_MS && was < OPEN_MS {
            self.waves.push(Wave { ring: -1, sec: -1, t0: OPEN_MS, strength: 1900.0, tau: 1400.0 });
            self.wave_n += 1;
            self.wave_label = "Gates open · 20:00".into();
            self.next_wave = self.now + 3600;
        }
        self.hist.push_back((self.now, self.commits));
        while self.hist.len() > 2 && self.now - self.hist[1].0 >= 1000 {
            self.hist.pop_front();
        }
    }

    pub fn commits_per_s(&self) -> u32 {
        match (self.hist.front(), self.hist.back()) {
            (Some(a), Some(b)) if b.0 > a.0 + 100 => ((b.1 - a.1) as f64 * 1000.0 / (b.0 - a.0) as f64) as u32,
            _ => 0,
        }
    }

    /// Every seat changed since the last call, as 16-byte records (see `Client::apply_deltas`).
    pub fn drain_deltas(&mut self) -> Vec<u8> {
        let mut ids = std::mem::take(&mut self.v.dirty);
        ids.sort_unstable();
        ids.dedup();
        let mut out = Vec::with_capacity(ids.len() * 16);
        for i in ids {
            record(&self.v, i as usize, &mut out);
        }
        out
    }

    /// The whole ledger as deltas: what a late joiner needs.
    pub fn book(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for i in 0..self.v.n {
            if self.v.status[i] != FREE || self.v.ver[i] > 0 {
                record(&self.v, i, &mut out);
            }
        }
        out
    }

    pub fn stats_json(&self) -> String {
        serde_json::json!({
            "now": self.now,
            "active": self.active,
            "commits": self.commits,
            "refused": self.refused,
            "commits_s": self.commits_per_s(),
            "wave": self.wave_label,
            "wave_n": self.wave_n,
            "sold": self.v.counts[SOLD as usize],
            "held": self.v.counts[HELD as usize],
            "free": self.v.counts[FREE as usize],
            "n": self.v.n,
        })
        .to_string()
    }

    // ---------------------------------------------------------------- the user's commands

    pub fn handle(&mut self, json: &str) -> String {
        let c: CmdIn = match serde_json::from_str(json) {
            Ok(c) => c,
            Err(e) => return format!("{{\"kind\":\"refused\",\"action\":\"?\",\"intent\":\"\",\"reason\":\"Unreadable command: {e}\",\"stale\":false,\"now\":{},\"seats\":[]}}", self.now),
        };
        let (cmd, action) = match c.kind.as_str() {
            "take" => (Cmd::Take { seat: c.seat, n: c.n }, "take"),
            "release" => (Cmd::Release { seat: c.seat }, "release"),
            _ => (Cmd::Buy { seats: c.seats.clone() }, "buy"),
        };
        let seat_ok = (c.seat as usize) < self.v.n;
        let stale = seat_ok && self.v.ver[c.seat as usize] != c.v;
        let user = self.user;
        let res = transition(&mut self.v, &user, &cmd, self.now);
        let mut ids: Vec<u32> = Vec::new();
        let (kind, reason) = match &res {
            Ok(changed) => {
                ids = changed.clone();
                if let Cmd::Take { .. } = cmd {
                    for &s in changed {
                        self.expiry.push(Reverse((self.now + HOLD_USER_MS, s, self.v.ver[s as usize])));
                    }
                }
                ("ok", None)
            }
            Err(r) => {
                // a refusal carries the ledger the user should have seen
                if seat_ok {
                    let (a, e) = self.v.row_span(c.seat as usize);
                    let hi = (c.seat as usize + c.n.max(1) as usize).min(e);
                    ids = (c.seat as usize..hi).map(|s| s as u32).collect();
                    let _ = a;
                }
                ids.extend(c.seats.iter().copied().filter(|&s| (s as usize) < self.v.n));
                ("refused", Some(r.clone()))
            }
        };
        let seats = ids
            .iter()
            .map(|&s| {
                let i = s as usize;
                let u = if self.v.status[i] == HELD && self.v.who[i] == ME { self.now + HOLD_USER_MS } else { 0 };
                SeatRec { i: s, s: self.v.status[i], w: self.v.who[i], v: self.v.ver[i], u }
            })
            .collect();
        serde_json::to_string(&Reply { kind, action, intent: &c.intent, reason, stale: stale && kind == "refused", now: self.now, seats }).unwrap_or_default()
    }

    /// Demo: a bot grabs this seat right now (and buys it a moment later), whatever the user's page believes.
    pub fn snipe(&mut self, seat: u32) -> bool {
        if seat as usize >= self.v.n {
            return false;
        }
        let id = self.next_bot;
        self.next_bot += 1;
        let b = Buyer { id, group: Group::Fan, access: true };
        match transition(&mut self.v, &b, &Cmd::Take { seat, n: 1 }, self.now.max(OPEN_MS)) {
            Ok(block) => {
                self.commits += 1;
                let slot = self.bots.len() as u32;
                self.bots.push(Some(Bot { b, party: 1, tries: 0, held: block, stage: 1, ring: 0, sec: -1 }));
                self.active += 1;
                self.events.push(Reverse((self.now + 2500, slot)));
                true
            }
            Err(_) => false,
        }
    }

    /// Runs `n` bot attempts back to back, with no clock between them, and reports how many commits landed.
    /// This is the ceiling of what the worker can sustain; the live sale uses a fraction of it.
    pub fn bench(&mut self, n: u32) -> u32 {
        let mut landed = 0;
        self.now = OPEN_MS + 1;
        for k in 0..n {
            let bot = Bot { b: Buyer { id: self.next_bot, group: Group::Public, access: false }, party: 1 + (k % 3) as u8, tries: 0, held: Vec::new(), stage: 0, ring: (k % 4) as i8, sec: -1 };
            self.next_bot += 1;
            let seat = self.pick_seat(&bot);
            if let Ok(block) = transition(&mut self.v, &bot.b, &Cmd::Take { seat, n: bot.party }, self.now) {
                landed += 1;
                if transition(&mut self.v, &bot.b, &Cmd::Buy { seats: block }, self.now).is_ok() {
                    landed += 1;
                }
            }
            if self.v.dirty.len() > 20_000 {
                self.v.dirty.clear();
            }
            if k % 20_000 == 19_999 {
                self.v.clear_ledger();
            }
        }
        landed
    }
}

fn record(v: &Venue, i: usize, out: &mut Vec<u8>) {
    out.extend_from_slice(&(i as u32).to_le_bytes());
    out.extend_from_slice(&v.ver[i].to_le_bytes());
    out.extend_from_slice(&v.who[i].to_le_bytes());
    out.extend_from_slice(&[v.status[i], 0, 0, 0]);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::client::{Client, LIT, LOCKED};

    #[test]
    fn the_crowd_fills_the_arena_in_waves() {
        let mut s = Server::new(7);
        let mut sold_at = Vec::new();
        let mut early = Vec::new();
        let mut max_commits_s = 0;
        for t in 0..(150 * 25) {
            s.tick(40);
            max_commits_s = max_commits_s.max(s.commits_per_s());
            if t < 25 * 6 && t % 12 == 0 {
                early.push((s.now, s.v.counts[SOLD as usize], s.v.counts[HELD as usize]));
            }
            if t % (25 * 10) == 0 {
                sold_at.push((s.now / 1000, s.v.counts[SOLD as usize] * 100 / s.v.n as u32, s.v.counts[HELD as usize], s.active, s.commits_per_s()));
            }
        }
        eprintln!("early (ms, sold, held): {early:?}");
        eprintln!("(sec, sold%, held, active, commits/s): {sold_at:?} max commits/s {max_commits_s}");
        let pct = |t: u32| sold_at.iter().find(|x| x.0 >= t).unwrap().1;
        assert!(pct(2) <= 5, "the first seconds are a trickle");
        assert!(pct(10) >= 1, "the presale crowd is already buying");
        assert!(pct(60) >= 45, "the gates open and the map fills fast");
        assert!(pct(140) >= 90, "the arena sells out");
        assert!(sold_at.windows(2).all(|w| w[1].1 >= w[0].1), "sold never goes down");
    }

    #[test]
    fn presale_bots_stay_in_their_tiers_until_20_00() {
        let mut s = Server::new(3);
        for _ in 0..(15 * 25) {
            s.tick(40);
        }
        assert!(s.now < OPEN_MS);
        for i in 0..s.v.n {
            if s.v.status[i] != FREE {
                assert!(s.v.tier[i] <= 2, "seat {i} of tier {} sold before 20:00", s.v.tier[i]);
            }
        }
    }

    #[test]
    fn client_replica_matches_the_server_through_deltas() {
        let mut s = Server::new(11);
        let mut c = Client::new();
        for _ in 0..(40 * 25) {
            s.tick(40);
            let d = s.drain_deltas();
            c.apply_deltas(&d);
        }
        assert_eq!(c.v.status, s.v.status);
        assert_eq!(c.v.who, s.v.who);
        assert_eq!(c.v.ver, s.v.ver);
        assert_eq!(c.v.counts, s.v.counts);
        // a late joiner gets the book
        let mut late = Client::new();
        late.apply_deltas(&s.book());
        assert_eq!(late.v.status, s.v.status);
        assert_eq!(late.v.who, s.v.who);
    }

    #[test]
    fn the_server_refuses_a_command_the_page_believed_in() {
        let mut s = Server::new(5);
        let mut c = Client::new();
        c.set_now(1000);
        c.set_n(1);
        c.refresh();
        let seat = (0..c.v.n).find(|&i| c.state[i] & LIT != 0 && c.state[i] & LOCKED == 0).unwrap() as u32;
        let cmd = c.take(seat).expect("the page offers it");
        // a bot takes the seat before the command arrives
        assert!(s.snipe(seat));
        let reply = s.handle(&cmd);
        assert!(reply.contains("\"kind\":\"refused\""), "{reply}");
        assert!(reply.contains("Held by another buyer"), "{reply}");
        assert!(reply.contains("\"stale\":true"), "{reply}");
        assert_eq!(c.apply_reply(&reply), 0);
        assert_eq!(c.v.status[seat as usize], HELD, "the page learns the truth from the refusal");
        assert_ne!(c.v.who[seat as usize], ME);
        // the same command a moment later is refused by the page's own rule before it is ever sent
        c.set_now(1200);
        c.refresh();
        assert!(c.take(seat).is_none());
    }

    /// The map and the rule must agree: every seat the filters light and the buyer may take is one the rule offers.
    #[test]
    fn every_lit_seat_is_offered_when_the_ledger_is_the_server_ledger() {
        let mut s = Server::new(21);
        let mut c = Client::new();
        for step in 0..(30 * 25) {
            s.tick(40);
            c.apply_deltas(&s.drain_deltas());
            if step % (10 * 25) == 24 * 5 {
                for (n, aisle, text) in [(1u8, false, ""), (2, false, "200s"), (3, true, "floor"), (4, false, "1xx")] {
                    c.set_now(s.now);
                    c.set_n(n);
                    c.set_aisle(aisle);
                    c.set_text(text);
                    c.refresh();
                    let mut checked = 0;
                    for i in 0..c.v.n {
                        if c.state[i] & LIT != 0 && c.state[i] & LOCKED == 0 {
                            assert_eq!(
                                offer(&c.v, &c.me, &Cmd::Take { seat: i as u32, n }, c.now),
                                Offer::Enabled,
                                "seat {i} is lit (n={n}, aisle={aisle}, {text:?}) but not offered"
                            );
                            checked += 1;
                        }
                    }
                    assert!(checked > 0 || step < 100, "nothing lit at step {step} for {text:?}");
                }
            }
        }
    }

    #[test]
    fn take_buy_and_expiry_round_trip() {
        let mut s = Server::new(9);
        s.now = 1000;
        let ok = s.handle(r#"{"kind":"take","intent":"a","seat":500,"n":2,"v":0}"#);
        assert!(ok.contains("\"kind\":\"ok\""), "{ok}");
        let bought = s.handle(r#"{"kind":"buy","intent":"b","seat":500,"seats":[500,501],"v":1}"#);
        assert!(bought.contains("\"kind\":\"ok\""), "{bought}");
        assert_eq!((s.v.status[500], s.v.status[501]), (SOLD, SOLD));
        // the limit holds across commands: 2 bought, so 3 more is refused with a reason
        let over = s.handle(r#"{"kind":"take","intent":"e","seat":2000,"n":3,"v":0}"#);
        assert!(over.contains("Limit 4 per buyer (you have 2)"), "{over}");
        // a hold that is not bought lapses after 45 s
        let held = s.handle(r#"{"kind":"take","intent":"c","seat":900,"n":1,"v":0}"#);
        assert!(held.contains("\"kind\":\"ok\""));
        s.tick(HOLD_USER_MS + 100);
        assert_eq!(s.v.status[900], FREE);
        let late = s.handle(r#"{"kind":"buy","intent":"d","seat":900,"seats":[900],"v":1}"#);
        assert!(late.contains("Your hold expired"), "{late}");
    }
}
