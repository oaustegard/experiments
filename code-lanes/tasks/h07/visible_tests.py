def _check(total, parts):
    r = split_amount(total, parts)
    assert isinstance(r, list) and len(r) == parts
    assert sum(r) == total
    assert all(isinstance(x, int) and x >= 0 for x in r)
    assert max(r) - min(r) <= 1

def test_example_even():
    assert split_amount(12, 3) == [4, 4, 4]

def test_example_zero():
    assert split_amount(0, 2) == [0, 0]

def test_example_one_part():
    assert split_amount(5, 1) == [5]

def test_uneven_properties():
    _check(10, 3)

def test_more_parts_than_total():
    _check(2, 5)

def test_one_over():
    _check(7, 2)

def test_large_total():
    _check(1000001, 7)

def test_many_cases():
    for t in range(0, 40):
        for p in range(1, 12):
            _check(t, p)

def test_even_large():
    assert split_amount(100, 4) == [25, 25, 25, 25]
