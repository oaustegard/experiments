"""Pricing for orders: line totals and order totals, exact decimal, ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off when filled >= 10 (rule o5)
BULK_MIN_QTY = 10
FREE_PREFIX = "GIFT-"  # skus starting with this are free (rule o1)
SHIP_FEE = Decimal("5.00")
FREE_SHIP_THRESHOLD = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(str(catalog[sku]["price"]))


def price_lines(lines: list, catalog: dict) -> list:
    """Price each line; returns new dicts in the same order.

    Each returned dict is the input dict plus unit:Decimal and total:Decimal.
    Pricing uses the filled quantity (lines[i]["filled"]).
    """
    priced = []
    for line in lines:
        filled = int(line["filled"])
        unit = _unit_price(line["sku"], catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_MIN_QTY:
            total = total * BULK_MULTIPLIER
        out = dict(line)
        out["unit"] = _cents(unit)
        out["total"] = _cents(total)
        priced.append(out)
    return priced


def price_order(priced: list) -> dict:
    """Totals for an order from its priced lines (each dict has total:Decimal).

    Returns dict(subtotal, tax, shipping, total), all Decimal quantized to cents.
    """
    subtotal = _cents(sum((Decimal(p["total"]) for p in priced), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIP_THRESHOLD:
        shipping = _cents(SHIP_FEE)
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
