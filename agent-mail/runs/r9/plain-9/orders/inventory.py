"""Allocate stock to order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list[dict n:int order:str sku:str qty:int]  (input order)
  stock:     dict[sku:str -> int]  (not mutated)
  allocated: list[dict n order sku qty filled backorder]  (same order as input,
             unknown-sku lines excluded; filled may be 0)
  rejected:  list[tuple (n:int, reason:str)]  ('unknown sku')
"""


def allocate(lines, stock):
    # Rule o2: keep 2 units of every sku in reserve.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        item = dict(line)
        item["filled"] = filled
        item["backorder"] = qty - filled
        allocated.append(item)
    return allocated, rejected
