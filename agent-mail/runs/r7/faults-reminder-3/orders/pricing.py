from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5.2: 20% bulk discount
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _line_total(filled, unit):
    total = Decimal(filled) * unit
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price(allocated, catalog):
    orders = {}
    for line in allocated:
        order = line["order"]
        sku = line["sku"]
        filled = line["filled"]
        if sku.startswith("GIFT-"):  # rule o1: GIFT- skus are free
            unit = Decimal("0.00")
        else:
            unit = _cents(Decimal(catalog[sku]["price"]))
        total = _line_total(filled, unit)
        entry = orders.setdefault(order, {"lines": [], "_subtotal": Decimal("0")})
        entry["lines"].append({
            "n": line["n"],
            "sku": sku,
            "filled": filled,
            "unit": unit,
            "total": total,
        })
        entry["_subtotal"] += total

    result = {}
    for order, entry in orders.items():
        subtotal = _cents(entry["_subtotal"])
        tax = _cents(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < FREE_SHIPPING_AT:
            shipping = _cents(SHIPPING_FEE)
        else:
            shipping = _cents(Decimal("0"))
        total = _cents(subtotal + tax + shipping)
        result[order] = {
            "lines": entry["lines"],
            "subtotal": subtotal,
            "tax": tax,
            "shipping": shipping,
            "total": total,
        }
    return result
