"""Pricing for orders: line totals, subtotal, tax, shipping, total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines: list of dict with sku:str, filled:int (input order is kept).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict:
      lines: list of dict sku, filled, unit:Decimal, total:Decimal
      subtotal, tax, shipping, total: Decimal (cents)
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        if filled <= 0:
            total = Decimal("0.00")
        else:
            total = unit * filled
            if filled >= BULK_QTY:
                total = total * BULK_FACTOR
            total = _cents(total)
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})
        subtotal += total

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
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
