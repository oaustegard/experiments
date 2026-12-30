"""Pricing: exact decimal line totals, order subtotal, tax, shipping and total."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_SHIPPING_AT = Decimal("50.00")
SHIPPING_FEE = Decimal("5.00")


def _money(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price as Decimal; SKUs starting with GIFT- are free."""
    if sku.startswith("GIFT-"):
        return Decimal("0")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Total for `filled` units of `sku`, as a 2-decimal string."""
    unit = unit_price(sku, catalog)
    total = unit * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return str(_money(total))


def price_order(lines, catalog):
    """lines: list of dicts with sku and filled (filled units, not ordered).

    Returns {lines: [{sku, filled, unit, total}], subtotal, tax, shipping, total}
    with every money value as a 2-decimal string.
    """
    out_lines = []
    subtotal = Decimal("0")
    for ln in lines:
        sku, filled = ln["sku"], ln["filled"]
        total = price_line(sku, filled, catalog)
        subtotal += Decimal(total)
        out_lines.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_money(unit_price(sku, catalog))),
            "total": total,
        })
    subtotal = _money(subtotal)
    tax = _money(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0")
    shipping = _money(shipping)
    total = _money(subtotal + tax + shipping)
    return {
        "lines": out_lines,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
