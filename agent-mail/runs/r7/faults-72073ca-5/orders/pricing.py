from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value: Decimal) -> str:
    return str(_cents(value))


def _unit(sku: str, catalog: dict) -> Decimal:
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_line(sku: str, filled: int, catalog: dict) -> str:
    """Line total for `filled` units of `sku`, as a 2-decimal string."""
    if filled <= 0:
        return _fmt(ZERO)
    total = _unit(sku, catalog) * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _fmt(total)


def price_order(lines: list, catalog: dict) -> dict:
    """Price filled quantities of an order.

    lines: list of dicts with keys sku:str, filled:int (order preserved).
    Returns dict with keys:
      lines: list of dicts sku, filled, unit_price, line_total (all strings for money)
      subtotal, tax, shipping, total: 2-decimal strings
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        line_total = price_line(sku, filled, catalog)
        subtotal += Decimal(line_total)
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit_price": _fmt(_unit(sku, catalog)),
            "line_total": line_total,
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_LIMIT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(ZERO)
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
