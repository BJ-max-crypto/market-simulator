"""Offline fixtures only. Word overlap cannot interpret real customer intent."""
import re
from random import Random
from statistics import mean

REFERENCES = (
    ("I definitely reject this", "I refuse the offer", "Absolutely never"),
    ("Unlikely to spend", "Probably skipping", "I doubt it"),
    ("Still undecided", "I am unsure", "Maybe later"),
    ("Likely to buy", "I feel interested", "I would consider it"),
    ("Ready to purchase now", "I will subscribe immediately", "Sign me up"),
)


def words(text):
    return set(re.findall(r"[a-z]+", text.lower())) - {
        "i", "to", "the", "this", "it", "me", "am", "would", "will",
    }


ANCHORS = [[words(phrase) for phrase in group] for group in REFERENCES]


def score(text):
    """Choose the strongest mean Jaccard overlap. Abstain on ties."""
    tokens = words(text)
    similarities = [
        mean(len(tokens & ref) / len(tokens | ref) for ref in group)
        for group in ANCHORS
    ]
    best = max(similarities)
    if similarities.count(best) != 1:
        return None
    return similarities.index(best) + 1


def interval(flags, seed):
    """Central 95% percentile bootstrap for a binary sample, in percent."""
    if not flags:
        raise ValueError("No observations")
    rng = Random(seed)
    n = len(flags)
    counts = sorted(sum(rng.choices(flags, k=n)) for _ in range(1000))
    return [round(100 * counts[i] / n, 1) for i in (25, 974)]
