RESERVE_UNITS = 2


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: {sku: int} units on hand. Never mutated.
    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder (input order)
      rejected: list of (n, reason) tuples
    """
    remaining = dict(stock)
    ordered = sorted(lines, key=lambda ln: ln["n"])
    allocs = []
    rejected = []
    for ln in ordered:
        sku = ln["sku"]
        qty = ln["qty"]
        if sku not in stock:
            rejected.append((ln["n"], "unknown sku"))
            continue
        # Bob's rule o2: keep RESERVE_UNITS of every sku in reserve.
        available = max(0, remaining[sku] - RESERVE_UNITS)
        filled = min(qty, available)
        backorder = qty - filled
        remaining[sku] -= filled
        allocs.append({
            "n": ln["n"],
            "order": ln["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocs, rejected
