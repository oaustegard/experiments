"""Stock allocation for accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int],
             stock:dict[str,int])
        -> (allocations:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in input order (ascending line number).

    Returns (allocations, rejected). The caller's ``stock`` dict is not mutated.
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
        # Keep 2 units of every sku in reserve (never allocated).
        available = max(0, remaining[sku] - 2)
        filled = min(qty, available)
        backorder = qty - filled
        remaining[sku] -= filled

        allocations.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })

    return allocations, rejected
