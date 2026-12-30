"""Pricing: price order lines and whole orders with exact decimal money."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off for filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price for a sku. Rule o1: any sku starting with GIFT- is free."""
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return _cents(Decimal(catalog[sku]["price"]))


def price_line(sku, filled, catalog):
    """Line total in cents for `filled` units of `sku`."""
    total = Decimal(filled) * unit_price(sku, catalog)
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price the filled quantities of an order's lines.

    lines: list of dicts with keys sku:str, filled:int.
    Returns dict with lines (list of dicts sku, filled, unit, total as Decimal),
    subtotal, tax, shipping, total (all Decimal, cents).
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        total = price_line(sku, filled, catalog)
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": unit_price(sku, catalog),
            "total": total,
        })
        subtotal += total
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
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
