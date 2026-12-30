"""Parse raw order CSV text into order lines and rejections."""

HEADER = "order_id,sku,qty"


def parse(text):
    """Return (lines, rejected).

    lines: list of dicts {n, order, sku, qty} in input order, merged by
           (order, sku); a merged line keeps the first line's n and position.
    rejected: list of (n, reason) tuples, reason is 'bad format' or 'bad qty'.
    """
    lines = []
    rejected = []
    index = {}
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        raw = raw.rstrip("\r")
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if not header_checked:
            header_checked = True
            if stripped.replace(" ", "").lower() == HEADER:
                continue

        fields = [f.strip() for f in raw.split(",")]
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
