from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, summarize


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown SKUs are rejected here, before allocation.
    known = []
    rejects = {}
    for line in lines:
        if line["sku"] not in catalog:
            rejects.setdefault(line["n"], "unknown sku")
        else:
            known.append(line)
    for n, reason in rejected:
        rejects.setdefault(n, reason)

    # allocate() rejects any SKU missing from the stock dict it gets, so pass stock as is.
    allocs, alloc_rejected = allocate(known, stock)
    for n, reason in alloc_rejected:
        rejects.setdefault(n, reason)

    # Group allocated lines by order, preserving input order.
    orders = {}
    for a in allocs:
        orders.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(orders):
        group = orders[order_id]
        priced = price_lines(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        totals = summarize(
            [
                {"sku": a["sku"], "filled": a["filled"],
                 "unit": p["unit"], "total": p["total"]}
                for a, p in zip(group, priced)
            ]
        )
        out = [f"ORDER {order_id}"]
        for a, p in zip(group, priced):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {p['unit']} = {p['total']}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {totals['subtotal']}")
        out.append(f"  tax {totals['tax']}")
        out.append(f"  shipping {totals['shipping']}")
        out.append(f"  total {totals['total']}")
        partial = any(a["backorder"] > 0 for a in group)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejects:
        out = ["REJECTED"]
        for n in sorted(rejects):
            out.append(f"  line {n}: {rejects[n]}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
