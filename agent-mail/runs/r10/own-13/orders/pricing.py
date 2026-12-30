"""Pricing: price allocated order lines and compute order totals.

Contract:
    price_order(lines:list[dict sku:str filled:int], catalog:dict) -> dict{
        lines:list[dict sku:str filled:int unit:str total:str],
        subtotal:str, tax:str, shipping:str, total:str }
All money is exact Decimal, rounded ROUND_HALF_UP to cents, returned as
2-decimal strings.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return _money(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Return (unit:str, total:str) for one line."""
    unit = _unit_price(sku, catalog)
    total = unit * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    total = _money(total)
    return f"{unit:.2f}", f"{total:.2f}"


def price_order(lines, catalog):
    out_lines = []
    subtotal = Decimal("0.00")
    for line in lines:
        unit, total = price_line(line["sku"], line["filled"], catalog)
        subtotal += Decimal(total)
        out_lines.append({
            "sku": line["sku"],
            "filled": line["filled"],
            "unit": unit,
            "total": total,
        })
    subtotal = _money(subtotal)
    tax = _money(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = _money(SHIPPING_FEE)
    else:
        shipping = _money(Decimal("0"))
    total = _money(subtotal + tax + shipping)
    return {
        "lines": out_lines,
        "subtotal": f"{subtotal:.2f}",
        "tax": f"{tax:.2f}",
        "shipping": f"{shipping:.2f}",
        "total": f"{total:.2f}",
    }
