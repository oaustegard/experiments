def test_example_week():
    assert count_weekdays("2024-01-01", "2024-01-07") == 5

def test_example_two_weeks():
    assert count_weekdays("2024-01-01", "2024-01-14") == 10

def test_example_weekend():
    assert count_weekdays("2024-01-06", "2024-01-07") == 0

def test_four_weeks():
    assert count_weekdays("2024-01-01", "2024-01-28") == 20

def test_across_month_boundary():
    assert count_weekdays("2024-01-29", "2024-02-04") == 5

def test_saturday_to_sunday_week_later():
    assert count_weekdays("2024-01-06", "2024-01-14") == 5

def test_leap_week():
    assert count_weekdays("2024-02-26", "2024-03-03") == 5

def test_across_year_boundary():
    assert count_weekdays("2023-12-25", "2024-01-07") == 10
