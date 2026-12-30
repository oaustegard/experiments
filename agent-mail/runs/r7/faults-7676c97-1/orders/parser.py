"""Parse raw order CSV text into order lines and rejections.

Contract: parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                              rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    seen = {}  # (order, sku) -> index in lines
    first_content = True  # True until the first non-blank, non-comment line

    for n, raw in enumerate(text.splitlines(), start=1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue

        if first_content:
            first_content = False
            if s.replace(" ", "").lower() == "order_id,sku,qty":
                continue  # header

        parts = [p.strip() for p in s.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = parts
        order = order.upper()
        try:
            qty = int(qty_text)
        except ValueError:
            rejected.append((n, "bad qty"))
            continue
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        sku = sku.upper()
        key = (order, sku)
        if key in seen:
            lines[seen[key]]["qty"] += qty
        else:
            seen[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
