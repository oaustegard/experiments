"""Pricing helpers for order totals."""


def total(items: list[tuple[str, float, int]]) -> int:
    """Return the order total as an integer number of cents.

    Each item is a (sku, unit_price_dollars, qty) tuple.
    """
    cents = 0
    for _sku, unit_price, qty in items:
        cents += round(unit_price * 100) * qty
    return cents
