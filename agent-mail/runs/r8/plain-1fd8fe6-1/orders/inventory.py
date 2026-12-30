"""Allocate stock to accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int], stock:dict[str,int])
        -> (lines:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""

# Units of every sku kept back and never allocated.
RESERVE = 2


def allocate(lines, stock):
    remaining = dict(stock)  # never mutate the caller's dict
    allocated = []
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
        out = dict(line)
        out["filled"] = filled
        out["backorder"] = qty - filled
        allocated.append(out)
    return allocated, rejected
