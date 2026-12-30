"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
"""

RESERVE = 2  # units of each sku kept back; never allocated


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> units on hand. Never mutated.

    Returns (allocated, rejected):
      allocated: list of dicts n, order, sku, qty, filled, backorder,
                 in processing (line number) order.
      rejected:  list of (n, reason) tuples.
    """
    remaining = dict(stock)  # private copy; caller's dict is untouched
    allocated = []
    rejected = []

    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        # Keep 2 units of every sku in reserve (never below 0).
        available = max(0, remaining[sku] - RESERVE)
        filled = min(qty, available)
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
