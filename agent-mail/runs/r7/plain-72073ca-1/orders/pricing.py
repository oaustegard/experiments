from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")  # rule o5: 20% bulk discount for filled >= 10
BULK_MIN = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"  # rule o1: GIFT-* skus are free


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """lines: list[dict sku:str filled:int]; catalog: dict sku -> {name, price}.
    Returns dict with priced lines and order totals, all Decimal at cents."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_MIN:
            total = total * BULK_MULT
        total = _q(total)
        priced.append({"sku": sku, "filled": filled, "unit": _q(unit), "total": total})
        subtotal += total
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _q(SHIPPING_FEE)
    else:
        shipping = _q(Decimal("0"))
    total = _q(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
