"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    position = {}  # (order, sku) -> index into lines
    header_pending = True  # the first non-blank, non-comment line may be a header

    for n, raw in enumerate(text.splitlines(), start=1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if s.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        parts = [p.strip() for p in s.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = parts[0].upper(), parts[1].upper(), parts[2]
        try:
            qty = int(qty_text)
        except ValueError:
            qty = 0
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        key = (order, sku)
        if key in position:
            lines[position[key]]["qty"] += qty
        else:
            position[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
