"""Pricing: price order lines and whole orders with exact decimal money."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def line_total(sku, filled, catalog):
    """Rounded total for `filled` units of `sku`."""
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_orders(lines, catalog):
    """Price lines grouped by order. Returns a dict keyed by order (first-appearance order)."""
    orders = {}
    for line in lines:
        order = orders.setdefault(line["order"], {"lines": []})
        filled = line["filled"]
        priced = {
            "n": line["n"],
            "order": line["order"],
            "sku": line["sku"],
            "filled": filled,
            "unit": _cents(_unit_price(line["sku"], catalog)),
            "total": line_total(line["sku"], filled, catalog),
        }
        order["lines"].append(priced)

    for order in orders.values():
        subtotal = _cents(sum((l["total"] for l in order["lines"]), ZERO))
        tax = _cents(subtotal * TAX_RATE)
        if ZERO < subtotal < SHIPPING_THRESHOLD:
            shipping = SHIPPING_FEE
        else:
            shipping = ZERO
        order["subtotal"] = subtotal
        order["tax"] = tax
        order["shipping"] = shipping
        order["total"] = _cents(subtotal + tax + shipping)
    return orders
