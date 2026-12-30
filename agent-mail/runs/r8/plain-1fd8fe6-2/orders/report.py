from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocations, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(
        [(n, reason) for n, reason in list(parse_rejected) + list(alloc_rejected)],
        key=lambda r: r[0],
    )

    by_order = {}
    for a in allocations:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        allocs = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in allocs], catalog
        )
        blocks.append(_render_order(order_id, allocs, priced, catalog))

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)


def _render_order(order_id, allocs, priced, catalog):
    out = [f"ORDER {order_id}"]
    backordered = False
    for a, pl in zip(allocs, priced["lines"]):
        name = catalog[a["sku"]]["name"]
        line = f"  {a['sku']} {name} x{a['filled']} @ {pl['unit']} = {pl['total']}"
        if a["backorder"] > 0:
            line += f" (backorder {a['backorder']})"
            backordered = True
        out.append(line)
    out.append(f"  subtotal {priced['subtotal']}")
    out.append(f"  tax {priced['tax']}")
    out.append(f"  shipping {priced['shipping']}")
    out.append(f"  total {priced['total']}")
    out.append("  status PARTIAL" if backordered else "  status COMPLETE")
    return "\n".join(out)
