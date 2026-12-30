"""Pricing for orders: exact decimal money, rounded ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: bulk discount is 20%
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    # rule o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    """Line total for `filled` units of `sku`, rounded to cents."""
    if filled <= 0:
        return Decimal("0.00")
    unit = _unit_price(sku, catalog)
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(order: str, lines: list, catalog: dict) -> dict:
    """Price one order. `lines` items: dict(sku:str, filled:int)."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = price_line(sku, filled, catalog)
        subtotal += total
        priced.append({
            "sku": sku,
            "name": catalog[sku]["name"],
            "filled": filled,
            "unit": unit,
            "total": total,
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    grand_total = _cents(subtotal + tax + shipping)
    return {
        "order": order,
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "grand_total": grand_total,
    }
