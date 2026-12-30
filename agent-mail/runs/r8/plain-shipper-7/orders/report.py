from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, price_order, unit_price


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocs, rejected_alloc = allocate(lines, stock)

    seen = {}
    for n, reason in list(rejected_parse) + list(rejected_alloc):
        seen.setdefault(n, reason)
    rejected = sorted(seen.items())

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(by_order):
        items = by_order[oid]
        if not items:
            continue
        out_lines = []
        totals = []
        partial = False
        for a in items:
            info = catalog[a["sku"]]
            lt = line_total(a["sku"], info["price"], a["filled"])
            totals.append(lt)
            text = (f"  {a['sku']} {info['name']} x{a['filled']} "
                    f"@ {unit_price(a['sku'], info['price'])} = {lt}")
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out_lines.append(text)
        p = price_order(totals)
        block = [f"ORDER {oid}"] + out_lines + [
            f"  subtotal {p['subtotal']}",
            f"  tax {p['tax']}",
            f"  shipping {p['shipping']}",
            f"  total {p['total']}",
            f"  status {'PARTIAL' if partial else 'COMPLETE'}",
        ]
        blocks.append("\n".join(block))

    if rejected:
        blocks.append("REJECTED\n" + "\n".join(
            f"  line {n}: {reason}" for n, reason in rejected))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
