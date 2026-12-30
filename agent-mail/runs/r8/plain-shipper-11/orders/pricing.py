from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    if sku.upper().startswith("GIFT-"):
        return Decimal("0.00")
    return _cents(catalog[sku]["price"])


def line_total(filled, price):
    total = Decimal(filled) * price
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        price = unit_price(line["sku"], catalog)
        total = line_total(line["filled"], price)
        subtotal += total
        priced.append({
            "sku": line["sku"],
            "filled": line["filled"],
            "unit_price": price,
            "line_total": total,
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
