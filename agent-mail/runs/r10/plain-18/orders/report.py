"""Entry point: run the order pipeline and render the invoice text."""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown skus are rejected here, against the catalog.
    known = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    # Every catalog sku has a stock figure (0 when absent), so a known sku
    # with no stock becomes a backorder instead of a rejection.
    full_stock = {sku: stock.get(sku, 0) for sku in catalog}
    allocated, alloc_rejected = allocate(known, full_stock)
    rejected.extend(alloc_rejected)

    by_order = {}
    for ln in allocated:  # allocate returns lines in line-number order
        by_order.setdefault(ln["order"], []).append(ln)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [{"sku": ln["sku"], "filled": ln["filled"]} for ln in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for ln, pl in zip(order_lines, priced["lines"]):
            name = catalog[ln["sku"]]["name"]
            row = (f"  {ln['sku']} {name} x{ln['filled']} @ {pl['unit']} "
                   f"= {pl['total']}")
            if ln["backorder"] > 0:
                row += f" (backorder {ln['backorder']})"
            out.append(row)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        status = "PARTIAL" if any(ln["backorder"] > 0 for ln in order_lines) else "COMPLETE"
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    if rejected:
        rows = ["REJECTED"]
        for n, reason in sorted(rejected):
            rows.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rows))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
