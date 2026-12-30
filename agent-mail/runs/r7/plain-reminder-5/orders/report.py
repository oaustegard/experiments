"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict[str, {name:str price:str}], stock:dict[str,int]) -> str

Pipeline (call order owned here):
    parse -> allocate -> price_lines -> order_totals -> render
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, order_totals


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocated, rejected_alloc = allocate(lines, stock)
    priced = price_lines(allocated, catalog)
    totals = order_totals(priced)

    # Backorder info lives on the allocated lines, keyed by line number.
    backorder_by_n = {a["n"]: a["backorder"] for a in allocated}

    # Group priced lines by order, keeping input order within each order.
    groups = {}
    for p in priced:
        groups.setdefault(p["order"], []).append(p)

    blocks = []
    for order_id in sorted(groups):
        plines = groups[order_id]
        t = totals[order_id]
        out = [f"ORDER {order_id}"]
        partial = False
        for p in plines:
            name = catalog[p["sku"]]["name"]
            text = (f"  {p['sku']} {name} x{p['filled']} "
                    f"@ {p['unit_price']} = {p['line_total']}")
            backorder = backorder_by_n.get(p["n"], 0)
            if backorder > 0:
                text += f" (backorder {backorder})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {t['subtotal']}")
        out.append(f"  tax {t['tax']}")
        out.append(f"  shipping {t['shipping']}")
        out.append(f"  total {t['total']}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])
    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
