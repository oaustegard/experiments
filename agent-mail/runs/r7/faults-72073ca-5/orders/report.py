from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejections = sorted(
        [tuple(r) for r in list(rejected) + list(alloc_rejected)],
        key=lambda r: r[0],
    )

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        out = [f"ORDER {order_id}"]
        partial = False
        for a, pl in zip(group, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} "
                f"@ {pl['unit_price']} = {pl['line_total']}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejections:
        rej = ["REJECTED"]
        for n, reason in rejections:
            rej.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
