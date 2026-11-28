_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _leap(y):
    return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)


def weekday(year, month, day):
    for v in (year, month, day):
        if isinstance(v, bool) or not isinstance(v, int):
            raise ValueError("ints required")
    if year < 1 or not 1 <= month <= 12:
        raise ValueError("out of range")
    mdays = [31, 29 if _leap(year) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
    if not 1 <= day <= mdays:
        raise ValueError("bad day")
    y = year - 1
    days = y * 365 + y // 4 - y // 100 + y // 400
    cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    days += cum[month - 1] + (1 if month > 2 and _leap(year) else 0) + (day - 1)
    return _NAMES[days % 7]   # 0001-01-01 is a Monday
