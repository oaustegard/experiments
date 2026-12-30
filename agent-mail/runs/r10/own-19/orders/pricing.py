"""Pricing: price lines and orders with exact decimal money (ROUND_HALF_UP to cents)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(x):
    return Decimal(x).quantize(CENT, rounding=ROUND_HALF_UP)


def price_order(lines, catalog):
    """Price lines (filled quantities) and the whole order.

    lines: list of dict with sku:str, filled:int (in input order)
    catalog: {sku: {"name": str, "price": "12.50"}}
    returns dict(lines=[{sku, filled, unit, total}], subtotal, tax, shipping, total)
    with all money as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0")
    for ln in lines:
        sku = ln["sku"]
        filled = int(ln["filled"])
        if sku.startswith(FREE_PREFIX):  # rule o1: GIFT- skus are free
            unit = Decimal("0.00")
        else:
            unit = _cents(catalog[sku]["price"])
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": f"{unit:.2f}",
            "total": f"{total:.2f}",
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": f"{subtotal:.2f}",
        "tax": f"{tax:.2f}",
        "shipping": f"{shipping:.2f}",
        "total": f"{total:.2f}",
    }
