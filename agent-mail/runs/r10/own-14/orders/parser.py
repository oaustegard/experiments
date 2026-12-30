"""Parse raw order CSV text into order lines and rejections.

Contract: parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                              rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_checked = False

    for n, raw in enumerate(text.splitlines(), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue

        if not header_checked:
            header_checked = True
            if "".join(s.split()).lower() == "order_id,sku,qty":
                continue

        parts = [p.strip() for p in s.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order = parts[0].upper()
        sku = parts[1].upper()

        try:
            qty = int(parts[2])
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
