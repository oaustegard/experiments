"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order

CENT = Decimal("0.01")


def _money(value):
    return str(Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP).quantize(CENT))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # A sku missing from the catalog cannot be priced; reject it before allocation.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocations, alloc_rejected = allocate(priceable, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # Group allocated lines by order, keeping input order within each order.
    by_order = {}
    for alloc in allocations:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        line_totals = []
        partial = False
        for alloc in order_lines:
            sku = alloc["sku"]
            filled = alloc["filled"]
            backorder = alloc["backorder"]
            item = catalog[sku]
            total = price_line(sku, filled, catalog)
            line_totals.append(total)
            if backorder > 0:
                partial = True
            # GIFT-* skus are free whatever the catalog says (rule o1, bob's pricing).
            unit = "0" if sku.startswith("GIFT-") else item["price"]
            text = (
                f"  {sku} {item['name']} x{filled} @ {_money(unit)}"
                f" = {_money(total)}"
            )
            if backorder > 0:
                text += f" (backorder {backorder})"
            out.append(text)
        totals = price_order(line_totals)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
