"""Pricing for orders: exact decimal arithmetic, ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_FACTOR = Decimal("0.80")   # 20% off when filled >= 10
TAX_RATE = Decimal("0.0825")
SHIPPING = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(sku, price, filled):
    """sku:str price:str(decimal) filled:int -> str (cents, e.g. '25.00').
    SKUs starting with 'GIFT-' are free. Bulk discount when filled >= 10."""
    unit = Decimal("0.00") if sku.startswith("GIFT-") else Decimal(price)
    total = unit * filled
    if filled >= 10:
        total = total * BULK_FACTOR
    return str(_cents(total))


def order_totals(line_totals):
    """line_totals:list[str] (decimal strings) -> dict{subtotal,tax,shipping,total} as 2-place strings."""
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(_cents(shipping)),
        "total": str(total),
    }


def unit_price(sku, price):
    """sku:str price:str(decimal) -> str (2-place); GIFT- skus are 0.00; no discount."""
    unit = Decimal("0.00") if sku.startswith("GIFT-") else Decimal(price)
    return str(_cents(unit))
