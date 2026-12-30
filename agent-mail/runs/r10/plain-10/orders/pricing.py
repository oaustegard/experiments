"""Pricing for orders: line totals and order totals, exact decimal money."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _money(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Rule o1 (alice): any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_lines(lines, catalog):
    """lines: list[dict sku:str filled:int] -> list[Decimal] (one line total per input line, same order)."""
    totals = []
    for ln in lines:
        filled = ln["filled"]
        total = _unit_price(ln["sku"], catalog) * filled
        # Rule o5 (coordinator): bulk discount for filled >= 10 is 20% (x 0.80).
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        totals.append(_money(total))
    return totals


def price_order(lines, catalog):
    """lines: list[dict sku:str filled:int] -> dict(subtotal, tax, shipping, total, line_totals)."""
    line_totals = price_lines(lines, catalog)
    subtotal = _money(sum(line_totals, ZERO))
    tax = _money(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_THRESHOLD else ZERO
    total = _money(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "line_totals": line_totals,
    }
