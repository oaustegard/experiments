"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:    list[dict n:int order:str sku:str qty:int]  (merged, accepted lines)
  stock:    dict[str, int]  (never mutated)
  allocated: list[dict n:int order:str sku:str qty:int filled:int backorder:int]
  rejected:  list[tuple n:int reason:str]
"""


def allocate(lines, stock):
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocable.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}  # copy: never mutate caller's dict
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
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
