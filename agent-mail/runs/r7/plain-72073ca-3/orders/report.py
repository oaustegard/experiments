from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocs, rejected_alloc = allocate(lines, stock)

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    grouped = {}
    for a in allocs:
        grouped.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(grouped):
        group = grouped[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        out = [f"ORDER {order_id}"]
        backordered = False
        for a, pl in zip(group, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = f"  {a['sku']} {name} x{a['filled']} @ {pl['unit']} = {pl['line_total']}"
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
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
