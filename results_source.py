"""Private ingestion boundary. Never serialize this batch to a client."""
import csv
import re
from collections import Counter
from dataclasses import dataclass
from typing import Protocol, TextIO

REQUIRED = ["customer_id", "price_sensitivity", "purchase_likelihood"]


@dataclass(frozen=True)
class Respondent:
    uid: str
    group: str
    score: int
    reasons: str


@dataclass
class Batch:
    rows: list[Respondent]
    columns: list[str]
    dropped: Counter[str]


class ResultsSource(Protocol):
    def load(self) -> Batch: ...


@dataclass
class CsvResultsSource:
    source: TextIO

    def load(self) -> Batch:
        reader = csv.DictReader(self.source, strict=True)
        fields = reader.fieldnames or []
        if len(set(fields)) != len(fields) or not set(REQUIRED).issubset(fields):
            raise ValueError("Missing or duplicate column")
        reasons = [k for k in ("objections", "pain_points") if k in fields]
        seen = set()
        dropped = Counter()
        rows = []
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
                rows.append(Respondent(uid, group, int(raw), " ".join(row[k] for k in reasons)))
        return Batch(rows, REQUIRED+reasons, dropped)
