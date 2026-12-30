"""Allocate stock to accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int],
             stock:dict[str,int])
        -> (allocs:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    Lines whose sku is not in ``stock`` are rejected with reason
    ``unknown sku``. Other lines get ``filled = min(qty, remaining)`` and
    ``backorder = qty - filled``. The caller's ``stock`` dict is not mutated.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0,
    # can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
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
