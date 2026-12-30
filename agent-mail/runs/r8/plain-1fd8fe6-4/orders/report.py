from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    """Run the order pipeline and return the invoice text."""
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    # Lines whose sku is not in the catalog are rejected here, before allocation.
    known = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    # Group allocated lines by order, keeping input order within each order.
    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        has_backorder = False
        for a, line_total in zip(order_lines, priced["line_totals"]):
            sku = a["sku"]
            entry = catalog[sku]
            # Rule o1: any GIFT- sku is free, its unit price is 0.00.
            unit = "0.00" if sku.startswith("GIFT-") else _money(entry["price"])
            text = (
                f"  {sku} {entry['name']} x{a['filled']} "
                f"@ {unit} = {line_total}"
            )
            if a["backorder"] > 0:
                has_backorder = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
