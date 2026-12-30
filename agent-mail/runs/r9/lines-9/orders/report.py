from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return str(Decimal(x).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for ln in allocated:
        groups.setdefault(ln["order"], []).append(ln)

    blocks = []
    for oid in sorted(groups):
        group = groups[oid]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in group], catalog
        )
        out = [f"ORDER {oid}"]
        for src, pl in zip(group, priced["lines"]):
            text = (
                f"  {pl['sku']} {pl['name']} x{pl['filled']} "
                f"@ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if src["backorder"] > 0:
                text += f" (backorder {src['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(src["backorder"] > 0 for src in group)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
