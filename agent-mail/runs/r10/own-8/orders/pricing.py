"""Pricing for orders. All money is exact Decimal, rounded ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_MULTIPLIER = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")


def _cents(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(amount: Decimal) -> str:
    return str(_cents(amount))


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines: list, catalog: dict) -> dict:
    """Price one order.

    lines: list of dict with sku:str and filled:int (FILLED quantity, not ordered).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with:
      lines: list of dict sku:str filled:int unit:str total:str (same order as input)
      subtotal, tax, shipping, total: str with 2 decimals, e.g. "27.49".
    A line with filled 0 is priced at total "0.00".
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_THRESHOLD:
            total = total * BULK_MULTIPLIER
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _fmt(unit),
            "total": _fmt(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_FROM else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
