from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _order_block(order_id, alloc_lines, catalog):
    priced = price(alloc_lines, catalog)
    out = [f"ORDER {order_id}"]
    for src, pl in zip(alloc_lines, priced["lines"]):
        sku = src["sku"]
        name = catalog[sku]["name"]
        line = f"  {sku} {name} x{src['filled']} @ {pl['unit']} = {pl['total']}"
        if src.get("backorder", 0) > 0:
            line += f" (backorder {src['backorder']})"
        out.append(line)
    out.append(f"  subtotal {priced['subtotal']}")
    out.append(f"  tax {priced['tax']}")
    out.append(f"  shipping {priced['shipping']}")
    out.append(f"  total {priced['total']}")
    partial = any(src.get("backorder", 0) > 0 for src in alloc_lines)
    out.append("  status PARTIAL" if partial else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        blocks.append(_order_block(order_id, by_order[order_id], catalog))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in rejected:
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
