"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders import parser, inventory, pricing


def _money(value):
    """Format a Decimal (or number-like) with exactly 2 decimals."""
    d = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{d:.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parser.parse(orders_csv)
    allocated, alloc_rejected = inventory.allocate(lines, stock)

    rejected = list(parse_rejected) + list(alloc_rejected)

    # Group allocated lines by order id, keeping input order within each order.
    grouped = {}
    for line in allocated:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        order_lines = grouped[order_id]
        priced = pricing.price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        priced_lines = priced["lines"]

        out = [f"ORDER {order_id}"]
        for line, p in zip(order_lines, priced_lines):
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']} "
                f"@ {_money(p['unit'])} = {_money(p['total'])}"
            )
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(l["backorder"] > 0 for l in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"

    return "\n\n".join(blocks)
