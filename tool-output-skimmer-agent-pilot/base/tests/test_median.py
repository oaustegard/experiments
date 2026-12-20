import random

import pytest
from statistics import median as reference

from calc.stats import median

CASES = []
rng = random.Random(7)
for n in range(1, 121):
    CASES.append([rng.randint(-50, 50) for _ in range(n)])


@pytest.mark.parametrize("xs", CASES, ids=[f"n{len(x)}" for x in CASES])
def test_median_matches_reference(xs):
    assert median(xs) == reference(xs)
