"""Entry point for the orders package: run the pipeline and render the invoice.

Contract:
    process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import unit_price, line_total, price_order


def _reject_text(rejected):
    return [f"  line {n}: {reason}" for n, reason in sorted(rejected)]


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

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
            name = catalog.get(sku, {}).get("name", sku)
            unit = unit_price(sku, catalog)
            total = line_total(sku, a["filled"], catalog)
            totals.append(total)
            text = f"  {sku} {name} x{a['filled']} @ {unit} = {total}"
            if a["backorder"] > 0:
                partial = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        summary = price_order(totals)
        out.append(f"  subtotal {summary['subtotal']}")
        out.append(f"  tax {summary['tax']}")
        out.append(f"  shipping {summary['shipping']}")
        out.append(f"  total {summary['total']}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    rejected = list(parse_rejected) + list(alloc_rejected)
    if rejected:
        blocks.append("\n".join(["REJECTED"] + _reject_text(rejected)))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
