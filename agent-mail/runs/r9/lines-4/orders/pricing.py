"""Pricing: price allocated order lines and compute order totals.

All money is exact Decimal, rounded ROUND_HALF_UP to cents. Money is
returned as 2-decimal strings.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")


def _cents(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _text(value):
    return format(_cents(value), "f")


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_orders(allocated, catalog):
    """Price allocated lines, grouped by order (first-appearance order).

    allocated: list of dicts with order, sku, filled (other keys ignored).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns one dict per order:
      {order, lines: [{sku, filled, unit, total}], subtotal, tax, shipping, total}
    """
    groups = {}
    for line in allocated:
        groups.setdefault(line["order"], []).append(line)

    result = []
    for order, lines in groups.items():
        priced = []
        subtotal = Decimal("0")
        for line in lines:
            filled = line["filled"]
            unit = _unit_price(line["sku"], catalog)
            total = unit * filled
            if filled >= BULK_THRESHOLD:
                total = total * BULK_FACTOR
            total = _cents(total)
            subtotal += total
            priced.append({
                "sku": line["sku"],
                "filled": filled,
                "unit": _text(unit),
                "total": _text(total),
            })

        subtotal = _cents(subtotal)
        tax = _cents(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < FREE_SHIPPING_FROM:
            shipping = SHIPPING_FEE
        else:
            shipping = Decimal("0.00")
        total = subtotal + tax + shipping

        result.append({
            "order": order,
            "lines": priced,
            "subtotal": _text(subtotal),
            "tax": _text(tax),
            "shipping": _text(shipping),
            "total": _text(total),
        })
    return result
