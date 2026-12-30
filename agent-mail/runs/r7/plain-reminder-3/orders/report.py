"""Entry point: run the order pipeline and render the invoice text.

    process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, price_order


def _money(value):
    return f"{Decimal(value):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # A line whose sku is not in the catalog cannot be priced: reject it here.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(priceable, stock)
    rejected.extend(alloc_rejected)

    priced = price_lines(allocs, catalog)

    # Group priced lines by order, keeping input order within each order.
    orders = {}
    for line in priced:
        orders.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(orders):
        order_lines = orders[order_id]
        totals = price_order(order_lines)
        out = [f"ORDER {order_id}"]
        for line in order_lines:
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']}"
                f" @ {_money(line['unit'])} = {_money(line['total'])}"
            )
            backorder = line["backorder"]
            if backorder > 0:
                text += f" (backorder {backorder})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        # rule o3 (carol): status line after total
        partial = any(line["backorder"] > 0 for line in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
