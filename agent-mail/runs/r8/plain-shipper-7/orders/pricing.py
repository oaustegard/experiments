from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(sku, price, filled):
    """Return the cents-rounded total for one line as a 2-dp string."""
    unit = Decimal("0.00") if str(sku).startswith("GIFT-") else Decimal(str(price))
    total = unit * int(filled)
    if int(filled) >= BULK_QTY:
        total = total * BULK_FACTOR
    return str(_cents(total))


def price_order(line_totals):
    """Return subtotal, tax, shipping and total as 2-dp strings."""
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }


def unit_price(sku, price):
    """Return the effective unit price as a 2-dp string (0.00 for GIFT- skus)."""
    if str(sku).startswith("GIFT-"):
        return "0.00"
    return str(_cents(Decimal(str(price))))
