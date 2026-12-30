"""Parse raw order CSV text into order lines and rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dict with keys n, order, sku, qty, in file order, with
           accepted lines merged per (order, sku) keeping the first line's
           n and position.
    rejected: list of (n, reason) tuples in file order.
    """
    lines = []
    index = {}
    rejected = []
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        raw = raw.rstrip("\r")
        stripped = raw.strip()
        if stripped == "" or stripped.startswith("#"):
            continue

        if not header_checked:
            header_checked = True
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3:
            rejected.append((n, "bad format"))
            continue
        order, sku, qty_text = fields
        order = order.upper()
        sku = sku.upper()
        if not order or not sku:
            rejected.append((n, "bad format"))
            continue

        try:
            qty = int(qty_text)
        except ValueError:
            rejected.append((n, "bad qty"))
            continue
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
