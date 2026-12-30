"""Pricing: line totals and order totals, exact decimal, ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off when filled >= 10
BULK_THRESHOLD = 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _q(amount):
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Any GIFT- sku is free, whatever the catalog says.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(sku, filled, catalog):
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_THRESHOLD:
        total = total * BULK_MULTIPLIER
    return _q(total)


def line_totals(lines, catalog):
    """Return the 2dp total string for each line, parallel to `lines`."""
    return [f"{_line_total(l['sku'], l['filled'], catalog):.2f}" for l in lines]


def price_order(lines, catalog):
    """Price one order from its FILLED quantities.

    Returns dict with line_totals (list of 2dp strings), subtotal, tax,
    shipping and total (all 2dp strings).
    """
    totals = [_line_total(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _q(sum(totals, Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = subtotal + tax + shipping
    return {
        "line_totals": [f"{t:.2f}" for t in totals],
        "subtotal": f"{subtotal:.2f}",
        "tax": f"{tax:.2f}",
        "shipping": f"{_q(shipping):.2f}",
        "total": f"{_q(total):.2f}",
    }
