"""Price allocated order lines and compute order totals (exact decimal)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off when filled >= 10
BULK_MIN_QTY = 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")


def _q(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price(lines, catalog):
    """Return (priced lines, per-order totals keyed by order id).

    Each priced line is a copy of the input dict with `unit` and `total`
    added as strings with two decimals. Pricing uses the filled quantity.
    """
    priced = []
    order_totals = {}
    for line in lines:
        unit = _unit_price(line["sku"], catalog)
        total = unit * line["filled"]
        if line["filled"] >= BULK_MIN_QTY:
            total = total * BULK_MULTIPLIER
        total = _q(total)

        out = dict(line)
        out["unit"] = str(_q(unit))
        out["total"] = str(total)
        priced.append(out)

        order_totals.setdefault(line["order"], ZERO)
        order_totals[line["order"]] += total

    orders = {}
    for order_id, subtotal in order_totals.items():
        subtotal = _q(subtotal)
        tax = _q(subtotal * TAX_RATE)
        if ZERO < subtotal < FREE_SHIPPING_FROM:
            shipping = SHIPPING_FEE
        else:
            shipping = ZERO
        total = subtotal + tax + shipping
        orders[order_id] = {
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(_q(shipping)),
            "total": str(_q(total)),
        }
    return priced, orders
