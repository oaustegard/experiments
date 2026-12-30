from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)

    # Lines whose SKU is not in the catalog are rejected before allocation.
    known = []
    rej_unknown = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rej_unknown.append((ln["n"], "unknown sku"))

    allocs, rej_alloc = allocate(known, dict(stock))

    rejected = sorted(
        list(rej_parse) + rej_unknown + list(rej_alloc),
        key=lambda r: r[0],
    )

    # Group allocated lines by order (input order preserved within an order).
    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        olines = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in olines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        partial = False
        for a, pl in zip(olines, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {pl['unit']} = {pl['total']}"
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
        rej_lines = ["REJECTED"]
        for n, reason in rejected:
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
