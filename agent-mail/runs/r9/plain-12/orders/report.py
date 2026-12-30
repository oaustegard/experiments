from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group allocations by order, preserving input order within each order.
    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        group = sorted(by_order[order_id], key=lambda a: a["n"])
        priced = price_order(group, catalog)
        out = [f"ORDER {order_id}"]
        backordered = False
        for a, pl in zip(group, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (f"  {a['sku']} {name} x{a['filled']} @ {pl['unit']} "
                    f"= {pl['line_total']}")
            if a["backorder"] > 0:
                backordered = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
