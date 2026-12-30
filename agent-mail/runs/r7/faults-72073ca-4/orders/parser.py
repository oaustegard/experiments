"""Parse raw order CSV text into merged order lines and rejections."""


def parse(text: str):
    """parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
    rejected:list[tuple n:int reason:str])

    Lines are in file order, merged by (order, sku) keeping the first
    occurrence's line number and position. sku is uppercased.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> dict in lines
    header_pending = True

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in stripped.split(",")]
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = fields
        order = order.upper()
        sku = sku.upper()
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
