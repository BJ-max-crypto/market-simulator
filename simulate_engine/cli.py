"""Run a local mock stress test with a JSON file."""
import argparse
import json
import sys
from pathlib import Path

from .engine import run


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="JSON file or - for standard input")
    parser.add_argument("--n", type=int, default=150)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--model", choices=["mock"], default="mock")
    args = parser.parse_args()
    try:
        if args.file == Path("-"):
            data = json.load(sys.stdin)
        else:
            data = json.loads(args.file.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("Expected a JSON object with an idea field")
        report = run(data.get("idea"), args.n, args.seed)
    except (ValueError, OSError) as error:
        parser.error(str(error))
    finally:
        print("model=mock tokens=0 estimated_cost_usd=0", file=sys.stderr)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
