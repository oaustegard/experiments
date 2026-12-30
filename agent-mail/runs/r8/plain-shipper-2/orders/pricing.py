from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _q(amount):
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def line_total(sku, filled, catalog):
    """Total for one line, based on FILLED quantity, rounded to cents."""
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_QTY:
        total *= BULK_FACTOR
    return _q(total)


def order_totals(lines, catalog):
    """lines: list of dicts with sku:str, filled:int.
    Returns dict(subtotal, tax, shipping, total), all Decimal rounded to cents."""
    subtotal = _q(sum((line_total(l["sku"], l["filled"], catalog) for l in lines), Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _q(SHIPPING_FEE)
    else:
        shipping = Decimal("0.00")
    total = _q(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
