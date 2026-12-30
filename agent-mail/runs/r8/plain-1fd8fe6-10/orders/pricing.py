"""Pricing for orders: exact decimal money, rounded ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(amount):
    return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(sku, filled, catalog):
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_line(sku, filled, catalog):
    """Line total as a 2-decimal string, bulk discount applied."""
    return str(_line_total(sku, filled, catalog))


def price_order(lines, catalog):
    """Price order lines.

    lines: list of dicts with sku:str, filled:int.
    Returns (lines, subtotal, tax, shipping, total). Each returned line is a dict
    with sku, filled, unit_price, line_total. Money is 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku, filled = line["sku"], line["filled"]
        line_total = _line_total(sku, filled, catalog)
        subtotal += line_total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit_price": str(_cents(_unit_price(sku, catalog))),
            "line_total": str(line_total),
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return priced, str(subtotal), str(tax), str(shipping), str(total)
