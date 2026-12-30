"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return format(Decimal(value), ".2f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    known = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    groups = {}
    for ln in allocated:
        groups.setdefault(ln["order"], []).append(ln)

    blocks = []
    for order_id in sorted(groups):
        ls = groups[order_id]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in ls], catalog
        )
        out = [f"ORDER {order_id}"]
        for l, amount in zip(ls, priced["lines"]):
            item = catalog[l["sku"]]
            text = (
                f"  {l['sku']} {item['name']} x{l['filled']} "
                f"@ {_money(item['price'])} = {_money(amount)}"
            )
            if l["backorder"] > 0:
                text += f" (backorder {l['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(l["backorder"] > 0 for l in ls)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
