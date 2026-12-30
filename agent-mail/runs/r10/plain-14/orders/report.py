from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(value):
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        out = [f"ORDER {oid}"]
        line_totals = []
        partial = False
        for a in groups[oid]:
            sku = a["sku"]
            filled = a["filled"]
            name = catalog[sku]["name"]
            unit = "0.00" if sku.startswith("GIFT-") else _money(catalog[sku]["price"])
            lt = price_line(sku, catalog[sku]["price"], filled)
            line_totals.append(lt)
            text = f"  {sku} {name} x{filled} @ {unit} = {_money(lt)}"
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        totals = price_order(line_totals)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
