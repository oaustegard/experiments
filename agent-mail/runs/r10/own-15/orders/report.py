from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order

CENT = Decimal("0.01")


def _money(value):
    return format(Decimal(value).quantize(CENT), ".2f")


def _order_block(order_id, lines, catalog):
    priced = price_order(lines, catalog)
    out = [f"ORDER {order_id}"]
    for line in priced["lines"]:
        name = catalog[line["sku"]]["name"]
        text = (
            f"  {line['sku']} {name} x{line['filled']} "
            f"@ {_money(line['unit'])} = {_money(line['total'])}"
        )
        if line["backorder"] > 0:
            text += f" (backorder {line['backorder']})"
        out.append(text)
    out.append(f"  subtotal {_money(priced['subtotal'])}")
    out.append(f"  tax {_money(priced['tax'])}")
    out.append(f"  shipping {_money(priced['shipping'])}")
    out.append(f"  total {_money(priced['total'])}")
    partial = any(line["backorder"] > 0 for line in priced["lines"])
    out.append("  status PARTIAL" if partial else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocs, rejected_alloc = allocate(lines, stock)

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    groups = {}
    for alloc in allocs:
        groups.setdefault(alloc["order"], []).append(alloc)

    blocks = [_order_block(oid, groups[oid], catalog) for oid in sorted(groups)]

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
