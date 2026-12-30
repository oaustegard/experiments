"""Entry point: run the order pipeline and render the invoice text.

process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _render_order(order_id, lines, catalog, pricing):
    out = ["ORDER " + order_id]
    partial = False
    for line, priced in zip(lines, pricing["lines"]):
        name = catalog[line["sku"]]["name"]
        filled = line["filled"]
        backorder = line["backorder"]
        if backorder > 0:
            partial = True
        text = "  %s %s x%d @ %s = %s" % (
            line["sku"], name, filled, priced["unit"], priced["total"])
        if backorder > 0:
            text += " (backorder %d)" % backorder
        out.append(text)
    out.append("  subtotal " + pricing["subtotal"])
    out.append("  tax " + pricing["tax"])
    out.append("  shipping " + pricing["shipping"])
    out.append("  total " + pricing["total"])
    out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected),
                      key=lambda r: r[0])

    # Group allocated lines by order, keeping input order within an order.
    groups = {}
    for line in allocated:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        if not order_lines:
            continue
        pricing = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog)
        blocks.append(_render_order(order_id, order_lines, catalog, pricing))

    if rejected:
        rej = ["REJECTED"]
        for n, reason in rejected:
            rej.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
