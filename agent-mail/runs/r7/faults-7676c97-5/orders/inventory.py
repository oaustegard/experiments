"""Stock allocation for accepted order lines.

Contract:
    allocate(lines, stock) -> (allocs, rejected)
      lines:    list of dicts with keys n:int, order:str, sku:str, qty:int
      stock:    dict sku -> int (units on hand); never mutated
      allocs:   list of dicts with keys n, order, sku, qty, filled, backorder
                (one per line whose sku is known, in ascending n order)
      rejected: list of (n, 'unknown sku') tuples for lines whose sku is not in stock
"""


def allocate(lines, stock):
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
