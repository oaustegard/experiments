def test_ordinary_1():
    assert parse_int_list("1,2,3") == [1, 2, 3]

def test_ordinary_2():
    assert parse_int_list(" 4 , 5") == [4, 5]

def test_ordinary_3():
    assert parse_int_list("-7") == [-7]

def test_ordinary_4():
    assert parse_int_list("+4") == [4]

def test_ordinary_5():
    assert parse_int_list("0,0") == [0, 0]

def test_ordinary_6():
    assert parse_int_list("10,200,3000") == [10, 200, 3000]

def test_ordinary_7():
    assert parse_int_list("7") == [7]

def test_ordinary_8():
    assert parse_int_list("  8  ") == [8]

def test_ordinary_9():
    assert parse_int_list("1, -2, +3") == [1, -2, 3]

def test_ordinary_10():
    assert parse_int_list("5,5,5") == [5, 5, 5]

def test_ordinary_11():
    assert parse_int_list("3,2,1") == [3, 2, 1]

def test_ordinary_12():
    assert parse_int_list("123456789012345678901234567890") == [123456789012345678901234567890]

def test_ordinary_13():
    assert parse_int_list("-1,-2") == [-1, -2]

def test_ordinary_14():
    assert parse_int_list("0") == [0]

def test_ordinary_15():
    assert parse_int_list("1 ,2") == [1, 2]

def test_ordinary_16():
    assert parse_int_list("\t9,\t10") == [9, 10]

def test_rule_1():
    assert parse_int_list("") == []

def test_rule_2():
    assert parse_int_list("   ") == []

def test_rule_3():
    assert parse_int_list("\n") == []

def test_rule_4():
    assert parse_int_list("\t ") == []
