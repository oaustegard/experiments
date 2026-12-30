from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value):.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    # A catalog sku with no stock entry is out of stock (backorder), not unknown.
    # Unknown means "not in the catalog".
    known_stock = {sku: stock.get(sku, 0) for sku in catalog}
    allocated, alloc_rejected = allocate(lines, known_stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for line in allocated:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(
            order_id,
            [{"sku": a["sku"], "filled": a["filled"]} for a in group],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for alloc, pl in zip(group, priced["lines"]):
            text = (
                f"  {pl['sku']} {pl['name']} x{pl['filled']} "
                f"@ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['grand_total'])}")
        any_backorder = any(a["backorder"] > 0 for a in group)
        out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
