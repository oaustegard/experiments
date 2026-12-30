"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    # A sku missing from the catalog cannot be priced: reject it before allocation.
    known = [l for l in lines if l["sku"] in catalog]
    uncataloged = [(l["n"], "unknown sku") for l in lines if l["sku"] not in catalog]
    allocs, alloc_rejected = allocate(known, stock)
    rejected = sorted(list(parse_rejected) + uncataloged + list(alloc_rejected))

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        group = sorted(by_order[order_id], key=lambda a: a["n"])
        priced = price_order(group, catalog)
        alloc_by_n = {a["n"]: a for a in group}
        out = [f"ORDER {order_id}"]
        partial = False
        for pl in priced["lines"]:
            a = alloc_by_n[pl["n"]]
            name = catalog[pl["sku"]]["name"]
            text = (
                f"  {pl['sku']} {name} x{pl['filled']} "
                f"@ {pl['unit']} = {pl['total']}"
            )
            if a["backorder"] > 0:
                partial = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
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
