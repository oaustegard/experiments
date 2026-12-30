"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders

CENT = Decimal("0.01")


def _money(value):
    return str(Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    """Run parse -> allocate -> price and return the invoice text."""
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    priced = price_orders(allocated, catalog)

    backorders = {}
    for line in allocated:
        backorders[line["n"]] = line["backorder"]
    order_backorder = {}
    for line in allocated:
        if line["backorder"] > 0:
            order_backorder[line["order"]] = True

    blocks = []
    for order_id in sorted(priced):
        info = priced[order_id]
        block = ["ORDER " + order_id]
        for line in info["lines"]:
            name = catalog[line["sku"]]["name"]
            text = "  %s %s x%d @ %s = %s" % (
                line["sku"],
                name,
                line["filled"],
                _money(line["unit"]),
                _money(line["line_total"]),
            )
            back = backorders.get(line["n"], 0)
            if back > 0:
                text += " (backorder %d)" % back
            block.append(text)
        block.append("  subtotal " + _money(info["subtotal"]))
        block.append("  tax " + _money(info["tax"]))
        block.append("  shipping " + _money(info["shipping"]))
        block.append("  total " + _money(info["total"]))
        status = "PARTIAL" if order_id in order_backorder else "COMPLETE"
        block.append("  status " + status)
        blocks.append("\n".join(block))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in rejected:
            rej_lines.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
