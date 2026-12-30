"""Entry point: run the order pipeline and render the invoice text."""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = sorted(by_order[order_id], key=lambda l: l["n"])
        priced = price_order(
            [{"sku": l["sku"], "qty": l["filled"], "ordered": l["qty"]}
             for l in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        partial = False
        for src, p in zip(order_lines, priced["lines"]):
            name = catalog[src["sku"]]["name"]
            text = (f"  {src['sku']} {name} x{src['filled']} "
                    f"@ {p['unit']} = {p['total']}")
            if src["backorder"] > 0:
                text += f" (backorder {src['backorder']})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
