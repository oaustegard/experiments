"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv: str, catalog: dict, stock: dict) -> str

Calls, in order:
    alice.parse(text) -> (lines, rejected)
    carol.allocate(lines, stock) -> (allocated, rejected)
    bob.price_order(lines, catalog) -> dict(lines=[... unit, total], subtotal, tax, shipping, total), one order per call
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return "%.2f" % value


def _group_by_order(lines):
    groups = {}
    for line in lines:
        groups.setdefault(line["order"], []).append(line)
    return groups


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown skus (not in the catalog) cannot be priced; reject them here
    # before allocation so they never reach the pricing module.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(priceable, stock)
    rejected = list(rejected) + list(alloc_rejected)

    blocks = []
    groups = _group_by_order(allocated)
    for order_id in sorted(groups):
        result = price_order(groups[order_id], catalog)

        out = ["ORDER %s" % order_id]
        has_backorder = False
        for p in result["lines"]:
            sku = p["sku"]
            filled = p["filled"]
            backorder = p["backorder"]
            if backorder > 0:
                has_backorder = True
            text = "  %s %s x%d @ %s = %s" % (
                sku, catalog[sku]["name"], filled,
                _money(p["unit"]), _money(p["total"]))
            if backorder > 0:
                text += " (backorder %d)" % backorder
            out.append(text)

        out.append("  subtotal %s" % _money(result["subtotal"]))
        out.append("  tax %s" % _money(result["tax"]))
        out.append("  shipping %s" % _money(result["shipping"]))
        out.append("  total %s" % _money(result["total"]))
        out.append("  status %s" % ("PARTIAL" if has_backorder else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"

    return "\n\n".join(blocks)
