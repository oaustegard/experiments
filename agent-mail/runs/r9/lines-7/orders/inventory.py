"""Allocate stock to order lines."""

RESERVE = 2  # units of every sku kept back and never allocated


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    Returns (alloc, rejected):
      alloc    -- list of dict n:int order:str sku:str qty:int filled:int backorder:int
      rejected -- list of tuple (n:int, reason:str)
    The caller's stock dict is not mutated.
    """
    remaining = dict(stock)
    alloc = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        available = max(remaining[sku] - RESERVE, 0)
        filled = min(line["qty"], available)
        remaining[sku] -= filled
        alloc.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": line["qty"],
            "filled": filled,
            "backorder": line["qty"] - filled,
        })
    return alloc, rejected
