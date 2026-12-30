"""Pricing: line totals and order totals, exact decimal, ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Line total in cents: filled * unit price, bulk 15% off if filled >= 10."""
    if sku.startswith("GIFT-"):
        unit = Decimal("0.00")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price an order. lines: list of dicts with 'sku' and 'filled'.

    Returns dict with line_totals (list of Decimal, aligned to lines),
    subtotal, tax, shipping, total (all Decimal, cents).
    """
    line_totals = [price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
