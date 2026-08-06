"""
Exports the trained classifier/model.joblib pipeline to a plain-JSON format
the browser extension's JS port (browser-extension/classifier/classify.js)
can load without any Python/sklearn runtime.

This does NOT retrain anything -- it's a pure format conversion of the
already-trained, already-tested model, so the extension makes exactly the
same predictions as the desktop app for the same title text.

Usage:
    python scripts/export_model.py
"""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
MODEL_PATH = REPO_ROOT / "classifier" / "model.joblib"
OUT_PATH = REPO_ROOT / "browser-extension" / "classifier" / "model.json"


def main() -> None:
    import joblib

    pipeline = joblib.load(MODEL_PATH)
    vectorizer = pipeline.named_steps["tfidf"]
    clf = pipeline.named_steps["clf"]

    export = {
        "vocabulary": {term: int(idx) for term, idx in vectorizer.vocabulary_.items()},
        "idf": [float(x) for x in vectorizer.idf_],
        "coef": [[float(x) for x in row] for row in clf.coef_],
        "intercept": [float(x) for x in clf.intercept_],
        "classes": [str(c) for c in clf.classes_],
        "ngramRange": list(vectorizer.ngram_range),
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(export, f)

    print(f"Wrote {OUT_PATH}")
    print(f"  vocabulary size: {len(export['vocabulary'])}")
    print(f"  classes: {export['classes']}")


if __name__ == "__main__":
    main()
