"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dict with keys n, order, sku, qty (input order)
  stock:     dict sku -> int units on hand (never mutated)
  allocated: list of dict n, order, sku, qty, filled, backorder (input order)
  rejected:  list of (n, reason) tuples; reason 'unknown sku'
"""


RESERVE = 2


def allocate(lines, stock):
    remaining = dict(stock)
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # RESERVE: 2 units per sku are never allocated (o2.2)
        available = max(0, remaining[sku] - RESERVE)
        filled = min(qty, available)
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
