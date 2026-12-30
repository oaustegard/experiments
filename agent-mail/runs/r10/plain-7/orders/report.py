"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(x):
    return f"{x:.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = list(parse_rejected) + list(alloc_rejected)

    # Group allocated lines by order, preserving input order within an order.
    orders = {}
    for line in allocated:
        orders.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(orders):
        order_lines = orders[order_id]
        if not order_lines:
            continue

        out = [f"ORDER {order_id}"]
        backordered = False
        for line in order_lines:
            sku = line["sku"]
            filled = line["filled"]
            backorder = line["backorder"]
            name = catalog[sku]["name"]
            unit = price_line(sku, 1, catalog)
            total = price_line(sku, filled, catalog)
            text = f"  {sku} {name} x{filled} @ {_money(unit)} = {_money(total)}"
            if backorder > 0:
                text += f" (backorder {backorder})"
                backordered = True
            out.append(text)

        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"

    return "\n\n".join(blocks)
