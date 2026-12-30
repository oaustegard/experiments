"""Pricing for order lines and orders. All money is exact Decimal, rounded to cents (ROUND_HALF_UP)."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines: list, catalog: dict) -> dict:
    """Price filled quantities of allocated lines.

    lines: list of dict with sku:str, filled:int (filled quantity, not ordered).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with lines (list of dict sku, filled, unit, line_total) and
    subtotal, tax, shipping, total as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _cents(unit),
            "line_total": total,
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": [
            {
                "sku": p["sku"],
                "filled": p["filled"],
                "unit": f'{p["unit"]:.2f}',
                "line_total": f'{p["line_total"]:.2f}',
            }
            for p in priced
        ],
        "subtotal": f"{subtotal:.2f}",
        "tax": f"{tax:.2f}",
        "shipping": f"{shipping:.2f}",
        "total": f"{total:.2f}",
    }
