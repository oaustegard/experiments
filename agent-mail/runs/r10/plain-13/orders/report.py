"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown skus (not in catalog) are rejected here, before pricing needs a name/price.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    rejected = list(rejected) + list(alloc_rejected)

    groups = {}
    for entry in allocated:
        groups.setdefault(entry["order"], []).append(entry)

    blocks = []
    for order_id in sorted(groups):
        entries = groups[order_id]
        priced = price_order(
            [{"sku": e["sku"], "filled": e["filled"]} for e in entries],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for entry, p in zip(entries, priced["lines"]):
            name = catalog[entry["sku"]]["name"]
            text = (
                f"  {entry['sku']} {name} x{entry['filled']} "
                f"@ {_money(p['unit_price'])} = {_money(p['line_total'])}"
            )
            if entry["backorder"] > 0:
                text += f" (backorder {entry['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(e["backorder"] > 0 for e in entries)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
