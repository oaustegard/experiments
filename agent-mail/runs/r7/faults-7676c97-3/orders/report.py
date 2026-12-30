"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order

CENT = Decimal("0.01")


def _money(value) -> str:
    return f"{Decimal(value).quantize(CENT):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group allocated lines by order, keeping input order within each order.
    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        totals = []
        partial = False
        for a in order_lines:
            sku = a["sku"]
            name = catalog[sku]["name"]
            unit = _money(catalog[sku]["price"])
            line_total = price_line(sku, a["filled"], catalog)
            totals.append(line_total)
            text = (f"  {sku} {name} x{a['filled']} @ {unit} "
                    f"= {_money(line_total)}")
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        p = price_order(totals)
        out.append(f"  subtotal {_money(p['subtotal'])}")
        out.append(f"  tax {_money(p['tax'])}")
        out.append(f"  shipping {_money(p['shipping'])}")
        out.append(f"  total {_money(p['total'])}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
