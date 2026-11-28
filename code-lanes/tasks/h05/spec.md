# count_weekdays

`count_weekdays(start: str, end: str) -> int`

`start` and `end` are ISO dates (`YYYY-MM-DD`) and `start` is not after `end`. Return how many days in the
range from `start` to `end` fall on Monday through Friday. Public holidays are not considered.

Examples:

```
count_weekdays("2024-01-01", "2024-01-07")  == 5    # Monday to Sunday
count_weekdays("2024-01-01", "2024-01-14")  == 10
count_weekdays("2024-01-06", "2024-01-07")  == 0    # Saturday and Sunday
```

Use only the standard library.
