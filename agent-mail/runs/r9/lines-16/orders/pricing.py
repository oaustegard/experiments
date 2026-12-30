"""Pricing for orders: exact decimal line totals, order subtotal, tax, shipping, total."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price for a sku. Any sku starting with GIFT- is free."""
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def line_total(sku, filled, catalog):
    """Filled quantity * unit price, 20% off at 10 or more units, rounded to cents."""
    total = unit_price(sku, catalog) * int(filled)
    if int(filled) >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price the filled quantities of an order's lines.

    lines: list of dicts with keys sku:str, filled:int (other keys are kept).
    Returns dict with subtotal, tax, shipping, total (all Decimal, cents) and
    lines: copies of the input dicts plus unit:Decimal and total:Decimal.
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        unit = unit_price(line["sku"], catalog)
        total = line_total(line["sku"], line["filled"], catalog)
        subtotal += total
        priced.append(dict(line, unit=_cents(unit), total=total))
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_LIMIT else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": _cents(shipping),
        "total": total,
        "lines": priced,
    }
