"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (lines, rejected)
  lines:    list of dicts with keys n, order, sku, qty (input order kept)
  stock:    dict sku -> units on hand (never mutated)
  returns:  allocated lines (each gains filled and backorder keys),
            and rejected as list of (n, reason) tuples
"""


def allocate(lines, stock):
    remaining = dict(stock)
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        available = max(0, remaining[sku] - 2)  # keep 2 units in reserve (rule o2)
        filled = min(qty, available)
        backorder = qty - filled
        remaining[sku] -= filled
        out = dict(line)
        out["filled"] = filled
        out["backorder"] = backorder
        allocated.append(out)
    return allocated, rejected
