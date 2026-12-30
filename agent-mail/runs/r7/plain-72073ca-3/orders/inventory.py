"""Stock allocation.

allocate(lines, stock) -> (allocs, rejected)
  lines:    list[dict n:int order:str sku:str qty:int], in any order
  stock:    dict[sku -> int]; never mutated
  allocs:   list[dict n:int order:str sku:str qty:int filled:int backorder:int]
            in input order (ascending line number), one per accepted line
  rejected: list[tuple n:int reason:str]; reason is 'unknown sku'
"""

RESERVE = 2  # units of every sku kept back, never allocated


def allocate(lines, stock):
    remaining = {}  # sku -> units still allocatable (stock minus reserve)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        if sku not in remaining:
            remaining[sku] = max(0, stock[sku] - RESERVE)
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocs.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocs, rejected
