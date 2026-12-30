"""Entry point: run the pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group allocated (non-rejected) lines by order, keeping input order.
    groups = {}
    for line in sorted(allocated, key=lambda l: l["n"]):
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        partial = False
        for src, p in zip(order_lines, priced["lines"]):
            name = catalog[p["sku"]]["name"]
            text = (
                f"  {p['sku']} {name} x{p['filled']} @ {p['unit']} = {p['total']}"
            )
            if src["backorder"] > 0:
                partial = True
                text += f" (backorder {src['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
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
