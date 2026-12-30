from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price of sku as Decimal (0.00 for GIFT- skus)."""
    # Rule o1: any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = Decimal(filled) * unit_price(sku, catalog)
    if filled >= BULK_QTY:
        # Rule o5: bulk discount for filled >= 10 is 20%.
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price an order from its filled lines.

    lines: list of dicts with keys sku and filled (filled quantity, not ordered).
    Returns dict with subtotal, tax, shipping, total (Decimal, cents).
    """
    subtotal = ZERO
    for line in lines:
        subtotal += price_line(line["sku"], line["filled"], catalog)
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
