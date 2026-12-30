from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = list(rejected) + list(alloc_rejected)

    grouped = {}
    for line in allocated:
        grouped.setdefault(line["order"], []).append(line)
    order_ids = sorted(grouped)

    priced_input = [
        {
            "order": oid,
            "lines": [{"sku": l["sku"], "filled": l["filled"]} for l in grouped[oid]],
        }
        for oid in order_ids
    ]
    priced = {p["order"]: p for p in price(priced_input, catalog)}

    blocks = []
    for oid in order_ids:
        p = priced[oid]
        alloc_lines = grouped[oid]
        out = [f"ORDER {oid}"]
        has_backorder = False
        for alloc, pl in zip(alloc_lines, p["lines"]):
            text = (
                f"  {pl['sku']} {pl['name']} x{pl['filled']} "
                f"@ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if alloc["backorder"] > 0:
                has_backorder = True
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(p['subtotal'])}")
        out.append(f"  tax {_money(p['tax'])}")
        out.append(f"  shipping {_money(p['shipping'])}")
        out.append(f"  total {_money(p['total'])}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
