def split_amount(total: int, parts: int):
    q, r = divmod(total, parts)
    return [q + 1 if i >= parts - r else q for i in range(parts)]
