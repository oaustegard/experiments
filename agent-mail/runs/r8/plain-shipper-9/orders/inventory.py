"""Stock allocation for accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int], stock:dict[str,int])
        -> (allocations:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""

# Units of every sku kept in reserve (never allocated).
RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    The caller's ``stock`` dict is never mutated; a working copy is used.
    """
    remaining = dict(stock)
    allocations = []
    rejected = []

    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        available = max(0, remaining[sku] - RESERVE)
        filled = min(qty, available)
        remaining[sku] -= filled
        allocations.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })

    return allocations, rejected
