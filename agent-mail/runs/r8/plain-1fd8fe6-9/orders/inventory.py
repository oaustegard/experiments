"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dict with keys n, order, sku, qty (accepted, merged lines).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocated, rejected):
      allocated: list of dict n, order, sku, qty, filled, backorder (input order)
      rejected:  list of (n, reason) tuples
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocatable.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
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
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocated, rejected
