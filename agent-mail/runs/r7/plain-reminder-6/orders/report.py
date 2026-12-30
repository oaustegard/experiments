from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order

_CENT = Decimal("0.01")


def _money(value):
    """Format a decimal string/Decimal with exactly 2 decimal places."""
    q = Decimal(str(value)).quantize(_CENT, rounding=ROUND_HALF_UP)
    return format(q, "f")


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        rows = groups[order_id]
        line_totals, totals = price_order(rows, catalog)

        out = [f"ORDER {order_id}"]
        for a, line_total in zip(rows, line_totals):
            entry = catalog[a["sku"]]
            # RULE o1: a GIFT- sku's unit price is 0.00 whatever the catalog says.
            unit = "0.00" if a["sku"].startswith("GIFT-") else entry["price"]
            text = (
                f"  {a['sku']} {entry['name']} x{a['filled']} "
                f"@ {_money(unit)} = {_money(line_total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        partial = any(a["backorder"] > 0 for a in rows)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        out.extend(f"  line {n}: {reason}" for n, reason in rejected)
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
