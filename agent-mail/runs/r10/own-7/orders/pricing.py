"""Price order lines and orders. All money is exact Decimal, rounded HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _q(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines:   list of dicts with keys sku (str) and filled (int).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns a dict:
      lines:    list of {sku, filled, unit, total} (unit/total as 2-decimal strings)
      subtotal, tax, shipping, total: 2-decimal strings.
    """
    priced_lines = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        if sku.startswith("GIFT-"):  # rule o1: GIFT- skus are free
            unit = Decimal("0")
        else:
            unit = Decimal(catalog[sku]["price"])
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        priced_lines.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_q(unit)),
            "total": str(total),
        })

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)

    return {
        "lines": priced_lines,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
