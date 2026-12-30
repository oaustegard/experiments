"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:    list[dict n:int order:str sku:str qty:int]
  stock:    dict[str, int]  (never mutated)
  allocated: list[dict n:int order:str sku:str qty:int filled:int backorder:int]
  rejected:  list[tuple (n:int, reason:str)]
"""


def allocate(lines, stock):
    # Copy, so the caller's dict is never mutated. Keep 2 units of every sku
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
