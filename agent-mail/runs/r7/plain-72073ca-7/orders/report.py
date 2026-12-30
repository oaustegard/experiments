"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict, stock:dict) -> str
"""
from collections import OrderedDict

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, order_totals, unit_price


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Lines whose sku is not in the catalog are rejected here; allocate()
    # itself rejects skus missing from the stock it is given.
    known_lines = []
    for line in lines:
        if line["sku"] in catalog:
            known_lines.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    usable_stock = {sku: qty for sku, qty in stock.items() if sku in catalog}
    allocs, alloc_rejected = allocate(known_lines, usable_stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group priced lines by order.
    orders = OrderedDict()
    for a in allocs:
        entry = catalog[a["sku"]]
        unit = unit_price(a["sku"], entry["price"])
        total = line_total(a["sku"], entry["price"], a["filled"])
        text = f"  {a['sku']} {entry['name']} x{a['filled']} @ {unit} = {total}"
        if a["backorder"] > 0:
            text += f" (backorder {a['backorder']})"
        orders.setdefault(a["order"], {"lines": [], "totals": []})
        orders[a["order"]]["lines"].append(text)
        orders[a["order"]]["totals"].append(total)

    blocks = []
    for order_id in sorted(orders):
        data = orders[order_id]
        t = order_totals(data["totals"])
        block = [f"ORDER {order_id}"]
        block.extend(data["lines"])
        block.append(f"  subtotal {t['subtotal']}")
        block.append(f"  tax {t['tax']}")
        block.append(f"  shipping {t['shipping']}")
        block.append(f"  total {t['total']}")
        blocks.append("\n".join(block))

    if rejected:
        block = ["REJECTED"]
        block.extend(f"  line {n}: {reason}" for n, reason in rejected)
        blocks.append("\n".join(block))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
