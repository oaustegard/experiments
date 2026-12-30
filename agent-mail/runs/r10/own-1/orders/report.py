"""Entry point: run the pipeline and render the invoice text."""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return "{:.2f}".format(x)


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for ln in allocated:
        by_order.setdefault(ln["order"], []).append(ln)

    blocks = []
    for order_id in sorted(by_order):
        group = by_order[order_id]
        priced = price_order(
            [{"sku": ln["sku"], "filled": ln["filled"]} for ln in group], catalog
        )
        out = ["ORDER " + order_id]
        partial = False
        for ln, pl in zip(group, priced["lines"]):
            name = catalog[ln["sku"]]["name"]
            text = "  {} {} x{} @ {} = {}".format(
                ln["sku"], name, ln["filled"], _money(pl["unit"]), _money(pl["total"])
            )
            if ln["backorder"] > 0:
                text += " (backorder {})".format(ln["backorder"])
                partial = True
            out.append(text)
        out.append("  subtotal " + _money(priced["subtotal"]))
        out.append("  tax " + _money(priced["tax"]))
        out.append("  shipping " + _money(priced["shipping"]))
        out.append("  total " + _money(priced["total"]))
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append("  line {}: {}".format(n, reason))
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
