from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def process(orders_csv, catalog, stock):
    # 1. parse the order text
    lines, parse_rejected = parse(orders_csv)

    # 2. allocate stock to the lines
    allocs, alloc_rejected = allocate(lines, stock)

    # 3. group allocated lines by order, keeping input order within each order
    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        has_backorder = False
        for a, pl in zip(group, priced["lines"]):
            sku = a["sku"]
            name = catalog.get(sku, {}).get("name", sku)
            text = f"  {sku} {name} x{a['filled']} @ {pl['unit']} = {pl['total']}"
            if a["backorder"] > 0:
                has_backorder = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    # 4. rejections from parser and allocator, sorted by line number
    rejected = sorted(
        [(n, reason) for n, reason in list(parse_rejected) + list(alloc_rejected)],
        key=lambda r: r[0],
    )
    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
