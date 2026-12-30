from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Rule o1: any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return ZERO
    return _cents(Decimal(catalog[sku]["price"]))


def price_line(sku, filled, catalog):
    unit = _unit_price(sku, catalog)
    total = unit * filled
    # Rule o5: bulk discount for filled >= 10 is 20% (multiply by 0.80).
    if filled >= 10:
        total = total * BULK_MULT
    return _cents(total)


def price_order(lines, catalog):
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        line_total = price_line(sku, filled, catalog)
        subtotal += line_total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit_price": unit,
            "line_total": line_total,
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if ZERO < subtotal < Decimal("50.00") else ZERO
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
