from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    # rule o1: any GIFT- sku is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_lines(lines: list, catalog: dict) -> list:
    """Price each line by its FILLED quantity.

    lines: list of dict with order, sku, filled (int).
    Returns list of dict: order, sku, filled (int), unit (str 2dp), total (str 2dp).
    """
    priced = []
    for line in lines:
        filled = int(line["filled"])
        unit = _cents(_unit_price(line["sku"], catalog))
        total = unit * filled
        if filled >= 10:
            total = total * BULK_FACTOR
        total = _cents(total)
        priced.append({
            "order": line["order"],
            "sku": line["sku"],
            "filled": filled,
            "unit": str(unit),
            "total": str(total),
        })
    return priced


def summarize(line_totals: list) -> dict:
    """Subtotal, tax, shipping and total for one order, all as 2dp strings."""
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
