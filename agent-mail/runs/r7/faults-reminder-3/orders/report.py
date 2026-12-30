from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(x):
    return f"{Decimal(x).quantize(Decimal('0.01')):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocs, rejected_alloc = allocate(lines, stock)

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    priced_orders = price(allocs, catalog)

    blocks = []
    for oid in sorted(priced_orders):
        priced = priced_orders[oid]
        ls = {a["n"]: a for a in allocs if a["order"] == oid}

        out = [f"ORDER {oid}"]
        partial = False
        for pl in priced["lines"]:
            a = ls[pl["n"]]
            sku = pl["sku"]
            name = catalog.get(sku, {}).get("name", sku)
            text = (
                f"  {sku} {name} x{pl['filled']} @ {_money(pl['unit'])}"
                f" = {_money(pl['total'])}"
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
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
