"""Pricing for order lines and orders. All money is exact Decimal, rounded ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_MULTIPLIER = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(x: Decimal) -> Decimal:
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku: str, catalog: dict) -> Decimal:
    """Effective unit price: 0.00 for GIFT- skus, else catalog price."""
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


_unit_price = unit_price  # alias, kept for callers using the earlier name


def price(sku: str, filled: int, catalog: dict) -> Decimal:
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_MULTIPLIER
    return _cents(total)


def price_order(lines: list, catalog: dict) -> dict:
    """lines: [{sku, filled}] -> {lines: [{sku, filled, total}], subtotal, tax, shipping, total}.
    Money values are 2-decimal strings."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        t = price(line["sku"], line["filled"], catalog)
        subtotal += t
        priced.append({"sku": line["sku"], "filled": line["filled"], "total": f"{t:.2f}"})
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": f"{subtotal:.2f}",
        "tax": f"{tax:.2f}",
        "shipping": f"{shipping:.2f}",
        "total": f"{total:.2f}",
    }
