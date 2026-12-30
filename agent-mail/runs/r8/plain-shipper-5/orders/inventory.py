"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dict with keys n, order, sku, qty (input order)
  stock:     dict sku -> int units on hand (never mutated)
  allocated: list of dict with keys n, order, sku, qty, filled, backorder
  rejected:  list of (n, reason) tuples
"""


def allocate(lines, stock):
    # Copy; the caller's dict is never mutated. Keep 2 units of every sku in
    # reserve: only (stock - 2), never below 0, is allocatable.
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
