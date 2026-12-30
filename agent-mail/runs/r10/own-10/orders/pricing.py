from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_MULTIPLIER = Decimal("0.80")  # rule o5: bulk discount is 20%
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(amount):
    return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP)


def _line_total(unit_price, filled):
    total = Decimal(unit_price) * filled
    if filled >= 10:
        total = total * BULK_MULTIPLIER
    return _cents(total)


def price(lines):
    """lines: list of dict sku, filled, unit_price (catalog price string), in order.
    Returns dict: line_totals (list of Decimal, input order), subtotal, tax, shipping, total."""
    line_totals = []
    unit_prices = []
    for line in lines:
        unit_price = line["unit_price"]
        if line["sku"].startswith("GIFT-"):  # rule o1: GIFT-* skus are free
            unit_price = "0.00"
        unit_prices.append(_cents(unit_price))
        line_totals.append(_line_total(unit_price, line["filled"]))

    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "unit_prices": unit_prices,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
