"""Build the browser-safe baseline snapshot with python baseline.py path/to/file.csv."""
from results_source import CsvResultsSource, Respondent, ResultsSource
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import TextIO

SEED = 1
DRAWS = 2000
KEYWORDS = {
    "Cost and fees": "price prices pricing cost costs costly fees fee expensive budget",
    "Complexity": "complex complexity complicated difficult confusing clunky",
    "Speed and delays": "slow delays delay delayed latency lag",
    "Reliability": "inconsistent unreliable crashes failures failure outages",
    "Availability": "shortage shortages unavailable stockouts scarcity",
    "Compatibility": "incompatible compatibility integration integrations",
    "Privacy and security": "privacy security secure breaches",
    "Transparency": "opaque unclear transparency hidden",
}

def interval(values: list[int]) -> list[float]:
    rng = random.Random(SEED)
    if not values:
        raise ValueError("Empty sample")
    n = len(values)
    means = sorted(sum(rng.choices(values, k=n))/n for _ in range(DRAWS))
    bounds = []
    for p in (.025, .975):
        index = p*(DRAWS-1)
        i = int(index)
        bounds.append(means[i]+(index-i)*(means[i+1]-means[i]))
    return bounds

def summarize(values: list[int]) -> dict:
    if not values:
        raise ValueError("Empty sample")
    n = len(values)
    counts = [sum(v >= 60 for v in values), sum(40 <= v < 60 for v in values),
              sum(v < 40 for v in values)]
    return dict(n=n, score=sum(values)/n, bounds=interval(values), counts=counts,
                percent=[100*c/n for c in counts])

def statistics(rows: list[Respondent]) -> dict:
    themes = Counter()
    groups = defaultdict(list)
    bins = [0]*10
    for row in rows:
        groups[row.group].append(row.score)
        bins[min(9, row.score//10)] += 1
        words = set(re.findall("[a-z]+", row.reasons.lower()))
        for name, terms in KEYWORDS.items():
            if words.intersection(terms.split()):
                themes[name] += 1
    n = len(rows)
    if not n:
        raise ValueError("No valid respondents")
    stats = [dict(name=k, share=100*len(v)/n, small=len(v)<15, **summarize(v))
             for k,v in groups.items()]
    stats.sort(key=lambda g: (g["small"], g["name"] if g["small"] else -g["score"]))
    ranked = [g for g in stats if not g["small"]]
    gap = None
    if len(ranked)>1:
        top, bottom = ranked[0], ranked[-1]
        gap = dict(points=top["score"]-bottom["score"], high=top["name"], low=bottom["name"],
                   noise=top["bounds"][0]<=bottom["bounds"][1])
    recurring = [dict(name=k,n=c,percent=100*c/n,terms=KEYWORDS[k])
                 for k,c in themes.most_common(5) if c>1]
    return dict(**summarize([v for scores in groups.values() for v in scores]),
                groups=stats, gap=gap, bins=bins, themes=recurring, seed=SEED, draws=DRAWS)


def report(source: ResultsSource) -> dict:
    batch = source.load()
    return dict(**statistics(batch.rows), read=len(batch.rows)+batch.dropped.total(),
                dropped=dict(batch.dropped), columns=batch.columns)


def analyze(source: TextIO) -> dict:
    return report(CsvResultsSource(source))

if __name__ == "__main__":
    path = Path(sys.argv[1])
    with path.open(encoding="utf-8-sig", newline="") as source:
        snapshot = dict(file=path.name, **analyze(source))
    Path("web/baseline.json").write_text(json.dumps(snapshot, indent=2)+"\n")
