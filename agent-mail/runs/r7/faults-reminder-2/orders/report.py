from decimal import Decimal

from orders import parser, inventory, pricing


def _money(value):
    return format(Decimal(str(value)).quantize(Decimal("0.01")), "f")


def _order_block(order_id, lines, totals):
    out = [f"ORDER {order_id}"]
    has_backorder = False
    for line in lines:
        text = (
            f"  {line['sku']} {line['name']} x{line['filled']} "
            f"@ {_money(line['unit'])} = {_money(line['total'])}"
        )
        if line["backorder"] > 0:
            has_backorder = True
            text += f" (backorder {line['backorder']})"
        out.append(text)
    out.append(f"  subtotal {_money(totals['subtotal'])}")
    out.append(f"  tax {_money(totals['tax'])}")
    out.append(f"  shipping {_money(totals['shipping'])}")
    out.append(f"  total {_money(totals['total'])}")
    out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parser.parse(orders_csv)
    allocs = inventory.allocate(lines, stock)
    alloc_rejected = [(a["n"], a["reason"]) for a in allocs if "reason" in a]
    allocs = [a for a in allocs if "reason" not in a]
    rejected = sorted(list(parse_rejected) + alloc_rejected, key=lambda r: r[0])

    priced = pricing.price(allocs, catalog)
    totals_by_order = pricing.order_totals(priced)

    grouped = {}
    for line in priced:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        blocks.append(_order_block(order_id, grouped[order_id], totals_by_order[order_id]))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in rejected:
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
