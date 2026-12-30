"""Pricing: price lines and orders with exact decimal money."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"  # rule o1: these skus are free


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price filled quantities.

    lines: list of dicts with sku:str, filled:int (extra keys ignored).
    Returns (line_totals, totals) where line_totals[i] belongs to lines[i]
    and totals has subtotal, tax, shipping, total (all Decimal, cents).
    """
    line_totals = []
    for line in lines:
        filled = int(line["filled"])
        if filled <= 0:
            line_totals.append(ZERO)
            continue
        total = filled * _unit_price(line["sku"], catalog)
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        line_totals.append(_cents(total))

    subtotal = _cents(sum(line_totals, ZERO))
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = ZERO
    total = _cents(subtotal + tax + shipping)
    return line_totals, {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
