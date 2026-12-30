"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
  lines:     list of dicts with keys n, order, sku, qty (in any order)
  stock:     dict sku -> int (never mutated)
  allocated: list of dicts n, order, sku, qty, filled, backorder (input order)
  rejected:  list of (n, reason) tuples
"""


def allocate(lines, stock):
    # RULE o2: keep 2 units of every sku in reserve; never allocate below 0.
    remaining = {sku: max(0, n - 2) for sku, n in stock.items()}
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
