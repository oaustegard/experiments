def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_zero():
    assert number_to_words(0) == "zero"


def test_small():
    assert number_to_words(1) == "one"
    assert number_to_words(9) == "nine"
    assert number_to_words(10) == "ten"
    assert number_to_words(13) == "thirteen"
    assert number_to_words(19) == "nineteen"


def test_tens():
    assert number_to_words(20) == "twenty"
    assert number_to_words(30) == "thirty"
    assert number_to_words(40) == "forty"
    assert number_to_words(50) == "fifty"
    assert number_to_words(80) == "eighty"
    assert number_to_words(90) == "ninety"


def test_hyphenated():
    assert number_to_words(21) == "twenty-one"
    assert number_to_words(42) == "forty-two"
    assert number_to_words(99) == "ninety-nine"
    assert number_to_words(67) == "sixty-seven"


def test_hundreds():
    assert number_to_words(100) == "one hundred"
    assert number_to_words(101) == "one hundred one"
    assert number_to_words(110) == "one hundred ten"
    assert number_to_words(119) == "one hundred nineteen"
    assert number_to_words(120) == "one hundred twenty"
    assert number_to_words(342) == "three hundred forty-two"
    assert number_to_words(999) == "nine hundred ninety-nine"
    assert number_to_words(500) == "five hundred"


def test_thousands():
    assert number_to_words(1000) == "one thousand"
    assert number_to_words(1005) == "one thousand five"
    assert number_to_words(1100) == "one thousand one hundred"
    assert number_to_words(12345) == "twelve thousand three hundred forty-five"
    assert number_to_words(20000) == "twenty thousand"
    assert number_to_words(100000) == "one hundred thousand"
    assert number_to_words(999999) == "nine hundred ninety-nine thousand nine hundred ninety-nine"


def test_zero_group_omitted():
    assert number_to_words(1_000_001) == "one million one"
    assert number_to_words(2_000_017) == "two million seventeen"
    assert number_to_words(5_000_000) == "five million"
    assert number_to_words(1_010_000) == "one million ten thousand"


def test_millions():
    assert number_to_words(1_000_000) == "one million"
    assert number_to_words(12_345_678) == \
        "twelve million three hundred forty-five thousand six hundred seventy-eight"
    assert number_to_words(100_000_000) == "one hundred million"


def test_max():
    assert number_to_words(999_999_999) == \
        "nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine"


def test_scale_words_singular():
    assert number_to_words(2000) == "two thousand"
    assert "millions" not in number_to_words(7_000_000)
    assert "hundreds" not in number_to_words(700)


def test_negative():
    assert number_to_words(-1) == "minus one"
    assert number_to_words(-110) == "minus one hundred ten"
    assert number_to_words(-999_999_999).startswith("minus nine hundred")


def test_no_and():
    assert " and " not in number_to_words(101)
    assert " and " not in number_to_words(1_000_101)


def test_out_of_range():
    assert _raises(ValueError, number_to_words, 10 ** 9)
    assert _raises(ValueError, number_to_words, -10 ** 9)
    assert _raises(ValueError, number_to_words, 10 ** 12)


def test_wrong_type():
    assert _raises(ValueError, number_to_words, 1.0)
    assert _raises(ValueError, number_to_words, "5")
    assert _raises(ValueError, number_to_words, None)
    assert _raises(ValueError, number_to_words, True)


def test_single_spaces_only():
    for n in [1, 21, 100, 1001, 21_021_021, 300_300_300]:
        w = number_to_words(n)
        assert "  " not in w and w == w.strip()


def test_all_below_1000_distinct():
    seen = set()
    for n in range(1000):
        w = number_to_words(n)
        assert w not in seen
        seen.add(w)


def test_teens_in_thousands():
    assert number_to_words(15_015) == "fifteen thousand fifteen"
    assert number_to_words(11_111) == "eleven thousand one hundred eleven"
