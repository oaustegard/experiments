"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line number.

    lines: list[dict n:int order:str sku:str qty:int]
    stock: dict[str, int] (not mutated)
    Returns (allocated, rejected):
      allocated: list[dict n order sku qty filled:int backorder:int], ascending n
      rejected:  list[tuple (n:int, reason:str)], ascending n
    """
    # Keep 2 units of every sku in reserve: only stock - 2 (never below 0) is allocable.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        item = dict(line)
        item["filled"] = filled
        item["backorder"] = qty - filled
        allocated.append(item)
    return allocated, rejected
