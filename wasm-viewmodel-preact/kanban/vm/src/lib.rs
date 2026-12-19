//! A kanban board with simulated agents, as a Rust ViewModel compiled once to WebAssembly and run twice: on the page's
//! main thread as the human Lead's ViewModel, and in a Web Worker as the server that runs the bots and commits every
//! change. Both instances run the same `plan_move` rule, so the green and red columns that light up while the Lead
//! drags a card and the check the server makes before it commits come from one function.
//!
//! The ABI is plain C exports with no wasm-bindgen: JS passes strings in through `alloc`, and every call that answers
//! writes JSON into one output buffer that JS reads with `out_ptr` and the returned length. The view gets one snapshot
//! per update; while a card is held, one more call (`vm_offers`) returns its offers against every column.
//!
//! The rules, one line each:
//!  1. Done is final: a card in Done never moves.
//!  2. Column WIP: Claimed holds at most 6 cards, In progress 6, Review 4; a full column takes no more.
//!  3. Agent WIP: an agent holds at most 2 cards across Claimed and In progress.
//!  4. Claim (Backlog to Claimed): an agent claims for itself; the Lead assigns to the lightest-loaded agent with room.
//!  5. Start (Claimed to In progress): only the claimer, and only when the card's dependency is Done.
//!  6. Submit (In progress to Review): only the claimer.
//!  7. Review: only the Lead moves a card to Done (approve) or back to In progress (send back).
//!  8. Release (Claimed or In progress to Backlog): the claimer or the Lead.
//!  9. Every command carries the version the sender saw; the server refuses it when the card has moved on.

use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::{HashSet, VecDeque};

// ---------------------------------------------------------------- constants

pub const BACKLOG: u8 = 0;
pub const CLAIMED: u8 = 1;
pub const PROGRESS: u8 = 2;
pub const REVIEW: u8 = 3;
pub const DONE: u8 = 4;
pub const COLS: [&str; 5] = ["Backlog", "Claimed", "In progress", "Review", "Done"];
/// Column WIP limits; 0 means no limit.
pub const LIMITS: [usize; 5] = [0, 6, 6, 4, 0];
/// Cards one agent may hold across Claimed and In progress.
pub const AGENT_LIMIT: usize = 2;
pub const NOBODY: u8 = 255;
pub const NO_DEP: u32 = u32::MAX;
/// Intake stops filing cards at this many, and while the Backlog holds `BACKLOG_CAP`, so a board nobody reviews does not
/// grow without end.
pub const MAX_CARDS: usize = 3000;
pub const BACKLOG_CAP: usize = 320;

pub const AGENTS: [(&str, &str); 8] = [
    ("Atlas", "#ff6b6b"),
    ("Bolt", "#ffb020"),
    ("Cinder", "#b6e35a"),
    ("Delta", "#2dd4bf"),
    ("Echo", "#38bdf8"),
    ("Flux", "#8b8cf8"),
    ("Gizmo", "#d27cf5"),
    ("Halo", "#f472b6"),
];

pub const EPICS: [(&str, &str); 6] = [
    ("Auth", "#6ea8ff"),
    ("Billing", "#5be3a1"),
    ("Search", "#ffc857"),
    ("Infra", "#ff8a5c"),
    ("Mobile", "#c58bff"),
    ("Docs", "#7ee0e0"),
];

// ---------------------------------------------------------------- domain, shared by the Lead's page and the server

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Actor {
    /// The human, on the page.
    Lead,
    /// The Lead's autopilot: it has the Lead's powers and acts when the human does not.
    Auto,
    /// Files new cards; has no powers over existing ones.
    Intake,
    Agent(u8),
}

