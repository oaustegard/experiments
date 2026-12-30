from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return f"{Decimal(x):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown SKUs are rejected here, before stock is allocated.
    known = []
    rejected = list(rejected)
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, dict(stock))
    rejected.extend(alloc_rejected)
    rejected.sort(key=lambda r: r[0])

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        ls = sorted(by_order[order_id], key=lambda l: l["n"])
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in ls], catalog
        )
        out = [f"ORDER {order_id}"]
        for line, p in zip(ls, priced["lines"]):
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']}"
                f" @ {_money(p['unit'])} = {_money(p['total'])}"
            )
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(l["backorder"] > 0 for l in ls)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    sections = list(blocks)
    if rejected:
        rej = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        sections.append("\n".join(rej))

    if not sections:
        return "NO ORDERS"
    return "\n\n".join(sections)
