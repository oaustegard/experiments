RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to accepted order lines.

    Lines are processed in ascending line-number order. A line whose sku is not
    in ``stock`` is rejected. Otherwise filled = min(qty, available), where
    available is the remaining stock minus a reserve of RESERVE units per sku
    (never below zero). The caller's ``stock`` dict is not mutated.

    Returns (allocs, rejected):
      allocs   -- list of dict n, order, sku, qty, filled, backorder
      rejected -- list of (n, reason) tuples
    """
    remaining = dict(stock)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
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
