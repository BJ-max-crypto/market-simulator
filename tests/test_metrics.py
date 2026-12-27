import pytest
from simulate_engine.metrics import score, interval


@pytest.mark.parametrize("text,expected", [
    ("Definitely reject this", 1), ("Unlikely to spend", 2),
    ("Still undecided", 3), ("Likely to buy", 4),
    ("Ready to purchase now!", 5), ("unrelated", None),
])
def test_intent(text, expected):
    assert score(text) == expected


def test_multiple_wordings_outweigh_one_match():
    assert score("reject likely buy interested") == 4


def test_bootstrap():
    assert interval([True] * 5, 1) == [100, 100]
    assert interval([False] * 5, 1) == [0, 0]
    assert interval([True, False], 1) == [0, 100]
    sample = [True, False] * 50
    low, high = interval(sample, 9)
    assert 30 < low < 50 < high < 70
    assert interval(sample, 9) == [low, high]
    with pytest.raises(ValueError):
        interval([], 1)