impl Actor {
    pub fn is_lead(self) -> bool {
        matches!(self, Actor::Lead | Actor::Auto)
    }
    pub fn name(self) -> &'static str {
        match self {
            Actor::Lead => "You",
            Actor::Auto => "Autopilot",
            Actor::Intake => "Intake",
            Actor::Agent(i) => AGENTS[i as usize % AGENTS.len()].0,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Card {
    pub id: u32,
    pub title: String,
    pub epic: u8,
    pub points: u8,
    pub col: u8,
    pub claimer: u8,
    pub progress: u8,
    pub dep: u32,
    pub version: u32,
    /// Sequence number of the last column change; orders the columns.
    pub moved: u32,
    pub by: Option<Actor>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Board {
    pub cards: Vec<Card>,
    pub seq: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub enum Op {
    Move(u8),
    Handoff(u8),
    Progress(u8),
}

#[derive(Clone, Debug, PartialEq)]
pub enum Offer {
    /// The card is already in this column.
    Here,
    /// The move is allowed; the text says what it would do.
    Ok(String),
    /// The move is refused; the text is the rule's reason.
    No(String),
}

struct Plan {
    claimer: u8,
    progress: u8,
    note: String,
}

fn agent_name(i: u8) -> &'static str {
    AGENTS.get(i as usize).map(|a| a.0).unwrap_or("Nobody")
}

impl Board {
    pub fn count(&self, col: u8) -> usize {
        self.cards.iter().filter(|c| c.col == col).count()
    }
    /// Cards an agent holds across Claimed and In progress.
    pub fn load(&self, agent: u8) -> usize {
        self.cards.iter().filter(|c| c.claimer == agent && (c.col == CLAIMED || c.col == PROGRESS)).count()
    }
    /// The card's dependency, when it exists and is not yet Done.
    pub fn open_dep(&self, c: &Card) -> Option<&Card> {
        if c.dep == NO_DEP {
            return None;
        }
        self.cards.get(c.dep as usize).filter(|d| d.col != DONE)
    }
    fn full(&self, col: u8) -> Result<(), String> {
        let lim = LIMITS[col as usize];
        let n = self.count(col);
        if lim > 0 && n >= lim {
            Err(format!("{} is full ({}/{})", COLS[col as usize], n, lim))
        } else {
            Ok(())
        }
    }
    fn room(&self, agent: u8) -> Result<(), String> {
        let n = self.load(agent);
        if n >= AGENT_LIMIT {
            Err(format!("{} already holds {} of {} cards", agent_name(agent), n, AGENT_LIMIT))
        } else {
            Ok(())
        }
    }
}

/// The rule for moving a card to a column, for whoever asks. It returns what the move would change, or the reason it
/// is refused. `offer` (the view's green and red) and `transition` (the server's commit) both call this.
fn plan_move(b: &Board, who: Actor, id: u32, to: u8) -> Result<Plan, String> {
    let c = b.cards.get(id as usize).ok_or_else(|| "No such card".to_string())?;
    if to as usize >= COLS.len() {
        return Err("No such column".into());
    }
    let from = c.col;
    if from == to {
        return Err(format!("Already in {}", COLS[to as usize]));
    }
    if from == DONE {
        return Err("Done is final: an approved card never moves again".into());
    }
    let mine = who == Actor::Agent(c.claimer);
    let keep = Plan { claimer: c.claimer, progress: c.progress, note: String::new() };
    match (from, to) {
        (BACKLOG, CLAIMED) => {
            b.full(CLAIMED)?;
            match who {
                Actor::Agent(a) => {
                    b.room(a)?;
                    Ok(Plan { claimer: a, progress: 0, note: "Claims it".into() })
                }
                Actor::Lead | Actor::Auto => {
                    let best = (0..AGENTS.len() as u8).filter(|&a| b.load(a) < AGENT_LIMIT).map(|a| b.load(a)).min();
                    let Some(best) = best else {
                        return Err(format!("Every agent is at its limit of {} cards", AGENT_LIMIT));
                    };
                    let pool: Vec<u8> = (0..AGENTS.len() as u8).filter(|&a| b.load(a) == best).collect();
                    let a = pool[id as usize % pool.len()];
                    Ok(Plan { claimer: a, progress: 0, note: format!("Assigns it to {} (lightest load)", agent_name(a)) })
                }
                Actor::Intake => Err("Intake only files cards".into()),
            }
        }
        (CLAIMED, PROGRESS) => {
            if !mine {
                return Err(format!("Only {}, who claimed it, can start it", agent_name(c.claimer)));
            }
            if let Some(d) = b.open_dep(c) {
                return Err(format!("Blocked: #{} \"{}\" is still in {}", d.id, d.title, COLS[d.col as usize]));
            }
            b.full(PROGRESS)?;
            Ok(Plan { note: "Starts work".into(), ..keep })
        }
        (PROGRESS, REVIEW) => {
            if !mine {
                return Err(format!("Only {}, the claimer, can submit it to Review", agent_name(c.claimer)));
            }
            if let Err(r) = b.full(REVIEW) {
                return Err(format!("{}: it waits for the Lead", r));
            }
            Ok(Plan { progress: 100, note: "Submits it to Review".into(), ..keep })
        }
        (CLAIMED | PROGRESS, BACKLOG) => {
            if !(who.is_lead() || mine) {
                return Err(format!("Only {} or the Lead can release it", agent_name(c.claimer)));
            }
            Ok(Plan { claimer: NOBODY, progress: 0, note: "Releases it to Backlog".into() })
        }
        (REVIEW, DONE) => {
            if !who.is_lead() {
                return Err("Only the Lead can approve a card in Review".into());
            }
            Ok(Plan { progress: 100, note: "Approves it: Done is final".into(), ..keep })
        }
        (REVIEW, PROGRESS) => {
            if !who.is_lead() {
                return Err("Only the Lead can send a card back".into());
            }
            b.full(PROGRESS)?;
            b.room(c.claimer)?;
            Ok(Plan { progress: 60, note: format!("Sends it back to {}", agent_name(c.claimer)), ..keep })
        }
        (BACKLOG, PROGRESS) => Err("Claim it first: work starts from Claimed".into()),
        (BACKLOG, REVIEW) => Err("Claim and start it first".into()),
        (BACKLOG | CLAIMED, DONE) => Err("Only a card in Review can be approved".into()),
        (CLAIMED, REVIEW) => Err("Start it first: only started work goes to Review".into()),
        (PROGRESS, CLAIMED) => Err("Started work cannot go back to Claimed; release it to Backlog".into()),
        (PROGRESS, DONE) => Err("Submit it to Review first: only the Lead approves".into()),
        (REVIEW, BACKLOG | CLAIMED) => Err("Review ends in Done, or back to In progress".into()),
        _ => Err(format!("A card does not go from {} to {}", COLS[from as usize], COLS[to as usize])),
    }
}

fn plan_handoff(b: &Board, who: Actor, id: u32, to: u8) -> Result<Plan, String> {
    let c = b.cards.get(id as usize).ok_or_else(|| "No such card".to_string())?;
    if c.col != CLAIMED && c.col != PROGRESS {
        return Err("Only claimed or started work can be handed off".into());
    }
    if who != Actor::Agent(c.claimer) {
        return Err(format!("Only {}, the claimer, can hand it off", agent_name(c.claimer)));
    }
    if to as usize >= AGENTS.len() || to == c.claimer {
        return Err("Hand it to another agent".into());
    }
    b.room(to)?;
    Ok(Plan { claimer: to, progress: c.progress, note: format!("Hands it to {}", agent_name(to)) })
}

fn plan_progress(b: &Board, who: Actor, id: u32, pct: u8) -> Result<Plan, String> {
    let c = b.cards.get(id as usize).ok_or_else(|| "No such card".to_string())?;
    if c.col != PROGRESS {
        return Err("Progress is posted on work in progress".into());
    }
    if who != Actor::Agent(c.claimer) {
        return Err(format!("Only {}, the claimer, can post progress", agent_name(c.claimer)));
    }
    if pct <= c.progress || pct > 100 {
        return Err("Progress only moves forward".into());
    }
    Ok(Plan { claimer: c.claimer, progress: pct, note: format!("Posts {}%", pct) })
}

/// What the view shows for dragging card `id` to column `to`.
pub fn offer(b: &Board, who: Actor, id: u32, to: u8) -> Offer {
    match b.cards.get(id as usize) {
        Some(c) if c.col == to => Offer::Here,
        _ => match plan_move(b, who, id, to) {
            Ok(p) => Offer::Ok(p.note),
            Err(r) => Offer::No(r),
        },
    }
}

/// The server's commit check: the same rule, applied. Returns the card as it would be after the command.
pub fn transition(b: &Board, who: Actor, id: u32, op: Op) -> Result<Card, String> {
    let plan = match op {
        Op::Move(to) => plan_move(b, who, id, to)?,
        Op::Handoff(to) => plan_handoff(b, who, id, to)?,
        Op::Progress(p) => plan_progress(b, who, id, p)?,
    };
    let mut n = b.cards[id as usize].clone();
    n.version += 1;
    n.by = Some(who);
    n.claimer = plan.claimer;
    n.progress = plan.progress;
    if let Op::Move(to) = op {
        n.col = to;
        n.moved = b.seq + 1;
    }
    Ok(n)
}

// ---------------------------------------------------------------- what travels between page and server

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tone {
    Move,
    Progress,
    Handoff,
    File,
    Refused,
    /// An agent's next step is refused by the rule; said once, so a stalled line is not silent.
    Wait,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Event {
    pub seq: u32,
    pub who: Actor,
    pub card: u32,
    pub text: String,
    pub to: u8,
    pub tone: Tone,
}

/// What the server sends back: a committed card (from the Lead's command or a bot's move) or a refusal.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Reply {
    /// "applied" (the Lead's command), "bot" (an agent, the autopilot or intake) or "refused".
    pub kind: String,
    pub intent: Option<String>,
    pub card: Option<Card>,
    pub reason: Option<String>,
    pub event: Option<Event>,
}

/// A command from the Lead's page. It names no actor: the server knows who is on the other end.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Command {
    pub intent: String,
    pub id: u32,
    pub version: u32,
    pub op: Op,
}

fn describe(prev: &Card, next: &Card, who: Actor, op: Op) -> (Tone, String) {
    match op {
        Op::Move(to) => {
            let text = match (prev.col, to) {
                (BACKLOG, CLAIMED) if who.is_lead() => format!("assigned it to {}", agent_name(next.claimer)),
                (BACKLOG, CLAIMED) => "claimed".to_string(),
                (CLAIMED, PROGRESS) => "started".to_string(),
                (PROGRESS, REVIEW) => "submitted to Review".to_string(),
                (_, BACKLOG) => "released to Backlog".to_string(),
                (REVIEW, DONE) => "approved".to_string(),
                (REVIEW, PROGRESS) => "sent back for rework".to_string(),
                _ => format!("moved to {}", COLS[to as usize]),
            };
            (Tone::Move, text)
        }
        Op::Handoff(to) => (Tone::Handoff, format!("handed off to {}", agent_name(to))),
        Op::Progress(p) => (Tone::Progress, format!("posted {}%", p)),
    }
}

// ---------------------------------------------------------------- synthetic work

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
        if n == 0 {
            return 0;
        }
        (((self.next() >> 32) * n as u64) >> 32) as u32
    }
}

