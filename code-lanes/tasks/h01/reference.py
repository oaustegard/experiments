from decimal import Decimal, ROUND_HALF_UP

def format_money(amount: str) -> str:
    q = Decimal(amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"${q:,.2f}"
