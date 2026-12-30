"""Pricing for order lines and orders. All money is exact Decimal, ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _q(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _s(amount: Decimal) -> str:
    return str(_q(amount))


def price(lines: list, catalog: dict) -> dict:
    """Price filled quantities.

    lines: list of dicts with at least sku:str and filled:int (other keys are kept).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns {"lines": [...input keys + unit:str, total:str], "subtotal", "tax", "shipping", "total"}
    with money fields as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        if line["sku"].startswith("GIFT-"):
            unit = Decimal("0")
        else:
            unit = Decimal(catalog[line["sku"]]["price"])
        filled = int(line["filled"])
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        out = dict(line)
        out["unit"] = _s(unit)
        out["total"] = _s(total)
        priced.append(out)

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": _s(subtotal),
        "tax": _s(tax),
        "shipping": _s(shipping),
        "total": _s(total),
    }