const VERBS: [&str; 20] = [
    "Parse", "Cache", "Index", "Validate", "Retry", "Paginate", "Encrypt", "Throttle", "Migrate", "Debounce", "Batch",
    "Stream", "Profile", "Shard", "Audit", "Render", "Compress", "Rotate", "Backfill", "Sync",
];
const NOUNS: [[&str; 4]; 6] = [
    ["session token", "OAuth scopes", "password reset", "SSO callback"],
    ["invoice export", "ledger rows", "checkout flow", "tax rules"],
    ["search facets", "query suggestions", "index shards", "ranking weights"],
    ["rate limiter", "webhook queue", "metrics buffer", "feature flags"],
    ["push payload", "offline queue", "avatar upload", "deep links"],
    ["release notes", "API reference", "sitemap", "changelog"],
];

fn new_card(rng: &mut Rng, id: u32, seq: u32) -> Card {
    let epic = rng.below(6) as u8;
    let verb = VERBS[rng.below(VERBS.len() as u32) as usize];
    let noun = NOUNS[epic as usize][rng.below(4) as usize];
    let points = [1, 1, 2, 2, 3, 3, 5, 8][rng.below(8) as usize];
    let dep = if id > 0 && rng.below(100) < 32 { id - 1 - rng.below(id.min(40)) } else { NO_DEP };
    Card { id, title: format!("{} {}", verb, noun), epic, points, col: BACKLOG, claimer: NOBODY, progress: 0, dep, version: 1, moved: seq, by: None }
}

// ---------------------------------------------------------------- the server: the bots and every commit

pub struct Server {
    board: Board,
    rng: Rng,
    told: HashSet<(u32, u8)>,
}

#[derive(Clone, Copy, PartialEq)]
enum Want {
    Progress,
    Submit,
    Start,
    Release,
    Handoff,
    Claim,
}

impl Server {
    pub fn new(seed: u64, n: u32, warm: u32) -> Server {
        let mut rng = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
        let cards = (0..n).map(|id| new_card(&mut rng, id, 0)).collect();
        let mut s = Server { board: Board { cards, seq: 0 }, rng, told: HashSet::new() };
        for _ in 0..warm {
            s.tick(true);
        }
        s
    }

    pub fn board(&self) -> &Board {
        &self.board
    }

    pub fn book(&self) -> String {
        serde_json::to_string(&self.board).unwrap_or_default()
    }

    fn commit(&mut self, who: Actor, op: Op, next: Card, intent: Option<String>, kind: &str) -> Reply {
        let prev = self.board.cards[next.id as usize].clone();
        let (tone, text) = describe(&prev, &next, who, op);
        self.board.seq += 1;
        let ev = Event { seq: self.board.seq, who, card: next.id, text, to: next.col, tone };
        self.board.cards[next.id as usize] = next.clone();
        Reply { kind: kind.into(), intent, card: Some(next), reason: None, event: Some(ev) }
    }

    fn refuse(&self, intent: Option<String>, card: Option<&Card>, reason: String) -> Reply {
        let ev = card.map(|c| Event { seq: self.board.seq, who: Actor::Lead, card: c.id, text: format!("refused: {}", reason), to: c.col, tone: Tone::Refused });
        Reply { kind: "refused".into(), intent, card: card.cloned(), reason: Some(reason), event: ev }
    }

    /// The authoritative check for the Lead's command: the version must be current, then the same rule the page's
    /// offers came from decides, against the server's own board.
    pub fn handle(&mut self, json: &str) -> Reply {
        let cmd: Command = match serde_json::from_str(json) {
            Ok(c) => c,
            Err(e) => return self.refuse(None, None, format!("Unreadable command: {}", e)),
        };
        let Some(cur) = self.board.cards.get(cmd.id as usize).cloned() else {
            return self.refuse(Some(cmd.intent), None, "No such card".into());
        };
        if cur.version != cmd.version {
            let who = cur.by.map(|a| a.name()).unwrap_or("Someone");
            let reason = format!(
                "{} got there first: it is now {} (you saw v{}, it is v{})",
                who, COLS[cur.col as usize], cmd.version, cur.version
            );
            return self.refuse(Some(cmd.intent), Some(&cur), reason);
        }
        match transition(&self.board, Actor::Lead, cmd.id, cmd.op) {
            Ok(next) => self.commit(Actor::Lead, cmd.op, next, Some(cmd.intent), "applied"),
            Err(reason) => self.refuse(Some(cmd.intent), Some(&cur), reason),
        }
    }

    /// One step of the simulation: intake files a card, the autopilot reviews one, or a random agent acts.
    pub fn tick(&mut self, autopilot: bool) -> Option<Reply> {
        let r = self.rng.below(100);
        if r < 7 {
            return self.file_card();
        }
        if autopilot && r < 15 {
            if let Some(rep) = self.lead_step() {
                return Some(rep);
            }
        }
        let a = self.rng.below(AGENTS.len() as u32) as u8;
        self.agent_step(a)
    }

    fn file_card(&mut self) -> Option<Reply> {
        if self.board.cards.len() >= MAX_CARDS || self.board.count(BACKLOG) >= BACKLOG_CAP {
            return None;
        }
        let id = self.board.cards.len() as u32;
        self.board.seq += 1;
        let mut c = new_card(&mut self.rng, id, self.board.seq);
        c.by = Some(Actor::Intake);
        self.board.cards.push(c.clone());
        let ev = Event { seq: self.board.seq, who: Actor::Intake, card: id, text: "filed".into(), to: BACKLOG, tone: Tone::File };
        Some(Reply { kind: "bot".into(), intent: None, card: Some(c), reason: None, event: Some(ev) })
    }

    /// The autopilot reviews the oldest card in Review: mostly it approves, sometimes it sends the card back.
    fn lead_step(&mut self) -> Option<Reply> {
        let oldest = self.board.cards.iter().filter(|c| c.col == REVIEW).min_by_key(|c| (c.moved, c.id))?.id;
        let back = self.rng.below(100) < 15;
        let want = if back { PROGRESS } else { DONE };
        let op = if transition(&self.board, Actor::Auto, oldest, Op::Move(want)).is_ok() { Op::Move(want) } else { Op::Move(DONE) };
        let next = transition(&self.board, Actor::Auto, oldest, op).ok()?;
        Some(self.commit(Actor::Auto, op, next, None, "bot"))
    }

