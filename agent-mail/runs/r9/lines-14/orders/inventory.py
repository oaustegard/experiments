"""Stock allocation for accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int], stock:dict[str,int])
        -> (allocated:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""

RESERVE = 2  # units of every sku kept back; never allocated


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    The caller's ``stock`` dict is never mutated.
    """
    remaining = dict(stock)
    allocated = []
    rejected = []

    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue

        available = max(remaining[sku] - RESERVE, 0)
        filled = min(qty, available)
        remaining[sku] -= filled

        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })

    return allocated, rejected
