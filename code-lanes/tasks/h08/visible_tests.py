def test_example_exact():
    assert whole_quotients([10, 20, 35], 5) == [2, 4, 7]

def test_example_floor():
    assert whole_quotients([7, 8, 9], 2) == [3, 4, 4]

def test_example_empty():
    assert whole_quotients([], 3) == []

def test_result_is_int():
    r = whole_quotients([10, 7], 2)
    assert all(type(x) is int for x in r)

def test_divisor_one():
    assert whole_quotients([0, 5, 99], 1) == [0, 5, 99]

def test_huge_values_exact():
    v = 10**40 + 7
    assert whole_quotients([v], 10) == [10**39]

def test_order_kept():
    assert whole_quotients([9, 3, 6], 3) == [3, 1, 2]

def test_value_smaller_than_divisor():
    assert whole_quotients([3], 10) == [0]

def test_input_not_modified():
    src = [10, 20]
    out = whole_quotients(src, 5)
    assert src == [10, 20] and out is not src
