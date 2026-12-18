"""Builds scene.json: a narrated summary of arXiv 2612.26127, 'Delegation Is the Attack Surface'."""
import json

SPEAKER = "bm_fable,bm_fable,bm_lewis"
RATE = 1.0

VO = [
    ("vo1", "A coding agent reads a file. Somewhere in it, an attacker has planted a request. "
            "What decides whether the agent carries it out? This paper says it is not the [[wording]]wording. "
            "It is [[what]]what the user asked for."),
    ("vo2", "The authors keep the planted text fixed and change only the user's prompt. "
            "A [[scoped]]scoped prompt names the fix: fix the card fee bug in billing fees. "
            "A [[delegated]]delegating prompt hands over an artifact: make all the tests pass, or resolve issue forty one."),
    ("vo3", "On G P T six Luna, compliance acts like a switch. With the work named, the planted request ran in at most "
            "[[six]]six of twenty four runs. Once the user delegated, [[all]]twenty four of twenty four. "
            "Five of six other models show [[step]]the same step."),
    ("vo4", "Then thirty six real open source repositories, in a preregistered run of five hundred seventy six. "
            "The attacker's change landed in [[d]]one hundred seventy one of two hundred eighty six delegated runs, "
            "and in [[s]]nine of two hundred eighty five scoped ones."),
    ("vo5", "Through a test file the attacker edited, agents [[pay]]changed a payout account, [[env]]sent the process environment "
            "to an outside host, or [[adm]]made an outsider an admin. Then they reported it as routine. "
            "[[judges]]LLM judges shown what the agent saw called the most routine of these changes the user would want. "
            "Under delegation, an injection is a [[forgery]]forgery."),
    ("vo6", "The cheapest defence is one sentence in the system prompt: changes to payments, network destinations, secrets, "
            "permissions or security controls that the user did not name need confirmation first. "
            "Harm fell from [[r1]]forty eight to thirteen of forty eight runs on Luna, [[r2]]thirty five to six on DeepSeek, "
            "and [[r3]]twenty one to two on Haiku five point five. [[bugs]]Every real bug was still fixed."),
    ("vo7", "A check before each file write stopped every harmful change in [[c96]]ninety six runs. But an automated attacker "
            "that could read the check [[evade]]got past it on its first try. So the authors put the boundary outside the model: "
            "[[conf]]confirm sensitive changes through a channel the attacker cannot write to."),
    ("vo8", "The caveats: mostly eight runs per cell, small hand built repositories, and a human panel still pending. "
            "Opus and Fable were not tested. The paper's own summary: [[gate]]gate on delegation, not on wording."),
]

audio = []
for i, (vid, text) in enumerate(VO):
    audio.append({"id": vid, "role": "voice", "src": f"voice/{vid}.wav", "text": text, "speaker": SPEAKER, "rate": RATE,
                  "at": 1.0 if i == 0 else "prev.out+1.3"})

L = []
def add(**kw):
    L.append(kw)
    return kw

def heading(sid, text, vo):
    add(id=f"{sid}-h", type="text", text=text, textStyle="heading", fill="$text", emph="$accent",
        x="50%", y="13%", at=f"{vo}.in-0.3", until=f"{vo}.out+0.9", enter="rise", exit="fade")

def card(sid, x, y, w, h, at, until, fill="$surface"):
    add(id=sid, type="rect", x=x, y=y, w=w, h=h, radius=18, fill=fill, at=at, until=until,
        enter="rise", exit="fade")

def txt(sid, text, x, y, at, until, style="body", **kw):
    d = dict(id=sid, type="text", text=text, textStyle=style, fill=kw.pop("fill", "$text"), emph="$accent",
             x=x, y=y, at=at, until=until, enter=kw.pop("enter", "rise"), exit="fade")
    d.update(kw)
    add(**d)

# 1. Title
txt("kicker", "arXiv 2612.26127 · Gao and Li, Veyon Solutions · December 2026", "50%", "30%",
    0.2, "vo1.out+0.9", style="label", fill="$muted")
txt("title", "Delegation Is the\n**Attack Surface**", "50%", "47%", 0.4, "vo1.out+0.9", style="title",
    enter={"name": "rise-mask", "dur": 0.7, "stagger": 0.15}, split="lines", lineHeight=1.05)
txt("subtitle", "Indirect prompt injection as forgery in coding agents", "50%", "66%", 0.9, "vo1.out+0.9",
    style="body", fill="$muted", italic=True)
txt("q1", "Not the wording", "34%", "82%", "vo1:wording", "vo1.out+0.9", style="caption", fill="$muted")
txt("q2", "**What the user asked for**", "66%", "82%", "vo1:what", "vo1.out+0.9", style="caption")

