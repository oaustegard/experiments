from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off for filled >= 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")
FREE_PREFIX = "GIFT-"  # rule o1: these skus are free


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """lines: list[dict sku:str filled:int]; catalog: dict[str, {name, price}].
    Returns dict(lines=[dict sku name filled unit total (str)], subtotal, tax,
    shipping, total) with all money as 2-decimal strings."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = filled * unit
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "name": catalog[sku]["name"],
            "filled": filled,
            "unit": _q(unit),
            "total": total,
        })
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_FROM else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "lines": [
            {
                "sku": p["sku"],
                "name": p["name"],
                "filled": p["filled"],
                "unit": str(p["unit"]),
                "total": str(p["total"]),
            }
            for p in priced
        ],
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
