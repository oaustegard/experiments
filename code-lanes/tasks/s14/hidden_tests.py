def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_star():
    assert expand_cron_field("*", 0, 5) == [0, 1, 2, 3, 4, 5]
    assert expand_cron_field("*", 1, 1) == [1]


def test_single():
    assert expand_cron_field("7", 0, 59) == [7]
    assert expand_cron_field("0", 0, 59) == [0]
    assert expand_cron_field("59", 0, 59) == [59]


def test_range():
    assert expand_cron_field("1-5", 0, 7) == [1, 2, 3, 4, 5]
    assert expand_cron_field("3-3", 0, 7) == [3]


def test_list():
    assert expand_cron_field("1,3,5", 0, 7) == [1, 3, 5]
    assert expand_cron_field("5,1,3", 0, 7) == [1, 3, 5]


def test_mixed_list_and_range():
    assert expand_cron_field("1-5,7", 0, 7) == [1, 2, 3, 4, 5, 7]


def test_dedupe():
    assert expand_cron_field("1-3,2-4,3", 0, 9) == [1, 2, 3, 4]
    assert expand_cron_field("1,1,1", 0, 9) == [1]


def test_star_step():
    assert expand_cron_field("*/15", 0, 59) == [0, 15, 30, 45]
    assert expand_cron_field("*/2", 1, 10) == [1, 3, 5, 7, 9]
    assert expand_cron_field("*/1", 0, 3) == [0, 1, 2, 3]


def test_star_step_larger_than_range():
    assert expand_cron_field("*/100", 0, 59) == [0]
    assert expand_cron_field("*/100", 3, 9) == [3]


def test_range_step():
    assert expand_cron_field("10-30/5", 0, 59) == [10, 15, 20, 25, 30]
    assert expand_cron_field("10-29/5", 0, 59) == [10, 15, 20, 25]
    assert expand_cron_field("2-2/7", 0, 59) == [2]


def test_single_with_step_runs_to_hi():
    assert expand_cron_field("5/20", 0, 59) == [5, 25, 45]
    assert expand_cron_field("5/10", 0, 59) == [5, 15, 25, 35, 45, 55]
    assert expand_cron_field("59/5", 0, 59) == [59]


def test_combined_with_steps():
    assert expand_cron_field("5/20,0-2", 0, 59) == [0, 1, 2, 5, 25, 45]
    assert expand_cron_field("*/20,10", 0, 59) == [0, 10, 20, 40]


def test_lo_not_zero():
    assert expand_cron_field("*/5", 1, 31) == [1, 6, 11, 16, 21, 26, 31]
    assert expand_cron_field("1-12/3", 1, 12) == [1, 4, 7, 10]


def test_leading_zeros_ok():
    assert expand_cron_field("05", 0, 59) == [5]
    assert expand_cron_field("01-03", 0, 59) == [1, 2, 3]
    assert expand_cron_field("*/05", 0, 20) == [0, 5, 10, 15, 20]


def test_out_of_range():
    assert _raises(ValueError, expand_cron_field, "60", 0, 59)
    assert _raises(ValueError, expand_cron_field, "0", 1, 31)
    assert _raises(ValueError, expand_cron_field, "1-60", 0, 59)
    assert _raises(ValueError, expand_cron_field, "0-5", 1, 31)
    assert _raises(ValueError, expand_cron_field, "60/5", 0, 59)


def test_reversed_range():
    assert _raises(ValueError, expand_cron_field, "5-3", 0, 59)


def test_zero_step():
    assert _raises(ValueError, expand_cron_field, "*/0", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1-5/0", 0, 59)


def test_empty():
    assert _raises(ValueError, expand_cron_field, "", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1,,2", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1,", 0, 59)
    assert _raises(ValueError, expand_cron_field, ",1", 0, 59)


def test_non_numeric_signs_spaces():
    assert _raises(ValueError, expand_cron_field, "a", 0, 59)
    assert _raises(ValueError, expand_cron_field, "-1", 0, 59)
    assert _raises(ValueError, expand_cron_field, "+1", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1, 2", 0, 59)
    assert _raises(ValueError, expand_cron_field, " 1", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1.5", 0, 59)


def test_malformed_items():
    assert _raises(ValueError, expand_cron_field, "1-2-3", 0, 59)
    assert _raises(ValueError, expand_cron_field, "*-5", 0, 59)
    assert _raises(ValueError, expand_cron_field, "*/", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1//2", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1/2/3", 0, 59)
    assert _raises(ValueError, expand_cron_field, "/5", 0, 59)
    assert _raises(ValueError, expand_cron_field, "1-", 0, 59)
    assert _raises(ValueError, expand_cron_field, "-5", 0, 59)
    assert _raises(ValueError, expand_cron_field, "**", 0, 59)
    assert _raises(ValueError, expand_cron_field, "*/x", 0, 59)
    assert _raises(ValueError, expand_cron_field, "*/-1", 0, 59)


def test_result_is_list_of_ints():
    r = expand_cron_field("1-3", 0, 9)
    assert isinstance(r, list) and all(isinstance(x, int) for x in r)
