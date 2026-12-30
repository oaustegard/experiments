"""Parse raw order CSV text into order lines and rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dict with keys n, order, sku, qty (merged by (order, sku),
    keeping the position and line number of the first occurrence).
    rejected: list of (n, reason) tuples.
    """
    lines = []
    rejected = []
    index = {}
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        line = raw.rstrip("\r")
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if not header_checked:
            header_checked = True
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in line.split(",")]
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
            entry = {"n": n, "order": order, "sku": sku, "qty": qty}
            index[key] = entry
            lines.append(entry)

    return lines, rejected
