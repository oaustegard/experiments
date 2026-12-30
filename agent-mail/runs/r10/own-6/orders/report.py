from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return format(Decimal(x).quantize(Decimal("0.01")), "f")


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocated, rejected_alloc = allocate(lines, dict(stock))

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    groups = {}
    for ln in allocated:
        groups.setdefault(ln["order"], []).append(ln)

    blocks = []
    for oid in sorted(groups):
        lns = groups[oid]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in lns], catalog
        )
        out = [f"ORDER {oid}"]
        for l, p in zip(lns, priced["lines"]):
            name = catalog[l["sku"]]["name"]
            text = (
                f"  {l['sku']} {name} x{l['filled']} "
                f"@ {_money(p['unit_price'])} = {_money(p['total'])}"
            )
            if l["backorder"] > 0:
                text += f" (backorder {l['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(l["backorder"] > 0 for l in lns)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        rb = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rb))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
