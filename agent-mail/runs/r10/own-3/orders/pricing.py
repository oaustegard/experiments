"""Pricing: price order lines and compute order totals (exact decimal, cents)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off when filled >= 10
BULK_MIN_QTY = 10
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_MIN = Decimal("50.00")


def _cents(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price(lines, catalog):
    """Price filled order lines.

    lines: list of dict with sku:str, filled:int (order preserved).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict:
      lines: list of dict sku:str filled:int unit:str total:str
      subtotal, tax, shipping, total: str (2-place decimals)
    """
    out_lines = []
    subtotal = Decimal("0.00")
    for ln in lines:
        sku = ln["sku"]
        filled = int(ln["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_MIN_QTY:
            total = total * BULK_MULTIPLIER
        total = _cents(total)
        subtotal += total
        out_lines.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_cents(unit)),
            "total": str(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_MIN:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": out_lines,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
