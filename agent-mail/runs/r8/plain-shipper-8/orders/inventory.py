"""Allocate stock to accepted order lines.

allocate(lines, stock) -> (lines_out, stock_left)
  lines: list of dicts with keys n, order, sku, qty (in input order).
  stock: dict sku -> int. Never mutated.
  lines_out: one dict per input line, same order, with keys
      n, order, sku, qty, filled, backorder, reason
    reason is 'unknown sku' for skus absent from stock (filled=backorder=0),
    otherwise None.
  stock_left: new dict sku -> int with remaining units.
"""


def allocate(lines, stock):
    remaining = dict(stock)
    out = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        rec = {
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": 0,
            "backorder": 0,
            "reason": None,
        }
        if sku not in remaining:
            rec["backorder"] = 0
            rec["reason"] = "unknown sku"
        else:
            # RULE o2: keep 2 units of every sku in reserve.
            available = max(remaining[sku] - 2, 0)
            filled = min(qty, available)
            rec["filled"] = filled
            rec["backorder"] = qty - filled
            remaining[sku] -= filled
        out.append(rec)
    return out, remaining
