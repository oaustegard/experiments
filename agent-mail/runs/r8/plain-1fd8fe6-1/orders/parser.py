"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    seen = {}  # (order, sku) -> accepted line dict
    first_content_seen = False

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not first_content_seen:
            first_content_seen = True
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        parts = [p.strip() for p in raw.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku_raw, qty_raw = parts
        try:
            qty = int(qty_raw)
        except ValueError:
            rejected.append((n, "bad qty"))
            continue
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        order = order.upper()
        sku = sku_raw.upper()
        key = (order, sku)
        if key in seen:
            seen[key]["qty"] += qty
            continue

        line = {"n": n, "order": order, "sku": sku, "qty": qty}
        seen[key] = line
        lines.append(line)

    return lines, rejected
