"""Stock allocation for accepted order lines.

Contract:
    allocate(lines: list[dict n:int order:str sku:str qty:int],
             stock: dict[str, int])
        -> (allocated: list[dict n:int order:str sku:str qty:int filled:int backorder:int],
            rejected: list[tuple n:int reason:str])
"""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Lines are processed in ascending order of their line number ``n``.
    A line whose sku is not in ``stock`` is rejected with reason
    ``"unknown sku"``. Otherwise filled = min(qty, remaining) and
    backorder = qty - filled. The caller's ``stock`` dict is not mutated.
    """
    # Reserve: 2 units of every sku are never allocated.
    remaining = {sku: max(0, count - 2) for sku, count in stock.items()}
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
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocated, rejected
