from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(text):
    return str(Decimal(text).quantize(Decimal("0.01")))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    known = []
    rejected = list(rejected)
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)
    rejected.sort(key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        ls = groups[oid]
        priced = price_order(ls, catalog)
        out = [f"ORDER {oid}"]
        for a, total in zip(ls, priced["line_totals"]):
            item = catalog[a["sku"]]
            text = (f"  {a['sku']} {item['name']} x{a['filled']} "
                    f"@ {_money(item['price'])} = {total}")
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        if any(a["backorder"] > 0 for a in ls):
            out.append("  status PARTIAL")
        else:
            out.append("  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        blocks.append("\n".join(
            ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
