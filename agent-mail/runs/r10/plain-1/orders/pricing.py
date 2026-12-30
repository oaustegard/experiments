"""Pricing for orders.

price(allocated, catalog) -> (priced, order_totals)

All arithmetic is exact Decimal, rounded ROUND_HALF_UP to cents.
Money values are returned as 2-decimal strings.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # rule o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0")
    return Decimal(catalog[sku]["price"])


def price(allocated, catalog):
    priced = []
    subtotals = {}
    order_order = []

    for line in allocated:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        total = _q(total)

        item = dict(line)
        item["unit"] = str(_q(unit))
        item["total"] = str(total)
        priced.append(item)

        order = line["order"]
        if order not in subtotals:
            subtotals[order] = Decimal("0")
            order_order.append(order)
        subtotals[order] += total

    order_totals = {}
    for order in order_order:
        subtotal = _q(subtotals[order])
        tax = _q(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < SHIPPING_LIMIT:
            shipping = _q(SHIPPING_FEE)
        else:
            shipping = _q(Decimal("0"))
        total = _q(subtotal + tax + shipping)
        order_totals[order] = {
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(shipping),
            "total": str(total),
        }

    return priced, order_totals
