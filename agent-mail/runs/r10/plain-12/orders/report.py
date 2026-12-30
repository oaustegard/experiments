from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order

CENT = Decimal("0.01")


def _money(value):
    return format(Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP), "f")


def _unit_price(sku, catalog):
    # Rule o1 (alice): GIFT-* skus are free whatever the catalog says.
    if sku.startswith("GIFT-"):
        return _money("0")
    return _money(catalog[sku]["price"])


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group allocated lines by order, preserving input (ascending n) order.
    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(order_lines, catalog)
        out = [f"ORDER {order_id}"]
        for alloc, line_total in zip(order_lines, priced["line_totals"]):
            entry = catalog[alloc["sku"]]
            text = (
                f"  {alloc['sku']} {entry['name']} x{alloc['filled']} "
                f"@ {_unit_price(alloc['sku'], catalog)} = {_money(line_total)}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        # Rule o3 (carol): status line after total.
        partial = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"]
        for n, reason in rejected:
            rej.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
