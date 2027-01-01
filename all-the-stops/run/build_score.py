#!/usr/bin/env python3
"""Build web/score.json: BWV 614 and BWV 615 from Mutopia's LilyPond sources, as an organist's key presses.

The notes come from a small parser of the .ly voices (so that voices sharing a staff stay apart), and every onset and
written length is checked against the MIDI file that Mutopia rendered from the same source. Then tempo, articulation,
ornaments and registration are added. Any failed check raises.

Times in the score are quarter notes from the start. voice: 0 soprano, 1 alto, 2 tenor, 3 bass, 4 pedal.
"""
import json, random, re
from collections import Counter, defaultdict
from fractions import Fraction as F
from pathlib import Path

import mido

HERE = Path(__file__).resolve().parent
SRC = HERE / "score_sources"
OUT = HERE.parent / "web" / "score.json"
PED, HW, OW = 0, 1, 2
RANGE = [(36, 65), (36, 89), (36, 89)]
NAMES = "C C# D Eb E F F# G G# A Bb B".split()
STOP_IDS = re.findall(r'^  S\("([\w-]+)"', (HERE.parent / "web" / "stops.js").read_text(), re.M)
assert len(STOP_IDS) == 24, STOP_IDS


def name(m):
    return f"{NAMES[m % 12]}{m // 12 - 1}"


def check(ok, msg):
    if not ok:
        raise SystemExit("CHECK FAILED: " + msg)


# ---------------------------------------------------------------- LilyPond

STEP_IT = {"do": 0, "re": 1, "mi": 2, "fa": 3, "sol": 4, "la": 5, "si": 6}
STEP_DE = {"c": 0, "d": 1, "e": 2, "f": 3, "g": 4, "a": 5, "h": 6}
SEMI = [0, 2, 4, 5, 7, 9, 11]
ORN = {"trill", "prall", "mordent", "downmordent", "prallprall", "fermata", "ufermata", "laissezVibrer"}
TOKEN = re.compile(r"""\\[A-Za-z]+ | <<|>>|[{}<>~|\[\]()^_] | "[^"]*" | [a-zA-Z]+[',]*[!?]?[',]*\d*\.* | \d+\.* | \S""", re.X)


def voice_source(text, var):
    """The body of `var = ... { ... }`, without comments and layout tweaks."""
    text = re.sub(r"%.*", "", text)
    start = re.search(rf"^{var}\s*=", text, re.M).end()
    i = text.index("{", start)
    depth, j = 0, i
    while True:
        depth += {"{": 1, "}": -1}.get(text[j], 0)
        j += 1
        if depth == 0:
            break
    body = text[start:j]
    body = re.sub(r'\^\\markup\s*\{\\musicglyph #"scripts\.(\w+)"\}', r" \\\1 ", body)
    return re.sub(r"(\\once\s*)?\\override\s+[\w.]+\s+#'[\w-]+\s*=\s*#\s*('\([^)]*\)|-?[\d.]+)", " ", body)


