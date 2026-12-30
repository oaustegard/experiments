"""Allocate stock to accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int], stock:dict[str,int])
        -> (allocations:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""

RESERVE = 2  # units of every sku kept back and never allocated


def allocate(lines, stock):
    remaining = dict(stock)  # never mutate the caller's dict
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
