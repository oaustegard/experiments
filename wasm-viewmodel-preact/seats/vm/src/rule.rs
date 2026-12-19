//! The one rule. The page calls `offer` to decide what a buyer may click and why not; the server calls
//! `transition` to guard the commit. `transition` is `offer` followed by the write, so the two cannot disagree: the
//! tests walk every state of a small row to prove it.
//!
//! The rule set:
//!   1. Sold             a seat of the block is sold
//!   2. Held             a seat of the block is held by another buyer
//!   3. Presale          the seat's price tier is not open to the buyer's group yet (opens at 20:00)
//!   4. Access           accessible seats need an access code
//!   5. Limit 4          a buyer holds or owns at most 4 seats
//!   6. N together       a take of N seats needs N free seats side by side in one row
//!   7. Buy              only seats the buyer still holds can be bought (a hold lasts 45 s)

use crate::venue::*;

pub const LIMIT: u8 = 4;
/// The sale clock reads 19:59:44 at 0 ms, so general sale (20:00:00) opens 16 s in.
pub const OPEN_MS: u32 = 16_000;
pub const CLOCK0_S: u32 = 19 * 3600 + 59 * 60 + 44;
pub const HOLD_USER_MS: u32 = 45_000;
pub const ME: u32 = 0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Group {
    Public,
    Fan,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Buyer {
    pub id: u32,
    pub group: Group,
    pub access: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Cmd {
    Take { seat: u32, n: u8 },
    Release { seat: u32 },
    Buy { seats: Vec<u32> },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Offer {
    Enabled,
    Disabled(String),
    Hidden,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Refusal {
    Sold,
    Held,
    Presale,
    Access,
    Limit(u8),
    Together { n: u8, have: u8 },
    Mine,
    Bad,
}

impl Refusal {
    pub fn reason(&self) -> String {
        match self {
            Refusal::Sold => "Sold".into(),
            Refusal::Held => "Held by another buyer".into(),
            Refusal::Presale => "Presale: your tier opens at 20:00".into(),
            Refusal::Access => "Accessible seat: needs an access code".into(),
            Refusal::Limit(have) => format!("Limit {LIMIT} per buyer (you have {have})"),
            Refusal::Together { n, have } => format!("Not {n} together in this row (only {have} side by side)"),
            Refusal::Mine => "Already yours".into(),
            Refusal::Bad => "Not a seat".into(),
        }
    }
}

/// Which price tiers a group may buy at a given sale-clock time.
pub fn tier_open(group: Group, tier: u8, now: u32) -> bool {
    now >= OPEN_MS || (group == Group::Fan && tier <= 2)
}

/// Where a take of `n` seats anchored at `seat` would land: (first seat, count), or why it cannot.
pub fn plan_take(v: &Venue, b: &Buyer, seat: u32, n: u8, now: u32) -> Result<(u32, u32), Refusal> {
    let i = seat as usize;
    if i >= v.n || n == 0 || n > LIMIT {
        return Err(Refusal::Bad);
    }
    match v.status[i] {
        SOLD => return Err(if v.who[i] == b.id { Refusal::Mine } else { Refusal::Sold }),
        HELD => return Err(if v.who[i] == b.id { Refusal::Mine } else { Refusal::Held }),
        _ => {}
    }
    if !tier_open(b.group, v.tier[i], now) {
        return Err(Refusal::Presale);
    }
    if v.flags[i] & ACCESS != 0 && !b.access {
        return Err(Refusal::Access);
    }
    let have = v.owned(b.id);
    if have + n > LIMIT {
        return Err(Refusal::Limit(have));
    }
    let (a, e) = v.row_span(i);
    let ok = |k: usize| v.status[k] == FREE && (v.flags[k] & ACCESS == 0 || b.access);
    let n_us = n as usize;
    // The block starts at the seat when it can, otherwise it slides left to fit.
    for back in 0..n_us {
        if i < a + back {
            break;
        }
        let w = i - back;
        if w + n_us > e {
            continue;
        }
        if (w..w + n_us).all(ok) {
            return Ok((w as u32, n as u32));
        }
    }
    let (mut lo, mut hi) = (i, i);
    while lo > a && ok(lo - 1) {
        lo -= 1;
    }
    while hi + 1 < e && ok(hi + 1) {
        hi += 1;
    }
    Err(Refusal::Together { n, have: (hi - lo + 1) as u8 })
}

fn mine_held(v: &Venue, b: &Buyer, seat: u32) -> bool {
    (seat as usize) < v.n && v.status[seat as usize] == HELD && v.who[seat as usize] == b.id
}

/// What the buyer may do right now, and the reason when not.
pub fn offer(v: &Venue, b: &Buyer, cmd: &Cmd, now: u32) -> Offer {
    match cmd {
        Cmd::Take { seat, n } => match plan_take(v, b, *seat, *n, now) {
            Ok(_) => Offer::Enabled,
            Err(Refusal::Mine) => Offer::Hidden,
            Err(r) => Offer::Disabled(r.reason()),
        },
        Cmd::Release { seat } => {
            if mine_held(v, b, *seat) {
                Offer::Enabled
            } else {
                Offer::Hidden
            }
        }
        Cmd::Buy { seats } => {
            if seats.is_empty() {
                Offer::Disabled("Your cart is empty".into())
            } else if seats.iter().all(|s| mine_held(v, b, *s)) {
                Offer::Enabled
            } else {
                Offer::Disabled("Your hold expired".into())
            }
        }
    }
}

/// The commit guard. Runs `offer`, and only when it says Enabled writes the ledger. Returns the seats it changed.
pub fn transition(v: &mut Venue, b: &Buyer, cmd: &Cmd, now: u32) -> Result<Vec<u32>, String> {
    match offer(v, b, cmd, now) {
        Offer::Enabled => {}
        Offer::Disabled(r) => return Err(r),
        Offer::Hidden => return Err("Not available".into()),
    }
    match cmd {
        Cmd::Take { seat, n } => {
            let (w, len) = plan_take(v, b, *seat, *n, now).map_err(|r| r.reason())?;
            let block: Vec<u32> = (w..w + len).collect();
            for &s in &block {
                v.bump(s as usize, HELD, b.id);
            }
            Ok(block)
        }
        Cmd::Release { seat } => {
            v.bump(*seat as usize, FREE, 0);
            Ok(vec![*seat])
        }
        Cmd::Buy { seats } => {
            for &s in seats {
                v.bump(s as usize, SOLD, b.id);
            }
            Ok(seats.clone())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GROUPS: [Group; 2] = [Group::Public, Group::Fan];
    const CLOCKS: [u32; 2] = [OPEN_MS - 1, OPEN_MS];

    fn buyer(id: u32, group: Group, access: bool) -> Buyer {
        Buyer { id, group, access }
    }

    /// Every ledger state of a row of 5 seats (free, held by me, held by another, sold to me, sold to another),
    /// for 2 tiers, with or without an accessible seat, both groups and both sides of 20:00, every N and every
    /// command: the offer says Enabled exactly when the transition writes, with the same reason when it does not.
    #[test]
    fn offer_and_transition_agree_for_every_case() {
        let states: [(u8, u32); 5] = [(FREE, 0), (HELD, ME), (HELD, 9), (SOLD, ME), (SOLD, 9)];
        let mut cases = 0;
        let mut enabled = 0;
        let mut reasons = std::collections::BTreeSet::new();
        for tier in [1u8, 3] {
            for flags in [[0u8, 0, 0, 0, 0], [0, 0, ACCESS, 0, 0]] {
                for combo in 0..(5usize.pow(5)) {
                    let mut venue = Venue::from_rows(&[(tier, &flags)]);
                    let mut c = combo;
                    for s in 0..5 {
                        let (st, who) = states[c % 5];
                        c /= 5;
                        venue.set(s, st, who, 1);
                    }
                    for group in GROUPS {
                        for access in [false, true] {
                            for now in CLOCKS {
                                let who = buyer(ME, group, access);
                                let mut cmds: Vec<Cmd> = Vec::new();
                                for seat in 0..5u32 {
                                    for n in 1..=5u8 {
                                        cmds.push(Cmd::Take { seat, n });
                                    }
                                    cmds.push(Cmd::Release { seat });
                                }
                                cmds.push(Cmd::Buy { seats: vec![] });
                                cmds.push(Cmd::Buy { seats: vec![0, 1] });
                                let mine: Vec<u32> = (0..5u32).filter(|&s| mine_held(&venue, &who, s)).collect();
                                cmds.push(Cmd::Buy { seats: mine });
                                for cmd in cmds {
                                    let o = offer(&venue, &who, &cmd, now);
                                    let mut after = venue.clone();
                                    let t = transition(&mut after, &who, &cmd, now);
                                    cases += 1;
                                    match (&o, &t) {
                                        (Offer::Enabled, Ok(changed)) => {
                                            enabled += 1;
                                            assert!(!changed.is_empty());
                                            for &s in changed {
                                                assert_ne!(
                                                    (venue.status[s as usize], venue.who[s as usize]),
                                                    (after.status[s as usize], after.who[s as usize]),
                                                    "{cmd:?} claimed to change seat {s}"
                                                );
                                                assert_eq!(after.ver[s as usize], venue.ver[s as usize] + 1);
                                            }
                                            // what changed is exactly what the command asked for
                                            match &cmd {
                                                Cmd::Take { n, .. } => {
                                                    assert_eq!(changed.len(), *n as usize);
                                                    assert!(changed.windows(2).all(|w| w[1] == w[0] + 1));
                                                    assert!(changed.iter().all(|&s| after.status[s as usize] == HELD && after.who[s as usize] == ME));
                                                }
                                                Cmd::Release { .. } => assert_eq!(after.status[changed[0] as usize], FREE),
                                                Cmd::Buy { .. } => assert!(changed.iter().all(|&s| after.status[s as usize] == SOLD)),
                                            }
                                        }
                                        (Offer::Disabled(r), Err(e)) => {
                                            assert_eq!(r, e);
                                            reasons.insert(r.clone());
                                            // a refusal writes nothing
                                            assert_eq!(after.status, venue.status);
                                            assert_eq!(after.who, venue.who);
                                            assert_eq!(after.ver, venue.ver);
                                        }
                                        (Offer::Hidden, Err(_)) => {
                                            assert_eq!(after.status, venue.status);
                                        }
                                        other => panic!("offer and transition disagree on {cmd:?}: {other:?}"),
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        assert!(cases > 100_000, "{cases} cases");
        assert!(enabled > 10_000, "{enabled} enabled");
        // every refusal text the rule can give was exercised
        for want in ["Sold", "Held by another buyer", "Presale: your tier opens at 20:00", "Accessible seat: needs an access code", "Your hold expired", "Your cart is empty"] {
            assert!(reasons.contains(want), "never produced {want:?}: {reasons:?}");
        }
        assert!(reasons.iter().any(|r| r.starts_with("Not ") && r.contains("together")));
    }

    #[test]
    fn the_four_seat_limit_counts_held_and_bought() {
        let mut v = Venue::from_rows(&[(1, &[0; 12])]);
        let me = buyer(ME, Group::Fan, false);
        transition(&mut v, &me, &Cmd::Take { seat: 0, n: 2 }, 0).unwrap();
        transition(&mut v, &me, &Cmd::Buy { seats: vec![0, 1] }, 0).unwrap();
        assert_eq!(offer(&v, &me, &Cmd::Take { seat: 4, n: 3 }, 0), Offer::Disabled("Limit 4 per buyer (you have 2)".into()));
        transition(&mut v, &me, &Cmd::Take { seat: 4, n: 2 }, 0).unwrap();
        assert_eq!(offer(&v, &me, &Cmd::Take { seat: 8, n: 1 }, 0), Offer::Disabled("Limit 4 per buyer (you have 4)".into()));
        transition(&mut v, &me, &Cmd::Release { seat: 4 }, 0).unwrap();
        assert_eq!(offer(&v, &me, &Cmd::Take { seat: 8, n: 1 }, 0), Offer::Enabled);
    }

    #[test]
    fn presale_opens_tiers_by_group() {
        let v = Venue::from_rows(&[(0, &[0; 3]), (2, &[0; 3]), (3, &[0; 3])]);
        let fan = buyer(ME, Group::Fan, false);
        let public = buyer(ME, Group::Public, false);
        let take = |seat| Cmd::Take { seat, n: 1 };
        assert_eq!(offer(&v, &fan, &take(0), 1000), Offer::Enabled);
        assert_eq!(offer(&v, &fan, &take(3), 1000), Offer::Enabled);
        assert_eq!(offer(&v, &fan, &take(6), 1000), Offer::Disabled("Presale: your tier opens at 20:00".into()));
        assert_eq!(offer(&v, &public, &take(0), 1000), Offer::Disabled("Presale: your tier opens at 20:00".into()));
        assert_eq!(offer(&v, &public, &take(6), OPEN_MS), Offer::Enabled);
    }

    #[test]
    fn a_block_slides_left_to_fit_and_reports_the_run() {
        let mut v = Venue::from_rows(&[(1, &[0; 6])]);
        let me = buyer(ME, Group::Fan, false);
        v.set(1, SOLD, 9, 1);
        // seats 2..5 are free: a take of 3 anchored at 5 slides left to 3..5
        assert_eq!(plan_take(&v, &me, 5, 3, 0), Ok((3, 3)));
        assert_eq!(plan_take(&v, &me, 3, 3, 0), Ok((3, 3)));
        assert_eq!(plan_take(&v, &me, 2, 4, 0), Ok((2, 4)));
        assert_eq!(plan_take(&v, &me, 0, 2, 0), Err(Refusal::Together { n: 2, have: 1 }));
        assert_eq!(plan_take(&v, &me, 1, 2, 0), Err(Refusal::Sold));
    }
}
