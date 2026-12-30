from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    # Lines for SKUs missing from the catalog cannot be priced: reject them here.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        ls = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in ls], catalog
        )
        out = [f"ORDER {order_id}"]
        for a, pl in zip(ls, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {pl['unit']} = {pl['total']}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        partial = any(a["backorder"] > 0 for a in ls)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        rej = sorted(rejected, key=lambda r: r[0])
        blocks.append(
            "REJECTED\n" + "\n".join(f"  line {n}: {reason}" for n, reason in rej)
        )

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
