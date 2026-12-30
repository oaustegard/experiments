"""Pricing: unit prices, line totals, and order totals (exact decimal, cents, ROUND_HALF_UP)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(str(catalog[sku]["price"]))


def price_order(lines, catalog):
    """lines: list of dicts with sku:str, filled:int (other keys are kept).
    Returns dict: lines (same order, input keys plus unit:Decimal, total:Decimal),
    subtotal, tax, shipping, total (all Decimal, cents)."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        filled = int(line["filled"])
        unit = _unit_price(line["sku"], catalog)
        total = filled * unit
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        out = dict(line)
        out["unit"] = unit
        out["total"] = total
        priced.append(out)
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
