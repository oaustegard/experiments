"""Stock allocation.

allocate(lines, stock) -> (allocated, rejected)
  lines:    list of dicts {n:int, order:str, sku:str, qty:int}, accepted lines
  stock:    {sku: int}; never mutated
  allocated: list of dicts {n, order, sku, qty, filled, backorder}, input order
  rejected:  list of tuples (n, reason); reason is 'unknown sku'
"""


def allocate(lines, stock):
    # Keep 2 units of every sku in reserve: only stock - 2 (never below 0) is allocatable.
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
