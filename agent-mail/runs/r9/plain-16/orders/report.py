from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return f"{Decimal(x):.2f}"


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, stock)

    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    grouped = {}
    for a in allocs:
        grouped.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(grouped):
        ls = sorted(grouped[oid], key=lambda a: a["n"])
        priced = price_order(
            [{"n": a["n"], "sku": a["sku"], "filled": a["filled"]} for a in ls],
            catalog,
        )
        priced_by_n = {p["n"]: p for p in priced["lines"]}

        out = [f"ORDER {oid}"]
        partial = False
        for a in ls:
            p = priced_by_n[a["n"]]
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {_money(p['unit'])}"
                f" = {_money(p['total'])}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(["REJECTED"] + rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
