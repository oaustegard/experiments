"""Pricing helpers.

total(items) takes a list of (sku, unit_price_dollars, qty) tuples and returns
the order total as a float number of dollars.
"""


def total(items: list[tuple[str, float, int]]) -> float:
    """Return the order total in dollars.

    Each item is (sku, unit_price_dollars, qty).
    """
    return float(sum(unit_price * qty for _sku, unit_price, qty in items))
