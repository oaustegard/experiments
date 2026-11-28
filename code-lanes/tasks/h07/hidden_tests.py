def test_ordinary_1():
    assert split_amount(12, 3) == [4, 4, 4]

def test_ordinary_2():
    assert split_amount(0, 2) == [0, 0]

def test_ordinary_3():
    assert split_amount(5, 1) == [5]

def test_ordinary_4():
    assert split_amount(100, 4) == [25, 25, 25, 25]

def test_ordinary_5():
    assert split_amount(7, 7) == [1, 1, 1, 1, 1, 1, 1]

def test_ordinary_6():
    assert split_amount(0, 5) == [0, 0, 0, 0, 0]

def test_ordinary_7():
    assert split_amount(9, 3) == [3, 3, 3]

def test_ordinary_8():
    assert split_amount(1000, 10) == [100] * 10

def test_ordinary_9():
    assert split_amount(6, 2) == [3, 3]

def test_ordinary_10():
    assert split_amount(1, 1) == [1]

def test_ordinary_11():
    assert split_amount(0, 1) == [0]

def test_ordinary_12():
    assert split_amount(20, 5) == [4, 4, 4, 4, 4]

def test_ordinary_13():
    assert split_amount(15, 3) == [5, 5, 5]

def test_ordinary_14():
    assert split_amount(8, 4) == [2, 2, 2, 2]

def test_ordinary_15():
    assert split_amount(999999, 3) == [333333, 333333, 333333]

def test_rule_1():
    assert split_amount(10, 3) == [4, 3, 3]

def test_rule_2():
    assert split_amount(5, 2) == [3, 2]

def test_rule_3():
    assert split_amount(2, 4) == [1, 1, 0, 0]

def test_rule_4():
    assert split_amount(7, 4) == [2, 2, 2, 1]

def test_rule_5():
    assert split_amount(11, 5) == [3, 2, 2, 2, 2]

def test_rule_6():
    assert split_amount(1, 3) == [1, 0, 0]
