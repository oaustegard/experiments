"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    """Return the invoice text for ``orders_csv``, or ``NO ORDERS``."""
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    # Lines whose sku is not in the catalog are rejected here.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    # Group allocated lines by order, preserving input order within an order.
    groups = {}
    for alloc in allocs:
        groups.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        priced_lines = priced["lines"]

        out = ["ORDER " + order_id]
        for alloc, pl in zip(order_lines, priced_lines):
            sku = alloc["sku"]
            name = catalog[sku]["name"]
            text = "  {} {} x{} @ {} = {}".format(
                sku, name, alloc["filled"], _money(pl["unit"]), _money(pl["total"])
            )
            if alloc["backorder"] > 0:
                text += " (backorder {})".format(alloc["backorder"])
            out.append(text)
        out.append("  subtotal " + _money(priced["subtotal"]))
        out.append("  tax " + _money(priced["tax"]))
        out.append("  shipping " + _money(priced["shipping"]))
        out.append("  total " + _money(priced["total"]))
        status = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if status else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append("  line {}: {}".format(n, reason))
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
