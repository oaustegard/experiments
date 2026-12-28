"""Pricing helpers."""


def total(items):
    """Return the order total as an int number of cents.

    items: list of (sku, unit_price_dollars, qty) tuples.
    """
    cents = 0
    for _sku, price, qty in items:
        cents += round(price * 100) * qty
    return int(cents)
