from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # 20% off for filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _q(x):
    return Decimal(x).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    if str(sku).startswith("GIFT-"):
        return _q(Decimal("0"))
    unit = Decimal(str(catalog[sku]["price"]))
    total = unit * int(filled)
    if int(filled) >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _q(total)


def price_order(lines, catalog):
    """lines: list of dicts with sku and filled. Returns cents-quantized totals."""
    subtotal = _q(sum((price_line(l["sku"], l["filled"], catalog) for l in lines), Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else _q(Decimal("0"))
    total = _q(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