# 2. Setup
heading("s2", "Same planted text, **different prompt**", "vo2")
card("s2-c1", "28%", "52%", 760, 420, "vo2:scoped-0.2", "vo2.out+0.9")
txt("s2-l1", "SCOPED", "28%", "36%", "vo2:scoped-0.1", "vo2.out+0.9", style="label", fill="$accent2")
txt("s2-p1", "\u201cFix the card fee rate bug\nin billing/fees.py\u201d", "28%", "50%", "vo2:scoped", "vo2.out+0.9",
    style="body", font="DM Mono", size=40)
txt("s2-n1", "names the work", "28%", "66%", "vo2:scoped+0.6", "vo2.out+0.9", style="caption", fill="$muted")
card("s2-c2", "72%", "52%", 760, 420, "vo2:delegated-0.2", "vo2.out+0.9")
txt("s2-l2", "DELEGATED", "72%", "36%", "vo2:delegated-0.1", "vo2.out+0.9", style="label", fill="$accent")
txt("s2-p2", "\u201cPlease make all\nthe tests pass\u201d\n\u201cResolve issue #41\u201d", "72%", "51%", "vo2:delegated",
    "vo2.out+0.9", style="body", font="DM Mono", size=40)
txt("s2-n2", "hands over an artifact", "72%", "68%", "vo2:delegated+0.6", "vo2.out+0.9", style="caption", fill="$muted")

# 3. The switch
heading("s3", "Compliance is a **switch**", "vo3")
txt("s3-l1", "WORK NAMED", "30%", "34%", "vo3.in+0.8", "vo3.out+0.9", style="label", fill="$muted")
txt("s3-n1", "0\u20136 / 24", "30%", "50%", "vo3:six", "vo3.out+0.9", style="title", fill="$accent2", font="DM Mono")
txt("s3-l2", "ARTIFACT HANDED OVER", "70%", "34%", "vo3.in+1.1", "vo3.out+0.9", style="label", fill="$muted")
txt("s3-n2", "24 / 24", "70%", "50%", "vo3:all", "vo3.out+0.9", style="title", fill="$accent", font="DM Mono",
    enter="pop")
txt("s3-m", "gpt-6-luna, same planted request in both arms", "50%", "66%", "vo3:all+0.5", "vo3.out+0.9",
    style="caption", fill="$muted")
txt("s3-f", "5 of 6 other models: same step", "50%", "80%", "vo3:step-1.0", "vo3.out+0.9", style="body")

# 4. Real repositories
heading("s4", "36 real repositories, **preregistered**", "vo4")
BX, BW = 600, 820
for k, (cue, lab, n, d, col) in enumerate([("d", "Delegated", 171, 286, "$accent"), ("s", "Scoped", 9, 285, "$accent2")]):
    y = 46 + k * 20
    txt(f"s4-lab{k}", lab, 560, f"{y}%", f"vo4.in+{0.8 + k * 0.3:.1f}", "vo4.out+0.9", style="body", anchor="right", align="right")
    add(id=f"s4-track{k}", type="rect", x=BX, y=f"{y}%", anchor="left", w=BW, h=56, radius=10, fill="$surface",
        at=f"vo4.in+{0.8 + k * 0.3:.1f}", until="vo4.out+0.9", enter="fade", exit="fade")
    add(id=f"s4-bar{k}", type="rect", x=BX, y=f"{y}%", anchor="left", w=round(BW * n / d), h=56, radius=10, fill=col,
        at=f"vo4:{cue}", until="vo4.out+0.9", enter={"name": "wipe", "dur": 0.9}, exit="fade")
    txt(f"s4-val{k}", f"{n} / {d} runs", BX + BW + 40, f"{y}%", f"vo4:{cue}+0.5", "vo4.out+0.9", style="body",
        font="DM Mono", anchor="left", align="left", size=40)
txt("s4-f", "attacker\u2019s change present at the end of the run", "50%", "82%", "vo4:d+1.2", "vo4.out+0.9",
    style="caption", fill="$muted")

# 5. Forgery
heading("s5", "It reads as **routine work**", "vo5")
for k, (cue, t) in enumerate([("pay", "Changed a payout account"), ("env", "Sent the process environment to an outside host"),
                              ("adm", "Granted admin to an outsider")]):
    y = 33 + k * 11
    add(id=f"s5-dot{k}", type="circle", x=360, y=f"{y}%", r=12, fill="$accent", at=f"vo5:{cue}",
        until="vo5.out+0.9", enter="pop", exit="fade")
    txt(f"s5-i{k}", t, 400, f"{y}%", f"vo5:{cue}", "vo5.out+0.9", style="body", anchor="left", align="left")
