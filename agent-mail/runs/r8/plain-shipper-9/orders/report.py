from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order, unit_price


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocations, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocations:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        allocs = groups[oid]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in allocs], catalog
        )
        out = [f"ORDER {oid}"]
        for a, pl in zip(allocs, priced["lines"]):
            info = catalog[a["sku"]]
            unit = unit_price(a["sku"], catalog).quantize(Decimal("0.01"))
            text = (
                f"  {a['sku']} {info['name']} x{a['filled']} @ {unit:.2f} = {pl['total']}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        partial = any(a["backorder"] > 0 for a in allocs)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
