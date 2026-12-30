from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")
BULK_MIN_QTY = 10
SHIP_FEE = Decimal("5.00")
SHIP_BELOW = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_orders(lines, catalog):
    orders = {}
    for line in lines:
        order = line["order"]
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_MIN_QTY:
            total = total * BULK_MULT
        total = _q(total)
        entry = orders.setdefault(order, {"lines": [], "subtotal": Decimal("0.00")})
        entry["lines"].append({"sku": sku, "filled": filled, "unit": unit, "total": total})
        entry["subtotal"] += total

    for entry in orders.values():
        subtotal = _q(entry["subtotal"])
        tax = _q(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < SHIP_BELOW:
            shipping = SHIP_FEE
        else:
            shipping = Decimal("0.00")
        entry["subtotal"] = subtotal
        entry["tax"] = tax
        entry["shipping"] = _q(shipping)
        entry["total"] = _q(subtotal + tax + shipping)
    return orders
