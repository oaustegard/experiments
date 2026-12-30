"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def _is_header(stripped_line):
    return "".join(stripped_line.split()).lower() == "order_id,sku,qty"


def parse(text):
    lines = []
    rejected = []
    index_by_key = {}
    header_pending = True

    for n, raw in enumerate(text.splitlines(), start=1):
        if raw.strip() == "" or raw.lstrip().startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if _is_header(raw):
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
        if key in index_by_key:
            lines[index_by_key[key]]["qty"] += qty
        else:
            index_by_key[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
