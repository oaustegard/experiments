from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    d = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return format(d, "f")


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)

    # Unknown SKUs are rejected here: allocate/price only know stock and catalog.
    known = []
    unknown_rejected = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            unknown_rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    priced, summary = price(allocated, catalog)

    # Per-line info from allocation (filled/backorder) keyed by line number.
    alloc_by_n = {a["n"]: a for a in allocated}
    priced_by_n = {p["n"]: p for p in priced}

    rejected = sorted(
        list(parse_rejected) + unknown_rejected + list(alloc_rejected),
        key=lambda r: r[0],
    )

    # Group priced lines by order (input order preserved by n).
    by_order = {}
    for p in sorted(priced, key=lambda p: p["n"]):
        by_order.setdefault(p["order"], []).append(p)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        s = summary[order_id]
        out = ["ORDER " + order_id]
        partial = False
        for p in order_lines:
            a = alloc_by_n[p["n"]]
            name = catalog[p["sku"]]["name"]
            line = "  {sku} {name} x{filled} @ {unit} = {total}".format(
                sku=p["sku"],
                name=name,
                filled=p["filled"],
                unit=_money(p["unit"]),
                total=_money(p["total"]),
            )
            if a["backorder"] > 0:
                partial = True
                line += " (backorder {})".format(a["backorder"])
            out.append(line)
        out.append("  subtotal " + _money(s["subtotal"]))
        out.append("  tax " + _money(s["tax"]))
        out.append("  shipping " + _money(s["shipping"]))
        out.append("  total " + _money(s["total"]))
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append("  line {}: {}".format(n, reason))
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
