"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(value):
    return "{:.2f}".format(value)


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocations, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for alloc in allocations:
        groups.setdefault(alloc["order"], []).append(alloc)

    sections = []
    for order_id in sorted(groups):
        allocs = groups[order_id]
        # pricing excludes lines with filled 0; those are priced separately
        priced_input = [{"sku": a["sku"], "filled": a["filled"]}
                        for a in allocs if a["filled"] > 0]
        priced = price_order(priced_input, catalog)
        priced_iter = iter(priced["lines"])

        block = ["ORDER " + order_id]
        partial = False
        for a in allocs:
            if a["filled"] > 0:
                p = next(priced_iter)
                unit, total = p["unit"], p["total"]
            else:
                unit, total = price_line(a["sku"], 0, catalog)
            name = catalog[a["sku"]]["name"]
            text = "  {} {} x{} @ {} = {}".format(
                a["sku"], name, a["filled"], _money(unit), _money(total))
            if a["backorder"] > 0:
                text += " (backorder {})".format(a["backorder"])
                partial = True
            block.append(text)

        block.append("  subtotal " + _money(priced["subtotal"]))
        block.append("  tax " + _money(priced["tax"]))
        block.append("  shipping " + _money(priced["shipping"]))
        block.append("  total " + _money(priced["total"]))
        block.append("  status PARTIAL" if partial else "  status COMPLETE")
        sections.append("\n".join(block))

    if rejected:
        rej_block = ["REJECTED"]
        for n, reason in rejected:
            rej_block.append("  line {}: {}".format(n, reason))
        sections.append("\n".join(rej_block))

    if not sections:
        return "NO ORDERS"
    return "\n\n".join(sections)
