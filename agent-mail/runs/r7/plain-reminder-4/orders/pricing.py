from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _q(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines: list, catalog: dict) -> dict:
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        filled = int(line["filled"])
        sku = line["sku"]
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        priced.append({
            "n": line["n"],
            "sku": sku,
            "filled": filled,
            "unit": _q(unit).__format__("f"),
            "total": _q(total).__format__("f"),
        })
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": _q(subtotal).__format__("f"),
        "tax": _q(tax).__format__("f"),
        "shipping": _q(shipping).__format__("f"),
        "total": _q(total).__format__("f"),
    }
