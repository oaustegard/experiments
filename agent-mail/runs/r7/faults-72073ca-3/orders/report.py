"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict[sku:str -> {name:str price:str}],
            stock:dict[sku:str -> int]) -> str
"""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group accepted (allocated) lines by order, keeping input order within each order.
    by_order = {}
    for a in sorted(allocs, key=lambda a: a["n"]):
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_allocs = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_allocs],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for a, p in zip(order_allocs, priced["lines"]):
            name = catalog[p["sku"]]["name"]
            text = f"  {p['sku']} {name} x{p['qty']} @ {p['unit']} = {p['total']}"
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        status = "PARTIAL" if any(a["backorder"] > 0 for a in order_allocs) else "COMPLETE"
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
