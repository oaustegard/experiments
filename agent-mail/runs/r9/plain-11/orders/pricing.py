"""Pricing for orders: line totals, subtotal, tax, shipping and grand total."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_order(lines, catalog):
    """Price filled quantities.

    lines: list of dict with sku:str and filled:int (in input order).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with lines (list of dict sku, filled, unit, line_total),
    subtotal, tax, shipping, total; money values are 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        if sku.startswith("GIFT-"):
            unit = _cents(Decimal("0"))
        else:
            unit = _cents(Decimal(catalog[sku]["price"]))
        total = Decimal(filled) * unit
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": str(unit),
            "line_total": str(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
