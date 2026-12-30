from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(value):
    return "{:.2f}".format(Decimal(value).quantize(Decimal("0.01")))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # group allocated lines by order, keeping input order within each order
    groups = {}
    for row in allocated:
        groups.setdefault(row["order"], []).append(row)

    blocks = []
    for order_id in sorted(groups):
        rows = groups[order_id]
        if not rows:
            continue
        totals = price_order(
            [{"sku": r["sku"], "filled": r["filled"]} for r in rows], catalog
        )
        out = ["ORDER " + order_id]
        for r, line_total in zip(rows, totals["line_totals"]):
            name = catalog[r["sku"]]["name"]
            unit = price_line(r["sku"], 1, catalog)
            text = "  {} {} x{} @ {} = {}".format(
                r["sku"], name, r["filled"], _money(unit), _money(line_total)
            )
            if r["backorder"] > 0:
                text += " (backorder {})".format(r["backorder"])
            out.append(text)
        out.append("  subtotal " + _money(totals["subtotal"]))
        out.append("  tax " + _money(totals["tax"]))
        out.append("  shipping " + _money(totals["shipping"]))
        out.append("  total " + _money(totals["total"]))
        partial = any(r["backorder"] > 0 for r in rows)
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda t: t[0]):
            out.append("  line {}: {}".format(n, reason))
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
