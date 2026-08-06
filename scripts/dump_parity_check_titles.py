"""
One-off verification helper: runs the real Python classify() over a broad
sample of titles (the full seed dataset + regression/edge cases) and dumps
title->label pairs to JSON, so a companion Node script can run the JS port
over the exact same titles and diff the results. Confirms the JS port is a
faithful reimplementation, not just "passes its own curated tests."

Usage:
    python scripts/dump_parity_check_titles.py
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(REPO_ROOT))

from classifier.classify import classify  # noqa: E402
from classifier.preprocess import normalize_for_classification  # noqa: E402

SEED_CSV = REPO_ROOT / "classifier" / "data" / "seed_dataset.csv"
OUT_PATH = REPO_ROOT / "browser-extension" / "tests" / "parity_check_data.json"


def main() -> None:
    titles: list[str] = []
    with open(SEED_CSV, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for i, row in enumerate(reader):
            if i % 5 == 0:  # every 5th row -- a broad, varied sample
                titles.append(row["title"])

    # Compare on the *normalized* title (browser-suffix already stripped) on
    # both sides -- the JS port intentionally doesn't strip suffixes, since
    # real chrome.tabs titles never have them. Feeding both implementations
    # the exact same input text is what actually isolates "does the TF-IDF +
    # LogisticRegression math match" from "does the preprocessing differ."
    results = []
    for raw_title in titles:
        normalized = normalize_for_classification(raw_title)
        results.append({"title": normalized, "label": classify(normalized)})

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    print(f"Wrote {len(results)} title/label pairs to {OUT_PATH}")


if __name__ == "__main__":
    main()
