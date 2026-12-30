RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to accepted lines in input order.

    Returns (allocs, rejected):
      allocs   -- list of dicts n, order, sku, qty, filled, backorder
                  (one per non-rejected line, ascending n)
      rejected -- list of (n, reason) tuples
    The caller's stock dict is never mutated.
    """
    remaining = dict(stock)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        # Keep RESERVE units of every sku in reserve; never below 0.
        available = max(0, remaining[sku] - RESERVE)
        filled = min(qty, available)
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
