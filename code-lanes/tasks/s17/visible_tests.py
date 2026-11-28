def raises(n):
    try:
        number_to_words(n)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert number_to_words(0) == "zero"
    assert number_to_words(42) == "forty-two"
    assert number_to_words(1005) == "one thousand five"
    assert number_to_words(-110) == "minus one hundred ten"
    assert number_to_words(2_000_017) == "two million seventeen"
    assert raises(10 ** 9)


def test_small_numbers():
    assert number_to_words(1) == "one"
    assert number_to_words(9) == "nine"
    assert number_to_words(10) == "ten"
    assert number_to_words(11) == "eleven"
    assert number_to_words(13) == "thirteen"
    assert number_to_words(19) == "nineteen"


def test_tens():
    assert number_to_words(20) == "twenty"
    assert number_to_words(21) == "twenty-one"
    assert number_to_words(40) == "forty"
    assert number_to_words(77) == "seventy-seven"
    assert number_to_words(99) == "ninety-nine"
    assert number_to_words(80) == "eighty"


def test_hundreds():
    assert number_to_words(100) == "one hundred"
    assert number_to_words(101) == "one hundred one"
    assert number_to_words(115) == "one hundred fifteen"
    assert number_to_words(342) == "three hundred forty-two"
    assert number_to_words(900) == "nine hundred"
    assert number_to_words(999) == "nine hundred ninety-nine"


def test_thousands():
    assert number_to_words(1000) == "one thousand"
    assert number_to_words(12345) == "twelve thousand three hundred forty-five"
    assert number_to_words(100_000) == "one hundred thousand"
    assert number_to_words(21_000) == "twenty-one thousand"
    assert number_to_words(999_999) == "nine hundred ninety-nine thousand nine hundred ninety-nine"


def test_millions_and_zero_groups():
    assert number_to_words(1_000_000) == "one million"
    assert number_to_words(2_000_000) == "two million"
    assert number_to_words(1_000_001) == "one million one"
    assert number_to_words(1_000_100) == "one million one hundred"
    assert number_to_words(5_000_300) == "five million three hundred"
    assert number_to_words(123_456_789) == (
        "one hundred twenty-three million four hundred fifty-six thousand seven hundred eighty-nine")
    assert number_to_words(999_999_999) == (
        "nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine")


def test_negatives():
    assert number_to_words(-1) == "minus one"
    assert number_to_words(-21) == "minus twenty-one"
    assert number_to_words(-999_999_999).startswith("minus nine hundred ninety-nine million")


def test_invalid():
    for bad in [10 ** 9, -10 ** 9, 10 ** 12, True, False, 1.0, 2.5, "5", None]:
        assert raises(bad), bad
