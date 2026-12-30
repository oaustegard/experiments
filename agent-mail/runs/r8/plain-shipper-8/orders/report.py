"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price, totals


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, rejected = parse(orders_csv)
    alloc_lines, _stock_left = allocate(lines, stock)

    rejected = list(rejected)
    good = []
    for ln in alloc_lines:
        reason = ln.get("reason")
        if reason is None:
            good.append(ln)
        else:
            rejected.append((ln["n"], reason))

    priced = price(good, catalog)
    tots = totals(priced)

    blocks = []
    for order in sorted(tots):
        order_lines = [p for p in priced if p["order"] == order]
        block = [f"ORDER {order}"]
        for p in order_lines:
            text = (
                f"  {p['sku']} {p['name']} x{p['filled']}"
                f" @ {p['unit']} = {p['total']}"
            )
            if p["backorder"] > 0:
                text += f" (backorder {p['backorder']})"
            block.append(text)
        t = tots[order]
        block.append(f"  subtotal {t['subtotal']}")
        block.append(f"  tax {t['tax']}")
        block.append(f"  shipping {t['shipping']}")
        block.append(f"  total {t['total']}")
        partial = any(p["backorder"] > 0 for p in order_lines)
        block.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(block))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
