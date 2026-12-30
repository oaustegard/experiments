from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Return the rounded line total for `filled` units of `sku`."""
    if sku.startswith("GIFT-"):
        unit = Decimal("0.00")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = Decimal(filled) * unit
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price a list of {sku, filled} dicts.

    Returns a dict with subtotal, tax, shipping, total (all Decimal, cents)
    and line_totals (list of Decimal, same order as `lines`).
    """
    line_totals = [price_line(line["sku"], line["filled"], catalog) for line in lines]
    subtotal = sum(line_totals, Decimal("0.00"))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = subtotal + tax + shipping
    return {
        "subtotal": _cents(subtotal),
        "tax": tax,
        "shipping": _cents(shipping),
        "total": _cents(total),
        "line_totals": line_totals,
    }
