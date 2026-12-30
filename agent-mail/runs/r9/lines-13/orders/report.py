from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        backordered = False
        for a, pl in zip(order_lines, priced["lines"]):
            text = (
                f"  {pl['sku']} {pl['name']} x{pl['filled']} "
                f"@ {pl['unit']} = {pl['total']}"
            )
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
