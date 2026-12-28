"""Pricing helpers.

total(items) takes a list of (sku, unit_price_dollars, qty) tuples and
returns the order total as an int number of cents.
"""


def total(items):
    """Return the order total in integer cents.

    items: iterable of (sku, unit_price_dollars, qty) tuples.
    """
    cents = 0
    for _sku, unit_price, qty in items:
        cents += round(unit_price * 100) * qty
    return int(cents)
