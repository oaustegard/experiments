def test_ordinary_1():
    assert whole_quotients([10, 20, 35], 5) == [2, 4, 7]

def test_ordinary_2():
    assert whole_quotients([7, 8, 9], 2) == [3, 4, 4]

def test_ordinary_3():
    assert whole_quotients([], 3) == []

def test_ordinary_4():
    assert whole_quotients([0, 0], 4) == [0, 0]

def test_ordinary_5():
    assert whole_quotients([1, 2, 3], 1) == [1, 2, 3]

def test_ordinary_6():
    assert whole_quotients([-10, -20], 5) == [-2, -4]

def test_ordinary_7():
    assert whole_quotients([100], 7) == [14]

def test_ordinary_8():
    assert whole_quotients([5, 6, 7], 10) == [0, 0, 0]

def test_ordinary_9():
    assert whole_quotients([10**30], 10**10) == [10**20]

def test_ordinary_10():
    assert whole_quotients([-6, 6], 3) == [-2, 2]

def test_ordinary_11():
    assert whole_quotients([-9, -3, 0, 3, 9], 3) == [-3, -1, 0, 1, 3]

def test_ordinary_12():
    assert whole_quotients([99], 100) == [0]

def test_ordinary_13():
    assert whole_quotients([1, 1000], 999) == [0, 1]

def test_ordinary_14():
    assert whole_quotients([-12], 4) == [-3]

def test_ordinary_15():
    assert whole_quotients([15, 25, 35], 10) == [1, 2, 3]

def test_rule_1():
    assert whole_quotients([-7], 2) == [-3]

def test_rule_2():
    assert whole_quotients([-1], 3) == [0]

def test_rule_3():
    assert whole_quotients([-100], 7) == [-14]

def test_rule_4():
    assert whole_quotients([7, -7, 8, -8], 2) == [3, -3, 4, -4]

def test_rule_5():
    assert whole_quotients([-(10**30) - 1], 10**10) == [-(10**20)]

def test_rule_6():
    assert whole_quotients([-5, -4, -1], 3) == [-1, -1, 0]
