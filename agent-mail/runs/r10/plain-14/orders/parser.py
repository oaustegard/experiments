"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Return (lines, rejected).

    lines: list of dicts with keys n, order, sku, qty (merged per (order, sku),
    keeping the first occurrence's line number and position).
    rejected: list of (n, reason) tuples.
    """
    merged = []          # ordered list of line dicts
    index = {}           # (order, sku) -> dict in merged
    rejected = []
    header_checked = False

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if not header_checked:
            header_checked = True
            if "".join(stripped.split()).lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in stripped.split(",")]
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue
        order, sku, qty_text = fields[0].upper(), fields[1].upper(), fields[2]
        try:
            qty = int(qty_text)
        except ValueError:
            qty = 0
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        key = (order, sku)
        if key in index:
            index[key]["qty"] += qty
        else:
            line = {"n": n, "order": order, "sku": sku, "qty": qty}
            index[key] = line
            merged.append(line)

    return merged, rejected
