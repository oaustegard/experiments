from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _q(amount):
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _q(total)


def price_order(lines, catalog):
    line_totals = [price_line(line["sku"], line["filled"], catalog) for line in lines]
    subtotal = _q(sum(line_totals, ZERO))
    tax = _q(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    total = _q(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
