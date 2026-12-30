"""Pricing: price lines and orders using exact decimal arithmetic."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _money(amount: Decimal) -> str:
    return f"{_cents(amount):.2f}"


def price_order(lines: list, catalog: dict) -> dict:
    """Price an order.

    lines:   list of dicts {sku:str, filled:int} (filled quantity only)
    catalog: {sku: {"name": str, "price": "12.50"}}

    Returns {lines: [{sku, filled, unit, total}], subtotal, tax, shipping, total}
    where every money value is a 2-decimal string.
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        if sku.startswith("GIFT-"):
            unit = Decimal("0.00")
        else:
            unit = _cents(Decimal(catalog[sku]["price"]))
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _money(unit),
            "total": _money(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": _money(subtotal),
        "tax": _money(tax),
        "shipping": _money(shipping),
        "total": _money(total),
    }
