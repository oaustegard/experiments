"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dict(n:int, order:str, sku:str, qty:int), in any order
  stock:     dict[str, int] of units on hand (never mutated)
  allocated: list of dict(n, order, sku, qty, filled, backorder), in input order
  rejected:  list of (n, reason) tuples
"""

RESERVE = 2  # units of every sku held back and never allocated


def allocate(lines, stock):
    ordered = sorted(lines, key=lambda line: line["n"])
    remaining = {}
    allocated = []
    rejected = []
    for line in ordered:
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        if sku not in remaining:
            remaining[sku] = max(0, stock[sku] - RESERVE)
        qty = line["qty"]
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
