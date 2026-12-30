"""Entry point: run the order pipeline and render the invoice text.

Pipeline:
    parser.parse(text) -> (lines, rejected)
    allocate(lines, stock) -> (allocs, rejected)
    pricing.price_lines(lines, catalog) -> list[dict] (unit, total added)
    pricing.price_order(priced) -> dict(subtotal, tax, shipping, total)
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, price_order


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # A sku must exist in the catalog to be printed (needs a name and price).
    known = []
    rejected = list(rejected)
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)
    rejected.sort(key=lambda r: r[0])

    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        group = sorted(by_order[order_id], key=lambda a: a["n"])
        priced = price_lines(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        totals = price_order(priced)

        out = [f"ORDER {order_id}"]
        for alloc, p in zip(group, priced):
            name = catalog[alloc["sku"]]["name"]
            text = (
                f"  {alloc['sku']} {name} x{alloc['filled']}"
                f" @ {_money(p['unit'])} = {_money(p['total'])}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        partial = any(a["backorder"] > 0 for a in group)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        rej_lines.extend(f"  line {n}: {reason}" for n, reason in rejected)
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