    fn agent_step(&mut self, a: u8) -> Option<Reply> {
        let who = Actor::Agent(a);
        // A card that is ready for its next step but refused by the rule: say so once.
        let ready: Vec<(u32, u8)> = self
            .board
            .cards
            .iter()
            .filter(|c| c.claimer == a)
            .filter_map(|c| match c.col {
                CLAIMED => Some((c.id, PROGRESS)),
                PROGRESS if c.progress >= 100 => Some((c.id, REVIEW)),
                _ => None,
            })
            .collect();
        for (id, to) in ready {
            if let Err(reason) = transition(&self.board, who, id, Op::Move(to)) {
                if self.told.insert((id, to)) {
                    let c = &self.board.cards[id as usize];
                    let ev = Event { seq: self.board.seq, who, card: id, text: format!("is held up. {}", reason), to: c.col, tone: Tone::Wait };
                    return Some(Reply { kind: "note".into(), intent: None, card: None, reason: Some(reason), event: Some(ev) });
                }
            }
        }
        let mut opts: Vec<(u32, u32, Want)> = Vec::new();
        {
            let b = &self.board;
            let load = b.load(a);
            let idle = (0..AGENTS.len() as u8).any(|o| o != a && b.load(o) == 0);
            for c in b.cards.iter().filter(|c| c.claimer == a) {
                match c.col {
                    PROGRESS if c.progress >= 100 => opts.push((9, c.id, Want::Submit)),
                    PROGRESS => opts.push((5, c.id, Want::Progress)),
                    CLAIMED => {
                        opts.push((6, c.id, Want::Start));
                        if b.open_dep(c).is_some() {
                            opts.push((1, c.id, Want::Release));
                        }
                        if idle {
                            opts.push((1, c.id, Want::Handoff));
                        }
                    }
                    _ => {}
                }
            }
            if load < AGENT_LIMIT {
                opts.push((5, 0, Want::Claim));
            }
        }
        // Resolve each wish to a concrete command and keep only the ones the rule allows.
        let mut legal: Vec<(u32, u32, Op)> = Vec::new();
        for (w, id, want) in opts {
            let op = match want {
                Want::Submit => Op::Move(REVIEW),
                Want::Start => Op::Move(PROGRESS),
                Want::Release => Op::Move(BACKLOG),
                Want::Progress => {
                    let p = self.board.cards[id as usize].progress;
                    Op::Progress((p as u32 + 8 + self.rng.below(22)).min(100) as u8)
                }
                Want::Handoff => {
                    let free: Vec<u8> = (0..AGENTS.len() as u8).filter(|&o| o != a && self.board.load(o) == 0).collect();
                    if free.is_empty() {
                        continue;
                    }
                    Op::Handoff(free[self.rng.below(free.len() as u32) as usize])
                }
                Want::Claim => {
                    let b = &self.board;
                    let pool: Vec<u32> = b
                        .cards
                        .iter()
                        .filter(|c| c.col == BACKLOG)
                        .take(14)
                        .filter(|c| c.dep == NO_DEP || b.cards.get(c.dep as usize).map_or(true, |d| d.col != BACKLOG))
                        .map(|c| c.id)
                        .collect();
                    if pool.is_empty() {
                        continue;
                    }
                    let pick = pool[self.rng.below(pool.len() as u32) as usize];
                    if transition(&self.board, who, pick, Op::Move(CLAIMED)).is_ok() {
                        legal.push((w, pick, Op::Move(CLAIMED)));
                    }
                    continue;
                }
            };
            if transition(&self.board, who, id, op).is_ok() {
                legal.push((w, id, op));
            }
        }
        let total: u32 = legal.iter().map(|l| l.0).sum();
        if total == 0 {
            return None;
        }
        let mut r = self.rng.below(total);
        for (w, id, op) in legal {
            if r < w {
                let next = transition(&self.board, who, id, op).ok()?;
                return Some(self.commit(who, op, next, None, "bot"));
            }
            r -= w;
        }
        None
    }

    /// A test hook: the card's claimer acts on it now (posts a point of progress, or starts it), so a drop that is
    /// already on its way is raced by a bot on demand.
    pub fn poke(&mut self, id: u32) -> Option<Reply> {
        let c = self.board.cards.get(id as usize)?.clone();
        let who = Actor::Agent(c.claimer);
        let op = match c.col {
            PROGRESS if c.progress < 100 => Op::Progress(c.progress + 1),
            CLAIMED => Op::Move(PROGRESS),
            _ => return None,
        };
        let next = transition(&self.board, who, id, op).ok()?;
        Some(self.commit(who, op, next, None, "bot"))
    }
}

// ---------------------------------------------------------------- the Lead's ViewModel

#[derive(Clone, Debug, PartialEq)]
enum Status {
    Sending,
    Confirmed,
    Refused(String),
}

struct Intent {
    id: String,
    card: u32,
    to: u8,
    status: Status,
}

struct Held {
    id: u32,
    /// The version the Lead saw when picking the card up; the drop's command carries it.
    version: u32,
}

pub struct Client {
    board: Board,
    window: usize,
    held: Option<Held>,
    intents: Vec<Intent>,
    feed: VecDeque<(u32, Event)>,
    feed_n: u32,
    agent_last: [u32; 8],
    updates: u32,
}

#[derive(Serialize)]
struct CardView<'a> {
    id: u32,
    title: &'a str,
    epic: u8,
    points: u8,
    claimer: u8,
    progress: u8,
    blocked: Option<u32>,
    version: u32,
    /// The column a drop of this card is waiting on the server for.
    sending: Option<u8>,
}

#[derive(Serialize)]
struct ColView<'a> {
    count: usize,
    more: usize,
    cards: Vec<CardView<'a>>,
}

#[derive(Serialize)]
struct AgentView {
    load: usize,
    last: u32,
    holds: Vec<u32>,
}

#[derive(Serialize)]
struct FeedView<'a> {
    n: u32,
    seq: u32,
    who: i32,
    name: &'static str,
    text: &'a str,
    card: u32,
    title: &'a str,
    tone: Tone,
}

#[derive(Serialize)]
struct IntentView<'a> {
    id: &'a str,
    card: u32,
    title: &'a str,
    to: u8,
    status: &'static str,
    reason: Option<&'a str>,
}

#[derive(Serialize)]
struct Snapshot<'a> {
    seq: u32,
    total: usize,
    done: usize,
    updates: u32,
    cols: Vec<ColView<'a>>,
    agents: Vec<AgentView>,
    feed: Vec<FeedView<'a>>,
    held: Option<u32>,
    intents: Vec<IntentView<'a>>,
}

#[derive(Serialize)]
struct OfferView {
    col: u8,
    state: &'static str,
    text: String,
}

#[derive(Serialize)]
struct HeldOffers {
    id: u32,
    from: u8,
    stale: Option<String>,
    offers: Vec<OfferView>,
}

impl Client {
    pub fn from_board(board: Board) -> Client {
        Client { board, window: 9, held: None, intents: Vec::new(), feed: VecDeque::new(), feed_n: 0, agent_last: [0; 8], updates: 0 }
    }

    pub fn from_book(json: &str) -> Result<Client, String> {
        let board: Board = serde_json::from_str(json).map_err(|e| e.to_string())?;
        Ok(Client::from_board(board))
    }

    pub fn board(&self) -> &Board {
        &self.board
    }

    pub fn set_window(&mut self, w: usize) {
        self.window = w.clamp(3, 40);
    }

    /// Pick a card up. Only the card's id and the version the Lead saw are remembered.
    pub fn pick(&mut self, id: u32) -> bool {
        match self.board.cards.get(id as usize) {
            Some(c) => {
                self.held = Some(Held { id, version: c.version });
                true
            }
            None => false,
        }
    }

    pub fn cancel(&mut self) {
        self.held = None;
    }

    /// The held card's offers against every column, in one call, computed on the current board.
    pub fn offers(&self) -> Option<String> {
        let h = self.held.as_ref()?;
        let c = self.board.cards.get(h.id as usize)?;
        let stale = (c.version != h.version).then(|| {
            format!(
                "{} changed it while you held it: it is now {} (v{} to v{})",
                c.by.map(|a| a.name()).unwrap_or("Someone"),
                COLS[c.col as usize],
                h.version,
                c.version
            )
        });
        let offers = (0..COLS.len() as u8)
            .map(|col| match offer(&self.board, Actor::Lead, h.id, col) {
                Offer::Here => OfferView { col, state: "here", text: "It is here".into() },
                Offer::Ok(t) => OfferView { col, state: "ok", text: t },
                Offer::No(t) => OfferView { col, state: "no", text: t },
            })
            .collect();
        serde_json::to_string(&HeldOffers { id: h.id, from: c.col, stale, offers }).ok()
    }

