"""Parse raw order CSV text into merged order lines and rejections.

Contract:
    parse(text: str) -> (lines, rejected)
        lines:    list[dict] with keys n:int, order:str, sku:str, qty:int
        rejected: list[tuple[int, str]] as (n, reason)
"""


def parse(text):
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
            if "".join(stripped.split()).lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in stripped.split(",")]
        if len(fields) != 3:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = fields
        if order == "" or sku == "":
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

        order = order.upper()
        sku = sku.upper()
        key = (order, sku)
        if key in index:
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
