def raises(*a):
    try:
        expand_cron_field(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert expand_cron_field("*/15", 0, 59) == [0, 15, 30, 45]
    assert expand_cron_field("1-5,7", 0, 7) == [1, 2, 3, 4, 5, 7]
    assert expand_cron_field("5/20,0-2", 0, 59) == [0, 1, 2, 5, 25, 45]
    assert raises("60", 0, 59)


def test_star_and_single():
    assert expand_cron_field("*", 1, 5) == [1, 2, 3, 4, 5]
    assert expand_cron_field("*", 3, 3) == [3]
    assert expand_cron_field("7", 0, 59) == [7]
    assert expand_cron_field("0", 0, 59) == [0]
    assert expand_cron_field("59", 0, 59) == [59]


def test_ranges():
    assert expand_cron_field("2-4", 0, 10) == [2, 3, 4]
    assert expand_cron_field("3-3", 0, 10) == [3]
    assert expand_cron_field("0-10", 0, 10) == list(range(11))


def test_steps():
    assert expand_cron_field("10-30/5", 0, 59) == [10, 15, 20, 25, 30]
    assert expand_cron_field("1-5/2", 0, 10) == [1, 3, 5]
    assert expand_cron_field("5/10", 0, 59) == [5, 15, 25, 35, 45, 55]
    assert expand_cron_field("*/1", 1, 4) == [1, 2, 3, 4]
    assert expand_cron_field("*/100", 0, 59) == [0]
    assert expand_cron_field("*/2", 1, 7) == [1, 3, 5, 7]


def test_merge_and_sort():
    assert expand_cron_field("5,1,3", 0, 10) == [1, 3, 5]
    assert expand_cron_field("1-5,3-7", 0, 10) == [1, 2, 3, 4, 5, 6, 7]
    assert expand_cron_field("2,2,2", 0, 10) == [2]
    assert expand_cron_field("*,3", 1, 3) == [1, 2, 3]


def test_empty_items_raise():
    for bad in ["", "1,,2", "1,", ",1", ","]:
        assert raises(bad, 0, 59), bad


def test_out_of_range_and_order_raise():
    assert raises("5-3", 0, 59)
    assert raises("0", 1, 31)
    assert raises("32", 1, 31)
    assert raises("1-60", 0, 59)
    assert raises("60/5", 0, 59)
    assert raises("3-70/5", 0, 59)


def test_malformed_raises():
    for bad in ["0/0", "*/0", "5/0", "1-5/0", "a", "1-b", "-1", "+1", " 1", "1 ", "1 - 2", "1-2-3",
                "*-5", "*/", "1//2", "1/", "*/a", "*/-1", "**", "1.5", "/5", "-", "1-"]:
        assert raises(bad, 0, 59), bad
