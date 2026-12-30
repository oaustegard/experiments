from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    q = Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return format(q, ".2f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    # Unknown SKUs (not in catalog) are rejected here, before allocation.
    known = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)
    rejected.sort(key=lambda r: r[0])

    by_order = {}
    for ln in allocated:
        by_order.setdefault(ln["order"], []).append(ln)

    blocks = []
    for oid in sorted(by_order):
        ols = by_order[oid]
        priced = price_order(ols, catalog)
        out = [f"ORDER {oid}"]
        for ln, line_total in zip(ols, priced["line_totals"]):
            item = catalog[ln["sku"]]
            # RULE o1 (display side): GIFT- skus are free, so their unit price shows 0.00.
            unit = "0.00" if ln["sku"].startswith("GIFT-") else _money(item["price"])
            text = (
                f"  {ln['sku']} {item['name']} x{ln['filled']} "
                f"@ {unit} = {_money(line_total)}"
            )
            if ln["backorder"] > 0:
                text += f" (backorder {ln['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(ln["backorder"] > 0 for ln in ols)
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
