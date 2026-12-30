"""Pricing for the orders package.

Contract: price_order(lines, catalog) -> dict
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")


def _round(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value):
    return f"{_round(value):.2f}"


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price filled quantities.

    lines: list of dicts with 'sku' (str) and 'filled' (int).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns {"lines": [{"sku", "filled", "unit", "total"}], "subtotal", "tax", "shipping", "total"}
    with all money as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _round(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _fmt(unit),
            "total": _fmt(total),
        })

    subtotal = _round(subtotal)
    tax = _round(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_FROM:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = subtotal + tax + shipping

    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
