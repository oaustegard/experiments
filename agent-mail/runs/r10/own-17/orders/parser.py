"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def _is_header(stripped_line):
    compact = "".join(stripped_line.split()).lower()
    return compact == "order_id,sku,qty"


def parse(text):
    lines = []
    rejected = []
    merged = {}  # (order, sku) -> index into lines
    header_pending = True  # only the first content line may be a header

    for n, raw in enumerate(text.splitlines(), start=1):
        if raw.strip() == "":
            continue
        if raw.lstrip().startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if _is_header(raw.strip()):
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
        if key in merged:
            lines[merged[key]]["qty"] += qty
        else:
            merged[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
