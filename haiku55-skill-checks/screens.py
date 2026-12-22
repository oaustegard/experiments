"""Three dense synthetic screenshots plus the exact text drawn on each."""
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
OUT = Path(__file__).parent / "screens"


def terminal(r: random.Random) -> list:
    out = ["$ kubectl get pods -n billing-prod -o wide --sort-by=.status.startTime",
           f"{'NAME':34}{'READY':7}{'STATUS':20}{'RESTARTS':10}{'AGE':7}{'IP':16}NODE"]
    names = ["ledger-api", "invoice-worker", "tax-sync", "webhook-relay", "pg-bouncer", "dunning-cron", "fx-rates"]
    states = ["Running", "CrashLoopBackOff", "ImagePullBackOff", "Running", "Completed", "Pending"]
    for _ in range(34):
        pod = f"{r.choice(names)}-{r.randrange(16**9):09x}-{r.randrange(16**5):05x}"
        out.append(f"{pod:34}{r.randint(0, 2)}/2    {r.choice(states):20}{r.randint(0, 87):<10}{r.randint(1, 59)}{r.choice('mhd'):5}"
                   f"10.{r.randint(0, 255)}.{r.randint(0, 255)}.{r.randint(1, 254):<8}ip-172-31-{r.randint(0, 99)}-{r.randint(1, 254)}")
    return out


def table(r: random.Random) -> list:
    out = [f"{'run_id':12}{'model':22}{'split':9}{'loss':>8}{'acc@1':>8}{'acc@5':>8}{'lr':>10}{'steps':>8}{'gpu_h':>8}"]
    for _ in range(36):
        out.append(f"{'r' + str(r.randint(10000, 99999)):12}{r.choice(['vit-b16', 'convnext-t', 'swin-s', 'deit3-l']) + '-' + str(r.choice([224, 384])):22}"
                   f"{r.choice(['val', 'test', 'ood']):9}{r.uniform(0.4, 3):8.4f}{r.uniform(50, 88):8.2f}{r.uniform(80, 99):8.2f}"
                   f"{r.uniform(1e-5, 9e-4):10.2e}{r.randint(9, 400) * 250:8}{r.uniform(1, 90):8.1f}")
    return out


def traceback_(r: random.Random) -> list:
    out = ["$ pytest tests/ -x --tb=short -p no:cacheprovider", "=" * 40 + " FAILURES " + "=" * 40]
    mods = ["ledger/post.py", "ledger/fx.py", "api/routes.py", "db/session.py", "jobs/retry.py", "tests/test_post.py"]
    funcs = ["apply_entry", "convert_minor", "post_batch", "get_session", "with_backoff", "test_rounding_eur_jpy"]
    calls = ["return self._apply(entry, dry_run=False)", "rate = table[(src, dst)].quantize(MINOR[dst])",
             "raise LedgerImbalance(f'{debit} != {credit}')", "await conn.execute(stmt, params, timeout=2.5)",
             "assert out.minor_units == 184_213", "entry.memo = memo[:140] or DEFAULT_MEMO"]
    for _ in range(15):
        out += [f"{r.choice(mods)}:{r.randint(12, 940)}: in {r.choice(funcs)}", f"    {r.choice(calls)}"]
    return out + ["E   ledger.errors.LedgerImbalance: 184213 != 184212 (account 40-7719-C, batch 9f3e71)",
                  "FAILED tests/test_post.py::test_rounding_eur_jpy - ledger.errors.LedgerImbalance",
                  "!!!!!! stopping after 1 failures !!!!!!", "1 failed, 212 passed, 7 skipped in 48.31s"]


def screens() -> dict:
    """{name: (png path, text)}"""
    OUT.mkdir(exist_ok=True)
    font, made = ImageFont.truetype(FONT, 15), {}
    for i, (name, make) in enumerate({"terminal": terminal, "table": table, "traceback": traceback_}.items()):
        lines = make(random.Random(100 + i))
        img = Image.new("RGB", (int(max(map(len, lines)) * 9.04) + 32, len(lines) * 21 + 32), "#14161b")
        d = ImageDraw.Draw(img)
        for n, line in enumerate(lines):
            d.text((16, 16 + n * 21), line, font=font, fill="#d7dae0")
        img.save(OUT / f"{name}.png")
        made[name] = (OUT / f"{name}.png", "\n".join(lines))
    return made
