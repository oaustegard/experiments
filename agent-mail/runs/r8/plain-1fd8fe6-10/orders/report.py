"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _order_block(order_id, allocs, catalog):
    priced, subtotal, tax, shipping, total = price_order(allocs, catalog)
    out = [f"ORDER {order_id}"]
    backordered = False
    for alloc, line in zip(allocs, priced):
        sku = alloc["sku"]
        name = catalog[sku]["name"]
        text = (f"  {sku} {name} x{alloc['filled']} @ {line['unit_price']}"
                f" = {line['line_total']}")
        if alloc["backorder"] > 0:
            backordered = True
            text += f" (backorder {alloc['backorder']})"
        out.append(text)
    out.append(f"  subtotal {subtotal}")
    out.append(f"  tax {tax}")
    out.append(f"  shipping {shipping}")
    out.append(f"  total {total}")
    out.append("  status PARTIAL" if backordered else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    """Run parse -> allocate -> price and return the invoice text."""
    lines, rejected = parse(orders_csv)

    # A sku that is not in the catalog cannot be priced: reject it here.
    accepted = []
    for line in lines:
        if line["sku"] in catalog:
            accepted.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(accepted, stock)
    rejected.extend(alloc_rejected)

    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = [_order_block(oid, by_order[oid], catalog)
              for oid in sorted(by_order)]

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
