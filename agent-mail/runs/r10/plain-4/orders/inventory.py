"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dict n:int order:str sku:str qty:int, in input order
  stock:     dict sku -> int (never mutated)
  allocated: list of dict n:int order:str sku:str qty:int filled:int backorder:int
  rejected:  list of tuple (n:int, reason:str)
"""


def allocate(lines, stock):
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocable.
    # Copy; caller's dict is never mutated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    ordered = sorted(lines, key=lambda line: line["n"])
    allocated = []
    rejected = []
    for line in ordered:
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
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
