"""Stock allocation for accepted order lines.

Contract:
    allocate(lines:list[dict n:int order:str sku:str qty:int], stock:dict[str,int])
        -> (allocated:list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected:list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    # Work on a copy so the caller's stock dict is never mutated.
    # Reserve rule: 2 units of every sku are kept back; never below 0.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []

    # Process in input order: ascending line number across all orders.
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        backorder = qty - filled
        remaining[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })

    return allocated, rejected
