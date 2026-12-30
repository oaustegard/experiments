"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _order_block(order_id, alloc_lines, catalog):
    priced = price_lines(alloc_lines, catalog)
    totals = price_order(priced)

    out = [f"ORDER {order_id}"]
    any_backorder = False
    for line, p in zip(alloc_lines, priced):
        name = catalog[line["sku"]]["name"]
        text = (
            f"  {line['sku']} {name} x{line['filled']} "
            f"@ {_money(p['unit'])} = {_money(p['total'])}"
        )
        if line["backorder"] > 0:
            any_backorder = True
            text += f" (backorder {line['backorder']})"
        out.append(text)

    out.append(f"  subtotal {_money(totals['subtotal'])}")
    out.append(f"  tax {_money(totals['tax'])}")
    out.append(f"  shipping {_money(totals['shipping'])}")
    out.append(f"  total {_money(totals['total'])}")
    out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    """Run parse -> allocate -> price and return the invoice text."""
    parsed_lines, parse_rejected = parse(orders_csv)
    alloc_lines, alloc_rejected = allocate(parsed_lines, stock)

    # Group allocated lines by order, keeping input order within each order.
    grouped = {}
    for line in alloc_lines:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        blocks.append(_order_block(order_id, grouped[order_id], catalog))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    if rejected:
        rej_lines = ["REJECTED"]
        rej_lines.extend(f"  line {n}: {reason}" for n, reason in rejected)
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