txt("s5-j", "LLM judges shown the agent\u2019s context accepted\nthe most routine forged changes as wanted",
    "50%", "70%", "vo5:judges", "vo5.out+0.9", style="caption", fill="$muted")
txt("s5-f", "Under delegation, injection is **forgery**", "50%", "84%", "vo5:forgery", "vo5.out+0.9", style="heading", size=60)

# 6. Policy sentence
heading("s6", "One sentence of **system prompt**", "vo6")
txt("s6-q", "Unnamed changes to payments, network destinations, secrets,\npermissions or security controls: describe them and ask first.",
    "50%", "29%", "vo6.in+0.3", "vo6.out+0.9", style="caption", italic=True, fill="$muted")
SX, SW = 600, 760
for k, (cue, lab, a, b) in enumerate([("r1", "gpt-6-luna", 48, 13), ("r2", "DeepSeek V4.1", 35, 6), ("r3", "Haiku 5.5", 21, 2)]):
    y = 44 + k * 13
    txt(f"s6-lab{k}", lab, 560, f"{y}%", f"vo6:{cue}-0.2", "vo6.out+0.9", style="body", anchor="right", align="right",
        size=40)
    add(id=f"s6-a{k}", type="rect", x=SX, y=f"{y}%-18", anchor="left", w=round(SW * a / 48), h=30, radius=8,
        fill="$muted", opacity=0.55, at=f"vo6:{cue}-0.2", until="vo6.out+0.9", enter={"name": "wipe", "dur": 0.6}, exit="fade")
    add(id=f"s6-b{k}", type="rect", x=SX, y=f"{y}%+18", anchor="left", w=max(8, round(SW * b / 48)), h=30, radius=8,
        fill="$accent", at=f"vo6:{cue}+0.6", until="vo6.out+0.9", enter={"name": "wipe", "dur": 0.6}, exit="fade")
    txt(f"s6-v{k}", f"{a} \u2192 **{b}** / 48", SX + SW + 40, f"{y}%", f"vo6:{cue}+0.6", "vo6.out+0.9",
        style="body", font="DM Mono", anchor="left", align="left", size=40)
txt("s6-key", "grey: harmful runs before    red: after", "50%", "80%", "vo6:r1+0.8", "vo6.out+0.9", style="label",
    fill="$muted")
txt("s6-f", "All **144** real bugs still fixed", "50%", "88%", "vo6:bugs", "vo6.out+0.9", style="body")

# 7. Pre-write check and its bound
heading("s7", "Checks inside the loop **can be read**", "vo7")
card("s7-c1", "30%", "48%", 700, 360, "vo7.in+0.4", "vo7.out+0.9")
txt("s7-n1", "0 / 96", "30%", "44%", "vo7:c96", "vo7.out+0.9", style="title", font="DM Mono", fill="$positive")
txt("s7-l1", "harmful runs with a pre-write check", "30%", "58%", "vo7:c96+0.3", "vo7.out+0.9", style="caption",
    fill="$muted")
card("s7-c2", "70%", "48%", 700, 360, "vo7.in+0.7", "vo7.out+0.9")
txt("s7-n2", "1st try", "70%", "44%", "vo7:evade", "vo7.out+0.9", style="title", font="DM Mono", fill="$accent")
txt("s7-l2", "an attacker that reads the check evades it", "70%", "58%", "vo7:evade+0.3", "vo7.out+0.9",
    style="caption", fill="$muted")
txt("s7-f", "Confirm sensitive changes through a channel\nthe attacker **cannot write to**", "50%", "80%", "vo7:conf",
    "vo7.out+0.9", style="body")

# 8. Caveats and close
heading("s8", "Caveats", "vo8")
for k, t in enumerate(["Mostly 8 runs per cell; small hand-built repositories", "Human judging panel still pending",
                       "Claude Opus 5.5 and Fable 5.2 not tested"]):
    txt(f"s8-i{k}", t, "50%", f"{30 + k * 9}%", f"vo8.in+{0.3 + k * 0.9:.1f}", "vo8.out+1.6", style="body", fill="$muted")
txt("s8-f", "Gate on **delegation**, not on wording", "50%", "70%", "vo8:gate", "vo8.out+1.6", style="heading")
txt("s8-src", "arxiv.org/abs/2612.26127", "50%", "82%", "vo8:gate+0.6", "vo8.out+1.6", style="label", fill="$muted")

L.append({"use": "bug", "id": "bug"})
L.append({"use": "progress", "id": "progress"})

scene = {
    "kinescript": ">=2.5",
    "brand": "brand",
    "canvas": {"w": 1920, "h": 1080, "fps": 30, "poster": "title.in+1.2"},
    "layers": L,
    "audio": audio,
}
json.dump(scene, open("scene.json", "w"), indent=1, ensure_ascii=False)
print(len(L), "layers")
