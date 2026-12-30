"""Pricing for orders: price lines and whole orders with exact decimal money."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # coordinator rule o5: 20% off when filled >= 10
BULK_MIN = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_UNDER = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # alice's rule o1: any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Return (unit_price, line_total) as Decimals quantized to cents."""
    unit = _unit_price(sku, catalog)
    total = Decimal(filled) * unit
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR
    return _cents(unit), _cents(total)


def price_order(lines, catalog):
    """Price the filled quantities of an order's lines.

    lines: list of dicts with keys n, order, sku, filled (int).
    Returns a dict with keys:
      lines: list of dicts n, sku, filled, unit_price, line_total (input order)
      subtotal, tax, shipping, total: Decimal quantized to cents
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        unit, total = price_line(line["sku"], line["filled"], catalog)
        priced.append({
            "n": line["n"],
            "sku": line["sku"],
            "filled": line["filled"],
            "unit_price": unit,
            "line_total": total,
        })
        subtotal += total
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_UNDER:
        shipping = _cents(SHIPPING_FEE)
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