    /// Drop the held card on a column. A refused drop is journaled at once and nothing is sent; an allowed one is
    /// journaled as sending and returned as the command, and the board does not change until the server answers.
    pub fn drop_on(&mut self, to: u8, intent: &str) -> Option<String> {
        let h = self.held.take()?;
        let id = h.id;
        match offer(&self.board, Actor::Lead, id, to) {
            Offer::Here => None,
            Offer::No(reason) => {
                let ev = Event { seq: self.board.seq, who: Actor::Lead, card: id, text: format!("refused: {}", reason), to, tone: Tone::Refused };
                self.push_feed(ev);
                self.push_intent(Intent { id: intent.to_string(), card: id, to, status: Status::Refused(reason) });
                None
            }
            Offer::Ok(_) => {
                self.push_intent(Intent { id: intent.to_string(), card: id, to, status: Status::Sending });
                let cmd = Command { intent: intent.to_string(), id, version: h.version, op: Op::Move(to) };
                serde_json::to_string(&cmd).ok()
            }
        }
    }

    fn push_intent(&mut self, t: Intent) {
        self.intents.push(t);
        if self.intents.len() > 12 {
            self.intents.remove(0);
        }
    }

    fn push_feed(&mut self, ev: Event) {
        self.feed_n += 1;
        self.feed.push_front((self.feed_n, ev));
        self.feed.truncate(60);
    }

    /// Apply what the server sent. Confirmed state enters the board only here. Returns flags the view counts with:
    /// 1 a bot's step, 2 a column move, 4 a refusal, 8 a command of the Lead's that was committed, 16 a note.
    pub fn apply(&mut self, json: &str) -> Result<i32, String> {
        let r: Reply = serde_json::from_str(json).map_err(|e| e.to_string())?;
        if let Some(card) = r.card {
            let i = card.id as usize;
            if i == self.board.cards.len() {
                self.board.cards.push(card);
            } else if i < self.board.cards.len() && card.version >= self.board.cards[i].version {
                self.board.cards[i] = card;
            }
        }
        let mut flags = match r.kind.as_str() {
            "bot" => 1,
            "refused" => 4,
            "applied" => 8,
            "note" => 16,
            _ => 0,
        };
        if let Some(ev) = r.event {
            if ev.tone == Tone::Move && r.kind != "refused" {
                flags |= 2;
            }
            if r.kind != "refused" {
                self.board.seq = self.board.seq.max(ev.seq);
            }
            if let Actor::Agent(a) = ev.who {
                if let Some(slot) = self.agent_last.get_mut(a as usize) {
                    *slot = ev.seq;
                }
            }
            self.push_feed(ev);
        }
        if let Some(id) = r.intent {
            if let Some(t) = self.intents.iter_mut().find(|t| t.id == id) {
                t.status = if r.kind == "refused" { Status::Refused(r.reason.unwrap_or_default()) } else { Status::Confirmed };
            }
        }
        self.updates += 1;
        Ok(flags)
    }

    pub fn snapshot(&self) -> String {
        let b = &self.board;
        let mut cols = Vec::with_capacity(5);
        for col in 0..COLS.len() as u8 {
            let mut cs: Vec<&Card> = b.cards.iter().filter(|c| c.col == col).collect();
            let count = cs.len();
            let show = match col {
                BACKLOG => {
                    cs.sort_by_key(|c| c.id);
                    self.window
                }
                DONE => {
                    cs.sort_by(|x, y| y.moved.cmp(&x.moved).then(y.id.cmp(&x.id)));
                    self.window
                }
                _ => {
                    cs.sort_by_key(|c| (c.moved, c.id));
                    12
                }
            };
            let cards = cs
                .iter()
                .take(show)
                .map(|c| CardView {
                    id: c.id,
                    title: &c.title,
                    epic: c.epic,
                    points: c.points,
                    claimer: c.claimer,
                    progress: c.progress,
                    blocked: b.open_dep(c).map(|d| d.id),
                    version: c.version,
                    sending: self.intents.iter().rev().find(|t| t.card == c.id && t.status == Status::Sending).map(|t| t.to),
                })
                .collect();
            cols.push(ColView { count, more: count.saturating_sub(show), cards });
        }
        let agents = (0..AGENTS.len() as u8)
            .map(|a| AgentView {
                load: b.load(a),
                last: self.agent_last[a as usize],
                holds: b.cards.iter().filter(|c| c.claimer == a && (c.col == CLAIMED || c.col == PROGRESS)).map(|c| c.id).collect(),
            })
            .collect();
        let feed = self
            .feed
            .iter()
            .take(16)
            .map(|(n, e)| FeedView {
                n: *n,
                seq: e.seq,
                who: match e.who {
                    Actor::Agent(a) => a as i32,
                    _ => -1,
                },
                name: e.who.name(),
                text: &e.text,
                card: e.card,
                title: b.cards.get(e.card as usize).map(|c| c.title.as_str()).unwrap_or(""),
                tone: e.tone,
            })
            .collect();
        let intents = self
            .intents
            .iter()
            .rev()
            .take(6)
            .map(|t| IntentView {
                id: &t.id,
                card: t.card,
                title: b.cards.get(t.card as usize).map(|c| c.title.as_str()).unwrap_or(""),
                to: t.to,
                status: match t.status {
                    Status::Sending => "sending",
                    Status::Confirmed => "confirmed",
                    Status::Refused(_) => "refused",
                },
                reason: match &t.status {
                    Status::Refused(r) => Some(r.as_str()),
                    _ => None,
                },
            })
            .collect();
        let snap = Snapshot {
            seq: b.seq,
            total: b.cards.len(),
            done: cols[DONE as usize].count,
            updates: self.updates,
            cols,
            agents,
            feed,
            held: self.held.as_ref().map(|h| h.id),
            intents,
        };
        serde_json::to_string(&snap).unwrap_or_default()
    }
}

