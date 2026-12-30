"""Stock allocation for accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int],
             stock:dict[str,int])
        -> (allocs:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    The caller's ``stock`` dict is never mutated; a working copy is used.
    Lines whose sku is absent from ``stock`` are rejected with reason
    ``'unknown sku'`` and receive no allocation.
    """
    remaining = dict(stock)
    allocs = []
    rejected = []

    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue

        qty = line["qty"]
        filled = min(qty, remaining[sku])
        backorder = qty - filled
        remaining[sku] -= filled

        allocs.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })

    return allocs, rejected
