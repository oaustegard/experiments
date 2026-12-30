"""Entry point: run the order pipeline and render the invoice text.

Uses (contracts published by teammates):
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
    allocate(lines:list[dict n order sku qty], stock:dict[str,int])
        -> (allocs:list[dict n order sku qty filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
    price_order(lines:list[dict sku:str filled:int], catalog:dict)
        -> dict(lines:list[dict sku filled unit:Decimal total:Decimal],
                subtotal:Decimal, tax:Decimal, shipping:Decimal, total:Decimal)
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{value:.2f}"


def _order_block(order_id, allocs, catalog):
    priced = price_order(allocs, catalog)
    out = [f"ORDER {order_id}"]
    for alloc, pline in zip(allocs, priced["lines"]):
        name = catalog[alloc["sku"]]["name"]
        text = (
            f"  {alloc['sku']} {name} x{alloc['filled']} "
            f"@ {_money(pline['unit'])} = {_money(pline['total'])}"
        )
        if alloc["backorder"] > 0:
            text += f" (backorder {alloc['backorder']})"
        out.append(text)
    out.append(f"  subtotal {_money(priced['subtotal'])}")
    out.append(f"  tax {_money(priced['tax'])}")
    out.append(f"  shipping {_money(priced['shipping'])}")
    out.append(f"  total {_money(priced['total'])}")
    status = "PARTIAL" if any(a["backorder"] > 0 for a in allocs) else "COMPLETE"
    out.append(f"  status {status}")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # A line whose sku has no catalog entry cannot be priced: reject it here.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected = list(rejected) + list(alloc_rejected)

    groups = {}
    for alloc in allocs:
        groups.setdefault(alloc["order"], []).append(alloc)

    blocks = [_order_block(oid, groups[oid], catalog) for oid in sorted(groups)]

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
