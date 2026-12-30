"""Allocate stock to accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int],
             stock:dict[str,int])
        -> (allocs:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Lines are processed in ascending line number. A line whose sku is not in
    `stock` is rejected with reason 'unknown sku'. Otherwise the line is filled
    as far as remaining stock allows; the rest is a backorder. The caller's
    `stock` dict is never mutated.
    """
    # Reserve rule (bob's RULE o2): keep 2 units of every sku back, so only
    # max(0, stock - 2) units are allocatable.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocs.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocs, rejected
