"""Build the browser-safe baseline snapshot with python baseline.py path/to/file.csv."""
import csv
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import TextIO

SEED = 1
DRAWS = 2000
REQUIRED = ["customer_id", "price_sensitivity", "purchase_likelihood"]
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
    n = len(values)
    means = sorted(sum(rng.choices(values, k=n))/n for _ in range(DRAWS))
    bounds = []
    for p in (.025, .975):
        index = p*(DRAWS-1)
        i = int(index)
        bounds.append(means[i]+(index-i)*(means[i+1]-means[i]))
    return bounds

def summarize(values: list[int]) -> dict:
    n = len(values)
    counts = [sum(v >= 60 for v in values), sum(40 <= v < 60 for v in values),
              sum(v < 40 for v in values)]
    return dict(n=n, score=sum(values)/n, bounds=interval(values), counts=counts,
                percent=[100*c/n for c in counts])

def analyze(source: TextIO) -> dict:
    reader = csv.DictReader(source, strict=True)
    fields = reader.fieldnames or []
    if len(set(fields)) != len(fields) or not set(REQUIRED).issubset(fields):
        raise ValueError("Missing or duplicate column")
    reasons = [k for k in ("objections", "pain_points") if k in fields]
    seen = set()
    dropped = Counter()
    themes = Counter()
    groups = defaultdict(list)
    bins = [0]*10
    for row in reader:
        uid, group, raw = [(row[k] or "").strip() for k in REQUIRED]
        if None in row or None in row.values():
            dropped["column count"] += 1
        elif not uid or uid in seen:
            dropped["missing or repeated ID"] += 1
        elif group not in ("Low", "Medium", "High"):
            dropped["invalid sensitivity"] += 1
        elif not re.fullmatch("[0-9]{1,3}", raw) or int(raw)>100:
            dropped["invalid likelihood"] += 1
        else:
            seen.add(uid)
            score = int(raw)
            groups[group].append(score)
            bins[min(9,score//10)] += 1
            words = set(re.findall("[a-z]+", " ".join(row[k] for k in reasons).lower()))
            for name, terms in KEYWORDS.items():
                if words.intersection(terms.split()):
                    themes[name] += 1
    n = len(seen)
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
                groups=stats, gap=gap, bins=bins, themes=recurring, read=n+dropped.total(),
                dropped=dict(dropped), columns=REQUIRED+reasons, seed=SEED, draws=DRAWS)

if __name__ == "__main__":
    path = Path(sys.argv[1])
    with path.open(encoding="utf-8-sig", newline="") as source:
        snapshot = dict(file=path.name, **analyze(source))
    Path("web/baseline.json").write_text(json.dumps(snapshot, indent=2)+"\n")
