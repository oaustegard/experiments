"""Entry point: run the pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def _money(x):
    return f"{x:.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    priced = price_orders(allocated, catalog)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for a in allocated:
        by_order.setdefault(a["order"], {})[a["sku"]] = a

    blocks = []
    for oid in sorted(priced):
        o = priced[oid]
        src = by_order.get(oid, {})
        out = [f"ORDER {oid}"]
        for pl in o["lines"]:
            sku = pl["sku"]
            a = src[sku]
            name = catalog[sku]["name"]
            line = (f"  {sku} {name} x{pl['filled']} @ {_money(pl['unit'])}"
                    f" = {_money(pl['total'])}")
            if a["backorder"] > 0:
                line += f" (backorder {a['backorder']})"
            out.append(line)
        out.append(f"  subtotal {_money(o['subtotal'])}")
        out.append(f"  tax {_money(o['tax'])}")
        out.append(f"  shipping {_money(o['shipping'])}")
        out.append(f"  total {_money(o['total'])}")
        partial = any(a["backorder"] > 0 for a in src.values())
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
