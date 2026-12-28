"""Pricing helpers for order totals."""


def total(items):
    """Return the order total as an int number of cents.

    items: iterable of (sku, unit_price_dollars, qty) tuples.
    """
    cents = 0
    for _sku, unit_price, qty in items:
        cents += round(unit_price * 100) * qty
    return int(cents)
