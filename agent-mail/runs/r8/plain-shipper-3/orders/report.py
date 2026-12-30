from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return format(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP), "f")


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocated, rejected_alloc = allocate(lines, stock)

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    groups = {}
    for a in allocated:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        group = sorted(groups[order_id], key=lambda a: a["n"])
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        out = [f"ORDER {order_id}"]
        for a, line_total in zip(group, priced["line_totals"]):
            item = catalog[a["sku"]]
            text = (
                f"  {a['sku']} {item['name']} x{a['filled']} "
                f"@ {_money(item['price'])} = {_money(line_total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append(
            "  status PARTIAL"
            if any(a["backorder"] > 0 for a in group)
            else "  status COMPLETE"
        )
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
