from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order

CENT = Decimal("0.01")


def _money(value):
    return format(Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP), ".2f")


def process(orders_csv, catalog, stock):
    lines, rej1 = parse(orders_csv)
    allocs, rej2 = allocate(lines, stock)
    rejected = sorted(list(rej1) + list(rej2), key=lambda r: r[0])

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(by_order):
        group = sorted(by_order[oid], key=lambda a: a["n"])
        priced = price_order(
            [{"n": a["n"], "sku": a["sku"], "filled": a["filled"]} for a in group],
            catalog,
        )
        backorder = {a["n"]: a["backorder"] for a in group}
        out = ["ORDER " + oid]
        for pl in priced["lines"]:
            text = (
                f"  {pl['sku']} {pl['name']} x{pl['filled']} @ "
                f"{_money(pl['unit'])} = {_money(pl['line_total'])}"
            )
            if backorder[pl["n"]] > 0:
                text += f" (backorder {backorder[pl['n']]})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(b > 0 for b in backorder.values())
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
