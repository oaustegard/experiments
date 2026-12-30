"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
    rejected:list[tuple n:int reason:str])

    Line numbers are physical, 1-based. Blank lines and '#' comments are
    ignored. The first non-blank, non-comment line is skipped if it is the
    header 'order_id,sku,qty' (ignoring spaces and case). Accepted lines with
    the same (order, sku) are merged, keeping the first line's position and
    number. Rejected lines are never merged.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        raw = raw.rstrip("\r")
        stripped = raw.strip()
        if stripped == "" or stripped.startswith("#"):
            continue

        if not header_checked:
            header_checked = True
            if stripped.replace(" ", "").replace("\t", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3 or fields[0] == "" or fields[1] == "":
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = fields
        order = order.upper()
        sku = sku.upper()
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
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
