from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")
BULK_MIN = 10
FREE_SHIPPING_AT = Decimal("50.00")
SHIPPING = Decimal("5.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def line_total(sku, filled, catalog):
    """Total for one line using FILLED quantity; 20% off when filled >= 10."""
    total = unit_price(sku, catalog) * filled
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR  # 20% off (rule o5)
    return _cents(total)


def price_order(lines, catalog):
    """lines: list of dicts with 'sku' and 'filled' (input order preserved).

    Returns dict with unit_price, line_total (lists, input order), and
    subtotal, tax, shipping, total (Decimal, cents).
    """
    unit_prices = []
    line_totals = []
    for line in lines:
        unit_prices.append(unit_price(line["sku"], catalog))
        line_totals.append(line_total(line["sku"], line["filled"], catalog))

    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)

    return {
        "unit_price": unit_prices,
        "line_total": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
