from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Line total in cents for `filled` units of `sku`."""
    if str(sku).startswith("GIFT-"):
        unit = Decimal("0")
    else:
        unit = Decimal(str(catalog[sku]["price"]))
    total = unit * int(filled)
    if int(filled) >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price an order.

    lines: list of dicts with 'sku' and 'filled' (filled quantity, not ordered).
    Returns dict with line_totals (same order as lines), subtotal, tax,
    shipping and total, all Decimal rounded to cents.
    """
    line_totals = [price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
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
