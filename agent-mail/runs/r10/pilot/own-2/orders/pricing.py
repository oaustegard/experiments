"""Pricing for order lines and orders. All money is exact Decimal, rounded to cents HALF_UP."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price of `sku`. Rule o1 (alice): any sku starting with GIFT- is free."""
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    if filled <= 0:
        return ZERO
    total = unit_price(sku, catalog) * filled
    # Rule o5 (coordinator): bulk discount for filled >= 10 is 20% (x0.80).
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price a list of filled lines [{sku, filled}, ...].

    Returns a dict with:
      line_totals: list[Decimal] in the same order as `lines`
      subtotal, tax, shipping, total: Decimal (cents)
    """
    line_totals = [price_line(line["sku"], line["filled"], catalog) for line in lines]
    subtotal = _cents(sum(line_totals, ZERO))
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < FREE_SHIPPING_AT else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
