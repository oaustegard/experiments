"""Allocate stock to accepted order lines.

Contract:
    allocate(lines: list[dict n:int order:str sku:str qty:int],
             stock: dict[str, int])
        -> (allocated: list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected: list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Lines whose sku is not in ``stock`` are rejected with reason
    ``'unknown sku'``. Other lines get ``filled = min(qty, remaining)`` and
    ``backorder = qty - filled``. The caller's ``stock`` dict is not mutated.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0,
    # is available for allocation.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    ordered = sorted(lines, key=lambda line: line["n"])
    for line in ordered:
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        backorder = qty - filled
        remaining[sku] -= filled
        entry = dict(line)
        entry["filled"] = filled
        entry["backorder"] = backorder
        allocated.append(entry)
    return allocated, rejected
