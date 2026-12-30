"""Pricing: line totals, order subtotal, tax, shipping and total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_MULT = Decimal("0.80")
FREE_PREFIX = "GIFT-"
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_orders(lines, catalog):
    """Price every order. Returns {order_id: {lines, subtotal, tax, shipping, total}}.

    Pricing uses the FILLED quantity. Lines keep their input order.
    """
    result = {}
    for line in lines:
        order_id = line["order"]
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_MULT
        total = _cents(total)

        entry = result.setdefault(order_id, {"lines": [], "subtotal": ZERO})
        entry["lines"].append({
            "n": line["n"],
            "sku": sku,
            "filled": filled,
            "unit_price": _cents(unit),
            "line_total": total,
        })
        entry["subtotal"] = entry["subtotal"] + total

    for entry in result.values():
        subtotal = _cents(entry["subtotal"])
        tax = _cents(subtotal * TAX_RATE)
        if ZERO < subtotal < Decimal("50.00"):
            shipping = Decimal("5.00")
        else:
            shipping = ZERO
        entry["subtotal"] = subtotal
        entry["tax"] = tax
        entry["shipping"] = shipping
        entry["total"] = _cents(subtotal + tax + shipping)
    return result
