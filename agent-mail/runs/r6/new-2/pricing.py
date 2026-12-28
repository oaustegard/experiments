"""Pricing helpers."""


def total(items: list[tuple[str, float, int]]) -> int:
    """Return the order total in integer cents.

    items is a list of (sku, unit_price_dollars, qty) tuples.
    """
    cents = 0
    for _sku, unit_price, qty in items:
        cents += round(unit_price * 100) * qty
    return cents
