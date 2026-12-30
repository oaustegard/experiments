"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dicts with keys n, order, sku, qty
  stock:     dict sku -> units on hand (never mutated)
  allocated: list of dicts n, order, sku, qty, filled, backorder
  rejected:  list of (n, reason) tuples
"""


def allocate(lines, stock):
    # work on a copy; caller's dict is untouched. Keep 2 units of every sku
    # in reserve: only (stock - 2), never below 0, can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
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