class Parser:
    def __init__(self, text, var, german):
        self.tok = TOKEN.findall(voice_source(text, var))
        self.german, self.i, self.t = german, 0, F(0)
        self.last, self.dur, self.notes, self.repeat = None, F(1), [], None
        self.grace = False

    def pitch(self, s):
        m = re.match(r"([a-z]+)([!?]?)([',]*)([!?]?)([',]*)", s)
        word, marks = m[1], m[3] + m[5]
        if self.german:
            step, alt = (6, -1) if word == "b" else (STEP_DE[word[0]], {"": 0, "is": 1, "es": -1}[word[1:]])
        else:
            stem = next(k for k in ("sol", "do", "re", "mi", "fa", "la", "si") if word.startswith(k))
            step, alt = STEP_IT[stem], {"": 0, "d": 1, "b": -1}[word[len(stem):]]
        octv = marks.count("'") - marks.count(",")
        if self.last is None:
            d = step + 7 * (4 + octv)                    # absolute: c = C3 in MIDI 48
        else:
            d = step + 7 * ((self.last - step + 3) // 7) + 7 * octv
        self.last = d
        return SEMI[d % 7] + 12 * (d // 7) + alt

    def length(self, s):
        m = re.search(r"(\d+)(\.*)$", s)
        if m:
            base = F(4, int(m[1]))
            self.dur = sum((base / 2 ** k for k in range(len(m[2]) + 1)), F(0))
        return self.dur

    def add(self, pitches, d):
        for p in pitches:
            self.notes.append({"t": self.t, "d": d, "p": p, "tie": False, "orn": []})
        self.recent = self.notes[len(self.notes) - len(pitches):]
        self.t += d

    def music(self, until=None):
        while self.i < len(self.tok):
            k = self.tok[self.i]
            self.i += 1
            if k == until:
                return
            if k == "{":
                self.music("}")
            elif k == "<<":
                t0, end = self.t, self.t
                while self.tok[self.i] != ">>":
                    check(self.tok[self.i:self.i + 3] == ["\\new", "Voice", "{"], "unexpected simultaneous music")
                    self.i += 3
                    self.t = t0
                    self.music("}")
                    end = max(end, self.t)
                self.i, self.t = self.i + 1, end
            elif k == "<":
                chord = []
                first = None
                while self.tok[self.i] != ">":
                    chord.append(self.pitch(self.tok[self.i]))
                    first = self.last if first is None else first
                    self.i += 1
                self.i += 1
                self.last = first
                d = self.length(self.tok[self.i])
                self.i += 1
                self.add(chord, d)
            elif k == "~":
                for n in self.recent:
                    n["tie"] = True
            elif k == "\\relative":
                self.last = None
                self.pitch(self.tok[self.i])
                self.i += 1
            elif k == "\\repeat":
                check(self.tok[self.i:self.i + 3] == ["volta", "2", "{"], "unexpected repeat")
                self.i += 3
                a = self.t
                self.music("}")
                self.repeat = (a, self.t)
            elif k == "\\partial":
                self.i += 1
            elif k == "\\change":
                self.i += 4
            elif k in ("\\clef", "\\new"):
                self.i += 1
            elif k == "\\appoggiatura":
                self.pitch(self.tok[self.i])
                self.i += 1
            elif k == "\\rest":
                n = self.notes.pop()
            elif k.startswith("\\"):
                if k[1:] in ORN:
                    for n in self.recent:
                        n["orn"].append(k[1:])
                        if k == "\\laissezVibrer":
                            n["tie"] = True
            elif re.match(r"[rsR]\d*\.*$", k):
                self.t += self.length(k)
                self.recent = []
            elif re.match(r"[a-z]", k):
                p = self.pitch(k)
                self.add([p], self.length(k))
            else:
                check(k in "|[]()^_" or k[0] == '"', f"unknown token {k!r}")
        return self


def parse(text, var, german):
    return Parser(text, var, german).music()


def join_ties(notes):
    """Merge tied notes. Same voice first; the tie out of the repeat's last bar may land in another voice."""
    notes = sorted(notes, key=lambda n: (n["t"], n["p"]))
    out, gone = [], set()
    for a, n in enumerate(notes):
        if a in gone:
            continue
        n = dict(n)
        while n["tie"]:
            nxt = [b for b, m in enumerate(notes) if b not in gone and m["t"] == n["t"] + n["d"] and m["p"] == n["p"]
                   and (m["v"] == n["v"] or n["cross"])]
            if not nxt:
                check("laissezVibrer" in n["orn"] or n["t"] + n["d"] == 372, f"tie to nowhere at {float(n['t'])} {name(n['p'])}")
                break
            b = min(nxt, key=lambda b: notes[b]["v"] != n["v"])
            gone.add(b)
            m = notes[b]
            n["d"] += m["d"]
            n["tie"], n["cross"] = m["tie"], m["cross"]
            n["orn"] = n["orn"] + m["orn"]
        out.append(n)
    return out


def midi_notes(path, track):
    m = mido.MidiFile(path)
    t, on, out = 0, defaultdict(list), []
    for x in m.tracks[track]:
        t += x.time
        if x.type == "note_on" and x.velocity:
            on[x.note].append(t)
        elif x.type in ("note_off", "note_on"):
            out.append((F(on[x.note].pop(0), m.ticks_per_beat), F(t, m.ticks_per_beat), x.note))
    check(not any(on.values()), f"hanging notes in {path.name} track {track}")
    return sorted(out)


# ---------------------------------------------------------------- time

class Clock:
    """Score position (quarters) -> seconds. slow: (from, peak, to, amount) stretches; breath: {position: seconds}."""
    N = 96

    def __init__(self, length, total, slow, breath):
        w = []
        for i in range(int(length * self.N)):
            q = (i + .5) / self.N
            f = 1.0
            for a, p, b, amt in slow:
                if a < q <= p:
                    f += amt * ((q - a) / (p - a)) ** 1.6
                elif p < q < b:
                    f += amt * (1 - (q - p) / (b - p)) ** 1.6
            w.append(f / self.N)
        self.base = (total - sum(breath.values())) / sum(w)
        self.cum = [0.0]
        for x in w:
            self.cum.append(self.cum[-1] + x * self.base)
        self.breath = breath

    def __call__(self, q, before=False):
        """before=True: the moment the sound of a note ending at q stops, i.e. ahead of a breath placed at q."""
        x = float(q) * self.N
        i = min(int(x), len(self.cum) - 2)
        s = self.cum[i] + (self.cum[i + 1] - self.cum[i]) * (x - i)
        return s + sum(v for b, v in self.breath.items() if b < q or (b == q and not before))


# ---------------------------------------------------------------- ornaments (seconds)

def alternate(t0, t1, seq, lens):
    """Play the keys in seq for the lengths in lens; the last key is held to t1."""
    out, t = [], t0
    for k, d in zip(seq[:-1], lens):
        out.append([t, t + d - .004, k])
        t += d
    check(t1 - t > .05, f"ornament does not fit in {t1 - t0:.3f} s")
    return out + [[t, t1, seq[-1]]]


def trill(t0, t1, main, upper, until, first, slow, fast, ease_out=0.0):
    """Upper note first, on the beat and leaned on; quickens from slow to fast, optionally relaxing; rests on main."""
    lens, t = [first], first
    while True:
        x = min(1, t / until)
        d = slow + (fast - slow) * min(1, x / .6)
        if x > .65:
            d += ease_out * (x - .65) / .35
        if t + d > until and len(lens) % 2 == 1:
            break
        lens.append(d)
        t += d
    return alternate(t0, t1, [upper, main] * ((len(lens) + 1) // 2), lens)


# ---------------------------------------------------------------- keys

def settle(keys, gap):
    """One key of one manual can only go down when it is up: merge unisons, shorten what is struck again."""
    merged, by = 0, defaultdict(list)
    for k in keys:
        by[k["div"], k["p"]].append(k)
    out = []
    for ks in by.values():
        ks.sort(key=lambda k: (k["on"], k["v"]))
        row = []
        for k in ks:
            if row and k["q"] == row[-1]["q"] and not k["o"] and not row[-1]["o"]:
                row[-1]["off"] = max(row[-1]["off"], k["off"])
                merged += 1
                continue
            if row and row[-1]["off"] > k["on"] - gap:
                p = row[-1]
                if p["off"] > k["on"] + .03:             # another voice was still holding it: the new key carries on
                    k["off"] = max(k["off"], p["off"])
                p["off"] = max(k["on"] - gap, p["on"] + .5 * (k["on"] - p["on"]))
            row.append(k)
        out += row
    return sorted(out, key=lambda k: (k["on"], k["p"])), merged


def verify(title, keys, counts, sources, added, merged):
    print(f"\n== {title}: self-check")
    for v, n in sorted(sources.items()):
        want = n + added[v]
        print(f"   voice {v}: source {n} + ornament notes {added[v]} = {want}; played {counts[v]}")
        check(counts[v] == want, f"{title} voice {v}: {counts[v]} played, {want} expected")
    check(len(keys) == sum(counts.values()) - merged, f"{title}: notes lost")
    last = {}
    for on, off, p, div, v in keys:
        lo, hi = RANGE[div]
        check(lo <= p <= hi, f"{name(p)} outside division {div}")
        check(off - on >= .035, f"{name(p)} at {on} lasts {off - on:.4f}")
        check(on >= last.get((div, p), -1) + .02, f"{name(p)} on division {div} struck at {on}, held to {last.get((div, p))}")
        last[div, p] = off
    first, end = keys[0][0], max(k[1] for k in keys)
    opening = [k for k in keys if k[0] < first + .03]
    final = sorted({k[2] for k in keys if k[1] > end - .5})
    print("   first sonority:", " ".join(name(k[2]) for k in opening), "| last sonority:", " ".join(map(name, final)))
    print(f"   {len(keys)} keys ({merged} unisons shared), {end:.2f} s, shortest key {min(k[1] - k[0] for k in keys):.3f} s")
    return final


def show(title, notes, voices, bars, labels):
    print(f"\n== {title}: first bars as parsed (note:length in quarters)")
    for n, (a, b) in enumerate(bars):
        print(f"   {'upbeat' if b - a == 1 else 'bar ' + str(n if bars[0][1] == 1 else n + 1)}")
        for v in voices:
            row = [f"{float(x['t'] - a):g}:{name(x['p'])}:{float(x['d']):g}" + "".join("*" + o for o in x["orn"])
                   for x in notes if x["v"] == v and a <= x["t"] < b]
            print(f"     {labels[v]:8s}", " ".join(row) or "-")


def jitter(rng, s):
    return max(-2 * s, min(2 * s, rng.gauss(0, s)))


def rounded(keys):
    t0 = min(k["on"] for k in keys)
    check(abs(t0) < .05, f"starts at {t0}")
    return sorted([round(max(0, k["on"]), 4), round(k["off"], 4), k["p"], k["div"], k["v"]] for k in keys)


def onset_lens(ns):
    return sorted((n["t"], n["p"]) for n in ns)


# ---------------------------------------------------------------- BWV 614

def bwv614():
    text = (SRC / "Das_alte_Jahr.ly").read_text()
    midi = SRC / "Das_alte_Jahr.mid"
    var = {0: ("choralmidi", 1), 1: ("altomidi", 3), 2: ("tenormidi", 5), 4: ("pedalemidi", 7)}
    printed = {0: "choral", 1: "alto", 2: "tenor", 4: "pedale"}
    div = {0: OW, 1: HW, 2: HW, 4: PED}
    notes, source = [], {}
    for v, (name_, track) in var.items():
        ns = parse(text, name_, False).notes
        for n in ns:
            n["v"], n["cross"] = v, False
        ns = join_ties(ns)
        mid = midi_notes(midi, track)
        check(sorted((n["t"], n["t"] + n["d"], n["p"]) for n in ns) == mid, f"614 voice {v}: .ly and .mid differ")
        if track < 7:
            check([(a, b, p + 12) for a, b, p in mid] == midi_notes(midi, track + 1), f"614 track {track + 1} is no octave copy")
        pr = parse(text, printed[v], False).notes
        for n in pr:
            n["v"], n["cross"] = v, False
        pr = join_ties(pr)
        a, b = set(onset_lens(ns)), set(onset_lens(pr))
        if a != b:
            print(f"614 voice {v}: playback voice differs from the printed voice:",
                  "only played", [(float(t), name(p)) for t, p in sorted(a - b)],
                  "only printed", [(float(t), name(p)) for t, p in sorted(b - a)])
        ornaments = lambda l: [(float(n["t"]), name(n["p"]), o) for n in l for o in n["orn"] if "fermata" not in o]
        if v == 0:
            print("614 ornaments, playback voice:", ornaments(ns))
            print("614 ornaments, printed voice: ", ornaments(pr))
        source[v] = len(mid)
        notes += ns
    show("BWV 614", notes, [0, 1, 2, 4], [(0, 1), (1, 5), (5, 9), (9, 13), (13, 17)], {0: "soprano", 1: "alto", 2: "tenor", 4: "pedal"})

    bar = lambda b, beat=1: 1 + 4 * (b - 1) + beat - 1
    ends = [bar(2, 3), bar(4, 3), bar(6, 3), bar(8, 3), bar(10, 3)]
    slow = [(e - 1.5, e + .6, e + 1.5, a) for e, a in zip(ends, (.13, .16, .17, .15, .2))]
    slow += [(0, .01, 1.2, .1), (bar(12) - 2, 47.5, 48, .75)]
    breath = {bar(3): .1, bar(4, 4): .16, bar(6, 4): .16, bar(8, 4): .14, bar(10, 4): .2}
    hold = 5.2
    clock = Clock(F(95, 2), 140 - hold, slow, breath)
    final = clock(F(95, 2)) + hold

    def at(q, before=False):
        return final if q == 48 else clock(q, before)

    rng = random.Random(614)
    keys, added, counts, done = [], Counter(), Counter(), []
    UP = {64: 65, 72: 74, 71: 72, 68: 69, 65: 67}        # the neighbours at each place are natural (A minor / D minor)
    LOW = {69: 67, 67: 65, 65: 64}
    for v in var:
        line = [n for n in notes if n["v"] == v]
        for i, n in enumerate(line):
            end = n["t"] + n["d"]
            on = at(n["t"]) + (0 if n["t"] == 0 else jitter(rng, .005))
            off = at(end, before=True)
            if i + 1 < len(line) and line[i + 1]["t"] == end:    # legato to the next key, unless it is the same one
                off -= .1 if line[i + 1]["p"] == n["p"] else .012
                if end in breath:
                    off -= .05
            if end == 48:
                off = final + {0: 0, 1: -.03, 2: -.05, 4: .04}[v]
            p, D = n["p"], off - on
            kind = next((o for o in n["orn"] if "fermata" not in o), None)
            if kind == "trill" and end == 48:
                played = trill(on, off, p, UP[p], 2.3, .34, .175, .115, .07)
            elif kind == "trill":
                played = trill(on, off, p, UP[p], .66 * D, .25, .15, .1, .03)
            elif kind == "prall" and D > .9:
                played = trill(on, off, p, UP[p], .72, .16, .125, .105)
            elif kind == "prall":
                played = alternate(on, off, [UP[p], p, UP[p], p], [.125, .105, .1])
            elif kind == "mordent":
                played = alternate(on, off, [p, LOW[p], p], [.14, .12])
            elif kind == "downmordent":                  # Bach's "Doppelt-Cadence und Mordant", from above
                u, l = UP[p], LOW[p]
                played = alternate(on, off, [u, p, l, p, u, p, u, p, u, p, l, p], [.2, .145, .145, .14, .13, .12, .11, .105, .105, .11, .13])
            else:
                check(kind is None, f"ornament {kind}")
                played = [[on, off, p]]
            if kind:
                done.append(f"{kind} {name(p)} at {on:.1f}s: {' '.join(name(k[2])[:-1] for k in played)}")
            added[v] += len(played) - 1
            counts[v] += len(played)
            keys += [{"on": a, "off": b, "p": k, "div": div[v], "v": v, "q": n["t"], "o": bool(kind)} for a, b, k in played]
    keys, merged = settle(keys, .06)
    out = rounded(keys)
    print("\n".join(["614 realised:"] + ["   " + d for d in done]))
    last = verify("BWV 614", out, counts, source, added, merged)
    check({p % 12 for p in last} == {4, 8, 11} and last[0] % 12 == 4, "614 does not end on E major")
    on = {"ow-ged8", "ow-princ4", "ow-sesq", "hw-rohr8", "pd-sub16", "pd-oct8"}
    return {
        "id": "bwv614", "title": "Das alte Jahr vergangen ist", "english": "The old year has passed away", "opus": "BWV 614",
        "credit": "J. S. Bach, Orgelbüchlein. Notes typeset by Gérard Gréco for the Mutopia Project (mutopiaproject.org, no. 849), CC BY-SA 2.5; timing, ornaments and registration added.",
        "duration": max(k[1] for k in out), "notes": out,
        "stops": [[0, s, s in on] for s in STOP_IDS],
        "bars": [round(at(bar(b)), 4) for b in range(1, 13)],
        "sections": [[round(at(q), 4), s] for q, s in [
            (0, "First line"), (bar(3), "First line again"), (bar(4, 4), "Second line"), (bar(6, 4), "Third line"),
            (bar(8, 4), "Fourth line"), (bar(10, 4), "Last line"), (F(95, 2), "E major")]],
    }


# ---------------------------------------------------------------- BWV 615

def bwv615():
    text = (SRC / "bwv615.ly").read_text()
    midi = SRC / "bwv615.mid"
    notes, span = [], None
    for v, var in enumerate(["sopran", "alt", "tenor", "bass", "pedal"]):
        p = parse(text, var, True)
        check(p.repeat == (228, 300) and p.t == 306, f"615 {var}: repeat {p.repeat}, length {p.t}")
        a, b = p.repeat
        for n in p.notes:
            for shift in ([0, 72] if a <= n["t"] < b else [72] if n["t"] >= b else [0]):   # play bars 39-50 twice
                notes.append(dict(n, t=n["t"] + shift, v=v, cross="laissezVibrer" in n["orn"]))
    div = {0: HW, 1: HW, 2: HW, 3: HW, 4: PED}
    plain = [dict(n, tie=n["tie"] and not n["cross"]) for n in notes]        # Mutopia's MIDI does not play the l.v. tie
    plain = join_ties(plain)
    tr = {k: midi_notes(midi, k) for k in range(1, 6)}
    tr[2] = sorted(tr[1] + tr[2])                        # the tenor changes staff, so both hands are compared as one
    for track, vs in {2: (0, 1, 2, 3), 4: (4,)}.items():
        where = "pedal" if track == 4 else "manuals"
        mine = Counter(onset_lens([n for n in plain if n["v"] in vs]))
        theirs = Counter((a, p) for a, b, p in tr[track])
        if mine != theirs:
            d1, d2 = mine - theirs, theirs - mine
            print(f"615 {where}: {len(d1)} in .ly only {[(float(t / 6) + 1, name(p), c) for (t, p), c in d1.items()]},",
                  f"{len(d2)} in .mid only {[(float(t / 6) + 1, name(p), c) for (t, p), c in d2.items()]}")
            sounding = lambda t, p: sum(n["p"] == p and n["t"] <= t < n["t"] + n["d"] for n in plain if n["v"] in vs)
            check(not d2 and all(sounding(t, p) > 1 for t, p in d1), f"615 {where}: .ly and .mid differ")
            print("    each of those strikes a key that another voice already holds, which LilyPond's MIDI leaves out")
        lens = lambda l: Counter(l)
        x = lens((n["t"], n["t"] + n["d"], n["p"]) for n in plain if n["v"] in vs) - lens(tr[track])
        print(f"615 {where}: {sum(theirs.values())} notes, written lengths that the .mid cuts (same key in two voices): {sum(x.values())}")
    check([(a, b, p - 12) for a, b, p in tr[5]] != tr[4] and [(a, b, p + 12) for a, b, p in tr[5]] == tr[4], "615 track 5 is no octave copy")
    alt = Counter((n["t"], n["p"] + 12) for n in plain if n["v"] == 1)
    check(alt == Counter((a, p) for a, b, p in tr[3]), "615 track 3 is no octave copy of the alto")
    check([(a + 72, p) for a, b, p in tr[4] if 228 <= a < 300] == [(a, p) for a, b, p in tr[4] if 300 <= a < 372], "615 repeat is not played twice")
    source = Counter(n["v"] for n in plain)
    notes = join_ties(notes)
    lv = Counter(source)
    lv.subtract(Counter(n["v"] for n in notes))
    print("615 notes absorbed by the tie across the repeat:", {k: c for k, c in lv.items() if c})
    source = Counter(n["v"] for n in notes)
    show("BWV 615", notes, range(5), [(6 * k, 6 * k + 6) for k in range(4)], ["soprano", "alto", "tenor", "bass", "pedal"])

    bar = lambda b, beat=1: 6 * (b - 1) + beat - 1       # beat in quarters, 1-6; bars 51-62 are 39-50 again, 63 the end
    joints = {9: .05, 13: .06, 18: .05, 26: .05, 31: .03, 39: .08, 45: .03, 51: .1}
    slow = [(bar(b) - 3, bar(b), bar(b) + 1, a) for b, a in joints.items()]
    slow += [(0, .01, 3, .05), (bar(61, 4), bar(63) - .01, bar(63), .55)]
    breath = {bar(b): v for b, v in {9: .03, 13: .05, 18: .04, 26: .04, 39: .07, 51: .09, 63: .12}.items()}
    hold = 5.2
    clock = Clock(bar(63), 152 - hold, slow, breath)
    final = clock(bar(63)) + hold

    rng = random.Random(615)
    UP = {48: 50, 60: 62, 72: 74, 68: 69, 71: 72, 62: 64, 66: 67, 57: 59, 64: 66}
    keys, added, counts, done = [], Counter(), Counter(), []
    for v in range(5):
        line = sorted((n for n in notes if n["v"] == v), key=lambda n: (n["t"], n["p"]))
        for n in line:
            end = n["t"] + n["d"]
            on = clock(n["t"]) + (0 if n["t"] == 0 else jitter(rng, .0035))
            p, d = n["p"], n["d"]
            if end == bar(64):
                off = final + [0, -.02, -.03, -.01, .03][v]
            else:
                W = clock(end, before=True) - on
                strong = n["t"] % 1 == 0
                if v == 4:
                    part = .74 if d <= F(1, 2) else .76 if d <= 1 else .88
                    part -= 0 if strong else .05
                else:
                    part = .78 if d < F(1, 2) else (.86 if strong else .77) if d == F(1, 2) else .84 if d <= 1 else .88 if d <= 2 else .91
                off = on + max(W * part, W - .16)        # long notes lose at most 0.16 s
                nxt = next((m for m in line if m["t"] == end and m["p"] == p), None)
                if nxt:
                    off = min(off, on + W - .09)
            if "prallprall" in n["orn"]:                 # upper note first; the written sixteenths are its termination
                off = clock(end, before=True) - .012
                W = off - on
                first, step = (.1, .08) if v != 4 else (.11, .088)
                played = alternate(on, off, [UP[p], p] * 3, [first, step, step * .97, step * .95, step * .95])
                done.append(f"prallprall {name(p)} voice {v} bar {float(n['t'] / 6) + 1:.2f}: {' '.join(name(k[2])[:-1] for k in played)}")
            else:
                played = [[on, off, p]]
            added[v] += len(played) - 1
            counts[v] += len(played)
            keys += [{"on": a, "off": b, "p": k, "div": div[v], "v": v, "q": n["t"], "o": len(played) > 1} for a, b, k in played]
    keys, merged = settle(keys, .07)
    out = rounded(keys)
    print("\n".join(["615 realised:"] + ["   " + d for d in done]))
    last = verify("BWV 615", out, counts, source, added, merged)
    check({p % 12 for p in last} == {7, 11, 2} and last[0] == 43, "615 does not end on G major over G2")

    reeds = ["hw-tromp8", "ow-krumm8", "pd-pos16", "pd-tromp8"]
    bright = ["hw-mix", "ow-cymb"]
    plan = [
        (bar(13), [], reeds + bright + ["zimbel"]),                              # pedal silent: principals and flutes
        (bar(18), bright + ["pd-tromp8"], []),                                   # the ground returns
        (bar(26), ["hw-tromp8", "ow-krumm8", "pd-pos16"], []),                   # second verse
        (bar(39), [], reeds + bright + ["couple", "hw-bord16", "hw-quint", "ow-sesq", "pd-chor4"]),   # echoes
        (bar(44), ["couple", "hw-quint", "pd-chor4"], []),
        (bar(46), ["ow-sesq", "ow-cymb"], []),
        (bar(49), ["hw-mix", "hw-bord16", "pd-tromp8"], []),
        (bar(51), reeds[:3] + ["zimbel"], []),                                   # the repeat: everything
    ]
    stops = [[0, s, True] for s in STOP_IDS]
    drawn = set(STOP_IDS)
    for q, pull, push in plan:
        t = round(clock(q) - .05, 4)
        for ids, state in ((push, False), (pull, True)):
            for s in ids:
                check((s in drawn) != state, f"stop {s} at bar {q / 6 + 1} is already {state}")
                (drawn.add if state else drawn.remove)(s)
                stops.append([t, s, state])
    check(drawn == set(STOP_IDS), f"not full organ at the end: {set(STOP_IDS) - drawn}")
    return {
        "id": "bwv615", "title": "In dir ist Freude", "english": "In Thee is gladness", "opus": "BWV 615",
        "credit": "J. S. Bach, Orgelbüchlein. Notes typeset by Urs Metzger for the Mutopia Project (mutopiaproject.org, no. 1088), CC BY-SA 3.0; timing, ornaments and registration added.",
        "duration": max(k[1] for k in out), "notes": out, "stops": stops,
        "bars": [round(clock(bar(b)), 4) for b in range(1, 64)],
        "sections": [[round(clock(q), 4), s] for q, s in [
            (0, "Full organ"), (bar(9), "In dir ist Freude"), (bar(13), "O du süßer Jesu Christ"), (bar(18), "The ground returns"),
            (bar(26), "Durch dich wir haben"), (bar(39), "Hilfest von Schanden"), (bar(51), "Zu deiner Güte"), (bar(63), "G major")]],
    }


if __name__ == "__main__":
    pieces = [bwv614(), bwv615()]
    OUT.write_text(json.dumps({"pieces": pieces}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("\nwrote", OUT, OUT.stat().st_size, "bytes;", ", ".join(f"{p['opus']} {p['duration']:.2f} s" for p in pieces))
