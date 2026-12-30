"""Pricing for orders. All money is exact Decimal, rounded ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
TAX_RATE = Decimal("0.0825")
SHIP_FEE = Decimal("5.00")
SHIP_LIMIT = Decimal("50.00")
GIFT_PREFIX = "GIFT-"  # rule o1: GIFT- skus are free


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(GIFT_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total (filled * unit price, bulk discount if filled >= 10) as a 2-decimal string."""
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return str(_q(total))


def price_order(lines, catalog):
    """lines: list of dicts with sku, filled. Returns dict with priced lines and order totals (strings)."""
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku, filled = line["sku"], line["filled"]
        line_total = Decimal(price_line(sku, filled, catalog))
        subtotal += line_total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_q(_unit_price(sku, catalog))),
            "line_total": str(line_total),
        })
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_LIMIT else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
