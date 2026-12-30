"""Price order lines and orders. All money is exact Decimal, rounded HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    # Any sku starting with GIFT- is free, whatever the catalog says.
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_order(lines: list, catalog: dict) -> dict:
    """lines: list of dict n:int sku:str filled:int (filled quantity, not ordered).

    Returns dict with:
      lines: list of dict n, sku, name, filled, unit, line_total (Decimal)
      subtotal, tax, shipping, total (Decimal)
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        line_total = unit * filled
        if filled >= BULK_THRESHOLD:
            line_total = line_total * BULK_FACTOR
        line_total = _cents(line_total)
        subtotal += line_total
        name = catalog.get(sku, {}).get("name", sku)
        priced.append({
            "n": line["n"],
            "sku": sku,
            "name": name,
            "filled": filled,
            "unit": unit,
            "line_total": line_total,
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_LIMIT else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
