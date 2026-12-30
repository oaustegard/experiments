"""Pricing for order lines and orders. All money is exact Decimal, rounded
ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value):
    return str(_cents(value))


def price_lines(allocated, catalog):
    """allocated: list of dicts with n, order, sku, filled (and other keys).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns list of dicts: n, order, sku, filled, unit_price, line_total (strings for money).
    Pricing uses FILLED quantity."""
    priced = []
    for line in allocated:
        filled = int(line["filled"])
        if line["sku"].startswith("GIFT-"):
            unit = Decimal("0")
        else:
            unit = Decimal(catalog[line["sku"]]["price"])
        total = unit * filled
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        priced.append({
            "n": line["n"],
            "order": line["order"],
            "sku": line["sku"],
            "filled": filled,
            "unit_price": _fmt(unit),
            "line_total": _fmt(total),
        })
    return priced


def order_totals(priced):
    """priced: list of dicts with order and line_total (str).
    Returns {order_id: {"subtotal": str, "tax": str, "shipping": str, "total": str}}."""
    subtotals = {}
    for line in priced:
        order = line["order"]
        subtotals[order] = subtotals.get(order, Decimal("0")) + Decimal(line["line_total"])

    result = {}
    for order, raw_sub in subtotals.items():
        subtotal = _cents(raw_sub)
        tax = _cents(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < FREE_SHIPPING_AT:
            shipping = SHIPPING_FEE
        else:
            shipping = Decimal("0.00")
        total = subtotal + tax + shipping
        result[order] = {
            "subtotal": _fmt(subtotal),
            "tax": _fmt(tax),
            "shipping": _fmt(shipping),
            "total": _fmt(total),
        }
    return result
