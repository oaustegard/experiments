RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to order lines in ascending line-number order.

    Returns (allocs, rejected):
      allocs   -- list of dicts with n, order, sku, qty, filled, backorder
      rejected -- list of (n, reason) tuples
    The caller's stock dict is never mutated.
    """
    remaining = {}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        if sku not in remaining:
            # Keep RESERVE units of every sku back; never below zero.
            remaining[sku] = max(stock[sku] - RESERVE, 0)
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
