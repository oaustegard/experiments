def test_example_plain():
    assert parse_int_list("1,2,3") == [1, 2, 3]

def test_example_spaces():
    assert parse_int_list(" 4 , 5") == [4, 5]

def test_example_negative():
    assert parse_int_list("-7") == [-7]

def test_plus_sign():
    assert parse_int_list("+3,-4,5") == [3, -4, 5]

def test_spaces_with_signs():
    assert parse_int_list(" -1 , +2 ,  3  ") == [-1, 2, 3]

def test_results_are_int():
    assert all(type(x) is int for x in parse_int_list("1,2"))

def test_large_number():
    assert parse_int_list("123456789012345678901234567890") == [123456789012345678901234567890]

def test_order_kept():
    assert parse_int_list("9,1,5") == [9, 1, 5]

def test_zero_and_negative_zero():
    assert parse_int_list("0,-0") == [0, 0]
