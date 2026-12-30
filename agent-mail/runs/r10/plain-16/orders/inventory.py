"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:    list of dicts with keys n, order, sku, qty (already merged)
  stock:    dict sku -> units on hand (never mutated); 2 units per sku are
            held in reserve, so only max(0, units - 2) can be allocated
  allocated: list of dicts n, order, sku, qty, filled, backorder,
             in ascending line-number order
  rejected:  list of (n, reason) tuples
"""


def allocate(lines, stock):
    # copy: caller's dict must not change. Keep 2 units of each sku in reserve.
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
