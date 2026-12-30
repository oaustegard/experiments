"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dict with keys n, order, sku, qty (sorted by n is the caller's job;
           processed in the order given).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocated, rejected):
      allocated: list of dict n, order, sku, qty, filled, backorder
      rejected:  list of (n, reason) tuples
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    for line in lines:
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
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
