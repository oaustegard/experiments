from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # RULE o5.2: 20% bulk discount
SHIP_FEE = Decimal("5.00")
SHIP_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # RULE o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_orders(lines, catalog):
    orders = {}
    for line in lines:
        order = line["order"]
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        entry = orders.setdefault(order, {"lines": [], "_subtotal": Decimal("0")})
        entry["lines"].append({
            "n": line["n"],
            "sku": sku,
            "filled": filled,
            "unit": str(_cents(unit)),
            "total": str(total),
        })
        entry["_subtotal"] += total

    result = {}
    for order, entry in orders.items():
        subtotal = _cents(entry["_subtotal"])
        tax = _cents(subtotal * TAX_RATE)
        shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_THRESHOLD else Decimal("0.00")
        shipping = _cents(shipping)
        total = _cents(subtotal + tax + shipping)
        result[order] = {
            "lines": entry["lines"],
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(shipping),
            "total": str(total),
        }
    return result
