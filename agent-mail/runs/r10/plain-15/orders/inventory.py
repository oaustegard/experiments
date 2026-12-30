"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:    list of dict with keys n, order, sku, qty (already merged, any order)
  stock:    dict sku -> int units on hand (never mutated; 2 per sku reserved)
  allocated: list of dict n, order, sku, qty, filled, backorder (ascending n)
  rejected:  list of (n, reason) tuples; reason 'unknown sku'
"""


def allocate(lines, stock):
    # Keep 2 units of every sku in reserve (never allocated).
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
