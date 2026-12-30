"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    """Format a Decimal-like value with exactly two decimals."""
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _order_block(order_id, lines, catalog):
    priced = price_order(lines, catalog)
    out = [f"ORDER {order_id}"]
    for i, line in enumerate(lines):
        sku = line["sku"]
        filled = line["filled"]
        backorder = line["backorder"]
        name = catalog[sku]["name"]
        unit = _money(priced["unit_price"][i])
        total = _money(priced["line_total"][i])
        text = f"  {sku} {name} x{filled} @ {unit} = {total}"
        if backorder > 0:
            text += f" (backorder {backorder})"
        out.append(text)
    out.append(f"  subtotal {_money(priced['subtotal'])}")
    out.append(f"  tax {_money(priced['tax'])}")
    out.append(f"  shipping {_money(priced['shipping'])}")
    out.append(f"  total {_money(priced['total'])}")
    status = "PARTIAL" if any(l["backorder"] > 0 for l in lines) else "COMPLETE"
    out.append(f"  status {status}")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    """Run parse -> allocate -> price -> render and return the invoice text."""
    parsed_lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(parsed_lines, stock)

    # Group allocated lines by order, preserving input order within each order.
    grouped = {}
    for line in allocs:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        blocks.append(_order_block(order_id, grouped[order_id], catalog))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
