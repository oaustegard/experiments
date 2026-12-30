"""Stock allocation for accepted order lines.

Contract:
    allocate(lines: list[dict n,order,sku,qty], stock: dict[str,int])
        -> (allocs: list[dict n,order,sku,qty,filled,backorder],
            rejected: list[tuple(n, reason)])
"""


def allocate(lines, stock):
    remaining = dict(stock)  # never mutate the caller's dict
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # Keep 2 units of every sku in reserve (bob's rule o2).
        sellable = max(0, remaining[sku] - 2)
        filled = min(qty, sellable)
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
