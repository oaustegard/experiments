def parse_int_list(s: str):
    if not s.strip():
        return []
    return [int(x) for x in s.split(",")]
