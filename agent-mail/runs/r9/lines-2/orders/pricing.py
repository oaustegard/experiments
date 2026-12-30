"""Pricing for orders: line totals, subtotal, tax, shipping, grand total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_SHIP_AT = Decimal("50.00")
SHIPPING = Decimal("5.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value):
    return str(_cents(value))


def price_line(sku, ordered, filled, catalog):
    """Price one line using the FILLED quantity.

    Returns dict(sku, qty, unit, total) where qty is the filled quantity and
    unit/total are 2-decimal strings.
    """
    if sku.startswith("GIFT-"):
        unit = Decimal("0")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = Decimal(filled) * unit
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return {
        "sku": sku,
        "qty": filled,
        "unit": _fmt(unit),
        "total": _fmt(total),
    }


def price_order(lines, catalog):
    """Price a whole order from its filled lines.

    lines: list of dict(sku, qty) where qty is the FILLED quantity.
    Returns dict(lines, subtotal, tax, shipping, total) with 2-decimal strings;
    lines is the list of priced line dicts from price_line.
    """
    priced = [price_line(l["sku"], l.get("ordered", l["qty"]), l["qty"], catalog)
              for l in lines]
    subtotal = sum((Decimal(p["total"]) for p in priced), Decimal("0"))
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING if Decimal("0") < subtotal < FREE_SHIP_AT else Decimal("0")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