/// The tables the view needs once, so no snapshot repeats them.
pub fn meta() -> String {
    let cols: Vec<_> = COLS.iter().zip(LIMITS).map(|(n, l)| serde_json::json!({ "name": n, "limit": l })).collect();
    let agents: Vec<_> = AGENTS.iter().map(|(n, c)| serde_json::json!({ "name": n, "color": c })).collect();
    let epics: Vec<_> = EPICS.iter().map(|(n, c)| serde_json::json!({ "name": n, "color": c })).collect();
    serde_json::json!({ "columns": cols, "agents": agents, "epics": epics, "agentLimit": AGENT_LIMIT }).to_string()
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

fn emit_reply(r: Option<Reply>) -> u32 {
    match r.and_then(|r| serde_json::to_string(&r).ok()) {
        Some(s) => emit(s),
        None => 0,
    }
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

/// The static tables (columns and limits, agents, epics) as JSON.
#[no_mangle]
pub extern "C" fn vm_meta() -> u32 {
    emit(meta())
}

/// # Safety
/// `p..p+len` must be a live allocation holding UTF-8. Returns the card count, or minus the length of the error
/// message, which is in the output.
#[no_mangle]
pub unsafe extern "C" fn vm_load(p: *const u8, len: usize) -> i32 {
    match Client::from_book(input(p, len)) {
        Ok(c) => {
            let n = c.board.cards.len() as i32;
            CLIENT.with(|slot| *slot.borrow_mut() = Some(c));
            n
        }
        Err(e) => -(emit(e) as i32).max(1),
    }
}

#[no_mangle]
pub extern "C" fn vm_set_window(w: u32) {
    with_client(|c| c.set_window(w as usize));
}

#[no_mangle]
pub extern "C" fn vm_pick(id: i32) -> i32 {
    with_client(|c| u32::try_from(id).map(|id| c.pick(id)).unwrap_or(false)) as i32
}

#[no_mangle]
pub extern "C" fn vm_cancel() {
    with_client(|c| c.cancel());
}

/// The held card's offers against every column, as JSON. 0 when nothing is held.
#[no_mangle]
pub extern "C" fn vm_offers() -> u32 {
    match with_client(|c| c.offers()) {
        Some(s) => emit(s),
        None => 0,
    }
}

/// # Safety
/// As `vm_load`. Returns the command's length, or 0 when the drop was refused here or was a no-op.
#[no_mangle]
pub unsafe extern "C" fn vm_drop(to: i32, p: *const u8, len: usize) -> u32 {
    let intent = input(p, len).to_string();
    let Ok(to) = u8::try_from(to) else { return 0 };
    match with_client(|c| c.drop_on(to, &intent)) {
        Some(cmd) => emit(cmd),
        None => 0,
    }
}

/// # Safety
/// As `vm_load`. Returns the reply's flags (see `Client::apply`), or -1 when it could not be read.
#[no_mangle]
pub unsafe extern "C" fn vm_apply(p: *const u8, len: usize) -> i32 {
    let json = input(p, len);
    with_client(|c| c.apply(json).unwrap_or(-1))
}

/// Serializes what the view shows. Returns its length in bytes.
#[no_mangle]
pub extern "C" fn vm_snapshot() -> u32 {
    let s = with_client(|c| c.snapshot());
    emit(s)
}

/// Starts the server: `n` cards, then `warm` simulation steps so the board is lived in. Returns the card count.
#[no_mangle]
pub extern "C" fn srv_init(seed: u32, n: u32, warm: u32) -> u32 {
    let s = Server::new(seed as u64, n, warm);
    let count = s.board().cards.len() as u32;
    SERVER.with(|slot| *slot.borrow_mut() = Some(s));
    count
}

#[no_mangle]
pub extern "C" fn srv_book() -> u32 {
    let s = with_server(|s| s.book());
    emit(s)
}

/// # Safety
/// As `vm_load`. Returns the reply's length.
#[no_mangle]
pub unsafe extern "C" fn srv_handle(p: *const u8, len: usize) -> u32 {
    let json = input(p, len);
    emit_reply(with_server(|s| Some(s.handle(json))))
}

/// One bot step. Returns the reply's length, or 0 when nothing could be done.
#[no_mangle]
pub extern "C" fn srv_tick(autopilot: i32) -> u32 {
    emit_reply(with_server(|s| s.tick(autopilot != 0)))
}

#[no_mangle]
pub extern "C" fn srv_poke(id: i32) -> u32 {
    emit_reply(with_server(|s| u32::try_from(id).ok().and_then(|id| s.poke(id))))
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;

    fn card(id: u32, col: u8, claimer: u8, dep: u32) -> Card {
        Card { id, title: format!("Card {}", id), epic: 0, points: 1, col, claimer, progress: 0, dep, version: 1, moved: 0, by: None }
    }

    /// A world for one rule case: card 0 is the subject, card 1 its dependency, fillers fill a column to its limit,
    /// and `busy` makes agent 1 hold two other cards.
    fn world(col: u8, claimer: u8, dep: Option<u8>, full: Option<u8>, busy: bool) -> Board {
        let mut cards = vec![card(0, col, claimer, dep.map_or(NO_DEP, |_| 1)), card(1, dep.unwrap_or(BACKLOG), NOBODY, NO_DEP)];
        if let Some(f) = full {
            let (fc, fcl) = match f {
                BACKLOG | DONE => (f, NOBODY),
                _ => (f, 7),
            };
            let have = cards.iter().filter(|c| c.col == fc).count();
            for _ in have..LIMITS[f as usize] {
                let id = cards.len() as u32;
                cards.push(card(id, fc, fcl, NO_DEP));
            }
        }
        if busy {
            for col in [CLAIMED, PROGRESS] {
                let id = cards.len() as u32;
                cards.push(card(id, col, 1, NO_DEP));
            }
        }
        Board { cards, seq: 10 }
    }

    /// The rules written a second time as a truth table, to check `plan_move` against.
    fn expected(b: &Board, who: Actor, to: u8) -> bool {
        let c = &b.cards[0];
        let full = |col: u8| LIMITS[col as usize] > 0 && b.count(col) >= LIMITS[col as usize];
        let room = |a: u8| b.load(a) < AGENT_LIMIT;
        let mine = who == Actor::Agent(c.claimer);
        let dep_done = c.dep == NO_DEP || b.cards[c.dep as usize].col == DONE;
        match (c.col, to) {
            (DONE, _) => false,
            (BACKLOG, CLAIMED) => {
                !full(CLAIMED)
                    && match who {
                        Actor::Agent(a) => room(a),
                        Actor::Lead | Actor::Auto => (0..8).any(room),
                        Actor::Intake => false,
                    }
            }
            (CLAIMED, PROGRESS) => mine && dep_done && !full(PROGRESS),
            (PROGRESS, REVIEW) => mine && !full(REVIEW),
            (CLAIMED | PROGRESS, BACKLOG) => who.is_lead() || mine,
            (REVIEW, DONE) => who.is_lead(),
            (REVIEW, PROGRESS) => who.is_lead() && !full(PROGRESS) && room(c.claimer),
            _ => false,
        }
    }

    #[test]
    fn offer_and_transition_agree_for_every_rule_case() {
        let actors = [Actor::Lead, Actor::Auto, Actor::Intake, Actor::Agent(0), Actor::Agent(1), Actor::Agent(2)];
        let mut cases = 0;
        let mut oks = 0;
        for col in 0..5u8 {
            for claimer in [NOBODY, 0, 1] {
                // A card in Backlog has no claimer, and a card past Backlog has one.
                if (col == BACKLOG) != (claimer == NOBODY) {
                    continue;
                }
                for dep in [None, Some(DONE), Some(BACKLOG)] {
                    for full in [None, Some(CLAIMED), Some(PROGRESS), Some(REVIEW)] {
                        for busy in [false, true] {
                            let b = world(col, claimer, dep, full, busy);
                            for &who in &actors {
                                for to in 0..5u8 {
                                    cases += 1;
                                    let o = offer(&b, who, 0, to);
                                    let t = transition(&b, who, 0, Op::Move(to));
                                    match (&o, &t) {
                                        (Offer::Here, Err(_)) => assert_eq!(to, col),
                                        (Offer::Ok(_), Ok(next)) => {
                                            oks += 1;
                                            assert_eq!(next.col, to);
                                            assert_eq!(next.version, 2);
                                            assert_eq!(next.by, Some(who));
                                            assert!(expected(&b, who, to), "offer allowed what the table forbids: {:?} {:?} {}->{}", who, dep, col, to);
                                        }
                                        (Offer::No(r), Err(e)) => {
                                            assert_eq!(r, e, "offer and transition gave different reasons");
                                            if to != col {
                                                assert!(!expected(&b, who, to), "offer refused what the table allows ({}): {:?} {}->{}", r, who, col, to);
                                            }
                                        }
                                        other => panic!("offer and transition disagree: {:?}", other),
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        assert!(cases > 5000 && oks > 200, "cases {} oks {}", cases, oks);
    }

    #[test]
    fn each_rule_has_its_own_refusal_and_its_own_yes() {
        // Done is final.
        let b = world(DONE, 0, None, None, false);
        assert!(matches!(offer(&b, Actor::Lead, 0, BACKLOG), Offer::No(r) if r.starts_with("Done is final")));
        // Column WIP.
        let b = world(BACKLOG, NOBODY, None, Some(CLAIMED), false);
        assert!(matches!(offer(&b, Actor::Agent(2), 0, CLAIMED), Offer::No(r) if r == "Claimed is full (6/6)"));
        // Agent WIP.
        let b = world(BACKLOG, NOBODY, None, None, true);
        assert!(matches!(offer(&b, Actor::Agent(1), 0, CLAIMED), Offer::No(r) if r == "Bolt already holds 2 of 2 cards"));
        assert!(matches!(offer(&b, Actor::Agent(2), 0, CLAIMED), Offer::Ok(_)));
        // The Lead assigns the lightest-loaded agent, never the busy one.
        match offer(&b, Actor::Lead, 0, CLAIMED) {
            Offer::Ok(t) => assert!(t.starts_with("Assigns it to ") && !t.contains("Bolt"), "{}", t),
            o => panic!("{:?}", o),
        }
        // Only the claimer starts and submits.
        let b = world(CLAIMED, 0, None, None, false);
        assert!(matches!(offer(&b, Actor::Lead, 0, PROGRESS), Offer::No(r) if r == "Only Atlas, who claimed it, can start it"));
        assert!(matches!(offer(&b, Actor::Agent(0), 0, PROGRESS), Offer::Ok(_)));
        let b = world(PROGRESS, 0, None, None, false);
        assert!(matches!(offer(&b, Actor::Agent(1), 0, REVIEW), Offer::No(r) if r.starts_with("Only Atlas, the claimer")));
        assert!(matches!(offer(&b, Actor::Agent(0), 0, REVIEW), Offer::Ok(_)));
        // A dependency that is not Done blocks the start, and Done unblocks it.
        let b = world(CLAIMED, 0, Some(PROGRESS), None, false);
        assert!(matches!(offer(&b, Actor::Agent(0), 0, PROGRESS), Offer::No(r) if r.starts_with("Blocked: #1")));
        let b = world(CLAIMED, 0, Some(DONE), None, false);
        assert!(matches!(offer(&b, Actor::Agent(0), 0, PROGRESS), Offer::Ok(_)));
        // Only the Lead approves or sends back.
        let b = world(REVIEW, 0, None, None, false);
        assert!(matches!(offer(&b, Actor::Agent(0), 0, DONE), Offer::No(r) if r.starts_with("Only the Lead")));
        assert!(matches!(offer(&b, Actor::Lead, 0, DONE), Offer::Ok(_)));
        assert!(matches!(offer(&b, Actor::Lead, 0, PROGRESS), Offer::Ok(_)));
        // Sending back respects the claimer's own limit.
        let mut b = world(REVIEW, 1, None, None, true);
        assert!(matches!(offer(&b, Actor::Lead, 0, PROGRESS), Offer::No(r) if r == "Bolt already holds 2 of 2 cards"));
        b.cards[0].claimer = 3;
        assert!(matches!(offer(&b, Actor::Lead, 0, PROGRESS), Offer::Ok(_)));
        // Release: the claimer or the Lead.
        let b = world(PROGRESS, 0, None, None, false);
        assert!(matches!(offer(&b, Actor::Agent(1), 0, BACKLOG), Offer::No(_)));
        assert!(matches!(offer(&b, Actor::Lead, 0, BACKLOG), Offer::Ok(_)));
        assert!(matches!(offer(&b, Actor::Agent(0), 0, BACKLOG), Offer::Ok(_)));
    }

    #[test]
    fn handoff_and_progress_follow_the_agent_limit() {
        let b = world(CLAIMED, 0, None, None, true);
        // Agent 1 holds two cards, so it cannot take a third; agent 2 can.
        assert!(transition(&b, Actor::Agent(0), 0, Op::Handoff(1)).is_err());
        assert_eq!(transition(&b, Actor::Agent(0), 0, Op::Handoff(2)).unwrap().claimer, 2);
        assert!(transition(&b, Actor::Lead, 0, Op::Handoff(2)).is_err());
        let b = world(PROGRESS, 0, None, None, false);
        assert!(transition(&b, Actor::Agent(0), 0, Op::Progress(0)).is_err());
        assert_eq!(transition(&b, Actor::Agent(0), 0, Op::Progress(40)).unwrap().progress, 40);
        assert!(transition(&b, Actor::Agent(1), 0, Op::Progress(40)).is_err());
    }

    fn check_invariants(b: &Board) {
        for col in [CLAIMED, PROGRESS, REVIEW] {
            assert!(b.count(col) <= LIMITS[col as usize], "{} holds {}", COLS[col as usize], b.count(col));
        }
        for a in 0..AGENTS.len() as u8 {
            assert!(b.load(a) <= AGENT_LIMIT, "{} holds {}", agent_name(a), b.load(a));
        }
        for c in &b.cards {
            assert_eq!(c.col == BACKLOG, c.claimer == NOBODY, "card {} col {} claimer {}", c.id, c.col, c.claimer);
            if matches!(c.col, PROGRESS | REVIEW | DONE) {
                assert!(b.open_dep(c).is_none(), "card {} is in {} with #{} unfinished", c.id, COLS[c.col as usize], c.dep);
            }
        }
    }

    #[test]
    fn a_randomized_bot_run_never_breaks_a_wip_limit_or_a_dependency() {
        for seed in [1u64, 7, 20261219, 99] {
            for autopilot in [true, false] {
                let mut s = Server::new(seed, 120, 0);
                let mut done: Vec<u32> = Vec::new();
                let mut moves = 0;
                let mut waits = 0;
                for _ in 0..6000 {
                    if let Some(r) = s.tick(autopilot) {
                        match r.event.as_ref().map(|e| e.tone) {
                            Some(Tone::Move) => moves += 1,
                            Some(Tone::Wait) => {
                                waits += 1;
                                assert_eq!(r.kind, "note", "a note changes nothing");
                                assert!(r.card.is_none());
                            }
                            // Intake stops filing when the Backlog is long, so an unreviewed board does not grow without end.
                            Some(Tone::File) => assert!(s.board().count(BACKLOG) <= BACKLOG_CAP, "Backlog holds {}", s.board().count(BACKLOG)),
                            _ => {}
                        }
                    }
                    check_invariants(s.board());
                    // Done is final: once a card is Done it stays there.
                    for &id in &done {
                        assert_eq!(s.board().cards[id as usize].col, DONE);
                    }
                    done = s.board().cards.iter().filter(|c| c.col == DONE).map(|c| c.id).collect();
                }
                if autopilot {
                    assert!(moves > 500, "seed {}: only {} moves", seed, moves);
                } else {
                    // With no one to review, Review fills to its limit and the line stops behind it.
                    assert_eq!(s.board().count(REVIEW), LIMITS[REVIEW as usize], "seed {}", seed);
                    assert_eq!(s.board().count(DONE), 0, "seed {}: nothing reaches Done without the Lead", seed);
                    assert!(waits > 0, "seed {}: the stalled line said nothing", seed);
                }
            }
        }
    }

    #[test]
    fn random_commands_from_any_actor_never_break_the_rules_either() {
        let mut s = Server::new(5, 150, 300);
        let mut rng = Rng(0xDEAD_BEEF);
        let actors = [Actor::Lead, Actor::Auto, Actor::Agent(0), Actor::Agent(1), Actor::Agent(2), Actor::Agent(5), Actor::Agent(7)];
        let mut applied = 0;
        let mut refused = 0;
        for i in 0..20000 {
            let id = rng.below(s.board().cards.len() as u32);
            let c = &s.board().cards[id as usize];
            // Half the time the actor is the card's claimer, so that the rules that need one get exercised.
            let who = if c.claimer != NOBODY && rng.below(2) == 0 { Actor::Agent(c.claimer) } else { actors[rng.below(actors.len() as u32) as usize] };
            let op = match rng.below(4) {
                0 => Op::Handoff(rng.below(8) as u8),
                1 => Op::Progress((c.progress as u32 + 1 + rng.below(30)).min(100) as u8),
                _ => Op::Move(rng.below(5) as u8),
            };
            match transition(s.board(), who, id, op) {
                Ok(next) => {
                    applied += 1;
                    s.commit(who, op, next, None, "bot");
                }
                Err(_) => refused += 1,
            }
            if i % 3 == 0 {
                s.tick(i % 2 == 0);
            }
            check_invariants(s.board());
        }
        assert!(applied > 100 && refused > 500, "applied {} refused {}", applied, refused);
    }

    #[test]
    fn the_server_refuses_a_command_for_a_card_that_moved_on() {
        let mut s = Server::new(3, 80, 200);
        // A card in In progress that its claimer can still post progress on.
        let id = s.board().cards.iter().find(|c| c.col == PROGRESS && c.progress < 90).expect("a card in progress").id;
        let seen = s.board().cards[id as usize].version;
        let cmd = Command { intent: "i1".into(), id, version: seen, op: Op::Move(BACKLOG) };
        // A bot gets there first.
        s.poke(id).expect("the claimer acts");
        let r = s.handle(&serde_json::to_string(&cmd).unwrap());
        assert_eq!(r.kind, "refused");
        let who = agent_name(s.board().cards[id as usize].claimer);
        let reason = r.reason.unwrap();
        assert!(reason.starts_with(&format!("{} got there first: it is now In progress", who)), "{}", reason);
        assert!(reason.contains(&format!("you saw v{}", seen)), "{}", reason);
        assert_eq!(s.board().cards[id as usize].col, PROGRESS, "a refused command changes nothing");
        // The same command with the current version goes through.
        let cmd = Command { intent: "i2".into(), id, version: s.board().cards[id as usize].version, op: Op::Move(BACKLOG) };
        let r = s.handle(&serde_json::to_string(&cmd).unwrap());
        assert_eq!(r.kind, "applied");
        assert_eq!(s.board().cards[id as usize].col, BACKLOG);
        assert_eq!(s.board().cards[id as usize].claimer, NOBODY);
    }

    #[test]
    fn the_pages_offers_match_the_servers_verdict_and_the_board_waits_for_the_server() {
        let mut s = Server::new(11, 200, 600);
        let mut c = Client::from_book(&s.book()).unwrap();
        assert_eq!(c.board(), s.board());
        let mut checked = 0;
        for id in 0..s.board().cards.len() as u32 {
            assert!(c.pick(id));
            let offers: serde_json::Value = serde_json::from_str(&c.offers().unwrap()).unwrap();
            for o in offers["offers"].as_array().unwrap() {
                let col = o["col"].as_u64().unwrap() as u8;
                let verdict = transition(s.board(), Actor::Lead, id, Op::Move(col));
                match o["state"].as_str().unwrap() {
                    "ok" => assert!(verdict.is_ok()),
                    "no" => assert_eq!(verdict.unwrap_err(), o["text"].as_str().unwrap()),
                    "here" => assert_eq!(s.board().cards[id as usize].col, col),
                    other => panic!("{}", other),
                }
                checked += 1;
            }
            c.cancel();
        }
        assert_eq!(checked, 5 * s.board().cards.len());

        // Drag a Review card to Done: the page sends a command and its board stays put until the server answers.
        let id = s.board().cards.iter().find(|c| c.col == REVIEW).map(|c| c.id).unwrap_or_else(|| {
            // Make one: take a card in progress through submit.
            let id = s.board().cards.iter().find(|c| c.col == PROGRESS).unwrap().id;
            let who = Actor::Agent(s.board().cards[id as usize].claimer);
            let next = transition(s.board(), who, id, Op::Move(REVIEW)).unwrap();
            let r = s.commit(who, Op::Move(REVIEW), next, None, "bot");
            c.apply(&serde_json::to_string(&r).unwrap()).unwrap();
            id
        });
        assert_eq!(c.board().cards[id as usize].col, REVIEW);
        c.pick(id);
        let cmd = c.drop_on(DONE, "m1").expect("allowed");
        assert_eq!(c.board().cards[id as usize].col, REVIEW, "the client never moves a card before the server confirms");
        let snap: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(snap["intents"][0]["status"], "sending");
        let reply = s.handle(&cmd);
        c.apply(&serde_json::to_string(&reply).unwrap()).unwrap();
        assert_eq!(c.board().cards[id as usize].col, DONE);
        let snap: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(snap["intents"][0]["status"], "confirmed");
        assert_eq!(c.board(), s.board());

        // A red drop is refused on the page at once, with the rule's reason, and nothing is sent.
        c.pick(id);
        assert!(c.drop_on(BACKLOG, "m2").is_none());
        let snap: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(snap["intents"][0]["status"], "refused");
        assert!(snap["intents"][0]["reason"].as_str().unwrap().starts_with("Done is final"));
    }

    #[test]
    fn a_held_card_that_a_bot_moves_is_flagged_stale_and_its_drop_is_refused_by_the_server() {
        let mut s = Server::new(21, 200, 500);
        let mut c = Client::from_book(&s.book()).unwrap();
        let id = s.board().cards.iter().find(|c| c.col == PROGRESS && c.progress < 90).unwrap().id;
        c.pick(id);
        // The server's bot moves first, and the page hears about it while the card is still in hand.
        let r = s.poke(id).unwrap();
        c.apply(&serde_json::to_string(&r).unwrap()).unwrap();
        let offers: serde_json::Value = serde_json::from_str(&c.offers().unwrap()).unwrap();
        assert!(offers["stale"].as_str().unwrap().contains("changed it while you held it"));
        // Releasing it is still allowed by the rule on the current board, so the page sends it, and the server's
        // version check is what refuses.
        let cmd = c.drop_on(BACKLOG, "r1").expect("the rule allows a release");
        let reply = s.handle(&cmd);
        assert_eq!(reply.kind, "refused");
        assert!(reply.reason.as_deref().unwrap().contains("got there first"));
        c.apply(&serde_json::to_string(&reply).unwrap()).unwrap();
        let snap: serde_json::Value = serde_json::from_str(&c.snapshot()).unwrap();
        assert_eq!(snap["intents"][0]["status"], "refused");
    }

    #[test]
    fn the_snapshot_is_small_and_covers_all_five_columns() {
        let s = Server::new(20261219, 240, 1500);
        let c = Client::from_book(&s.book()).unwrap();
        let text = c.snapshot();
        let v: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["cols"].as_array().unwrap().len(), 5);
        assert_eq!(v["agents"].as_array().unwrap().len(), 8);
        assert!(v["total"].as_u64().unwrap() >= 240);
        assert!(text.len() < 16 * 1024, "snapshot is {} bytes", text.len());
        for (i, col) in v["cols"].as_array().unwrap().iter().enumerate() {
            let shown = col["cards"].as_array().unwrap().len();
            assert_eq!(shown + col["more"].as_u64().unwrap() as usize, col["count"].as_u64().unwrap() as usize, "column {}", i);
        }
        // The meta tables name every column and agent the snapshot indexes.
        let m: serde_json::Value = serde_json::from_str(&meta()).unwrap();
        assert_eq!(m["columns"].as_array().unwrap().len(), 5);
        assert_eq!(m["agents"].as_array().unwrap().len(), 8);
    }

    #[test]
    fn dependencies_point_backwards_and_the_run_is_deterministic() {
        let a = Server::new(42, 300, 400);
        let b = Server::new(42, 300, 400);
        assert_eq!(a.board(), b.board());
        for c in &a.board().cards {
            assert!(c.dep == NO_DEP || c.dep < c.id, "card {} depends on {}", c.id, c.dep);
        }
    }
}
