"""Pricing: price lines and orders using exact decimal arithmetic."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return _cents(0)
    return _cents(catalog[sku]["price"])


def _line_total(sku, filled, catalog):
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price one order's lines (priced on FILLED qty).

    Returns dict(lines=[{...input line keys, unit:Decimal, total:Decimal}],
                 subtotal, tax, shipping, total: Decimal quantized to 0.01).
    Input line dicts are not mutated. Unknown skus (not GIFT-) raise KeyError.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        out = dict(line)
        out["unit"] = _unit_price(line["sku"], catalog)
        out["total"] = _line_total(line["sku"], line["filled"], catalog)
        subtotal += out["total"]
        priced.append(out)

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(0)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
