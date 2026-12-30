from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(x):
    return str(Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, dict(stock))

    rejected = {}
    for n, reason in list(rej_parse) + list(rej_alloc):
        rejected.setdefault(n, reason)

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        ls = groups[oid]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in ls], catalog
        )
        out = [f"ORDER {oid}"]
        for a, line_total in zip(ls, priced["line_totals"]):
            info = catalog[a["sku"]]
            s = (
                f"  {a['sku']} {info['name']} x{a['filled']} "
                f"@ {_money(info['price'])} = {_money(line_total)}"
            )
            if a["backorder"] > 0:
                s += f" (backorder {a['backorder']})"
            out.append(s)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in ls)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        rb = ["REJECTED"]
        for n in sorted(rejected):
            rb.append(f"  line {n}: {rejected[n]}")
        blocks.append("\n".join(rb))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
