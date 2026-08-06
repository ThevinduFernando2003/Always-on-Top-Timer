"""
Trains the TF-IDF + Logistic Regression window-title classifier and saves
classifier/model.joblib.

Combines classifier/data/seed_dataset.csv with classifier/data/user_feedback.csv
(real corrections submitted from the app's "Actually Educational" /
"Actually Neutral" alert buttons) so retraining folds genuine user feedback
back into the model. Prints a held-out precision/recall/F1 report so accuracy
claims are measured, not assumed.

Requires scikit-learn and joblib (see requirements.txt). Re-run any time
classifier/data/user_feedback.csv has grown:

    python -m classifier.train_classifier
"""

from __future__ import annotations

import csv
from pathlib import Path

from .preprocess import normalize_for_classification

DATA_DIR = Path(__file__).parent / "data"
SEED_CSV = DATA_DIR / "seed_dataset.csv"
FEEDBACK_CSV = DATA_DIR / "user_feedback.csv"
MODEL_PATH = Path(__file__).parent / "model.joblib"

VALID_LABELS = {"educational", "entertainment", "neutral"}


def _load_rows() -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    seen_titles: set[str] = set()
    for path in (SEED_CSV, FEEDBACK_CSV):
        if not path.exists():
            continue
        with open(path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for record in reader:
                title = (record.get("title") or "").strip()
                label = (record.get("label") or "").strip().lower()
                if not title or label not in VALID_LABELS:
                    continue
                # Same normalization applied at inference time (classify.py)
                # -- train/inference must never see differently-preprocessed
                # text or the model's learned weights won't mean what the
                # confidence threshold assumes they mean.
                title = normalize_for_classification(title)
                if not title:
                    continue
                # User feedback overrides the seed row for the same title.
                key = title.lower()
                if key in seen_titles and path is SEED_CSV:
                    continue
                seen_titles.add(key)
                rows.append((title, label))
    return rows


def main() -> None:
    # Imported lazily so `python -m classifier.generate_dataset` etc. never
    # require scikit-learn to be installed.
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import classification_report
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import Pipeline
    import joblib

    rows = _load_rows()
    if len(rows) < 20:
        raise SystemExit(
            f"Only {len(rows)} labeled rows found. Run "
            "`python -m classifier.generate_dataset` first."
        )

    titles = [r[0] for r in rows]
    labels = [r[1] for r in rows]

    x_train, x_test, y_train, y_test = train_test_split(
        titles, labels, test_size=0.2, random_state=42, stratify=labels
    )

    def make_pipeline() -> Pipeline:
        return Pipeline(
            [
                (
                    "tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        min_df=1,
                        lowercase=True,
                        sublinear_tf=True,
                    ),
                ),
                (
                    "clf",
                    LogisticRegression(
                        max_iter=2000,
                        class_weight="balanced",
                    ),
                ),
            ]
        )

    eval_pipeline = make_pipeline()
    eval_pipeline.fit(x_train, y_train)
    predictions = eval_pipeline.predict(x_test)

    print(f"Training rows: {len(x_train)}  Held-out test rows: {len(x_test)}")
    print()
    print("Held-out classification report:")
    print(classification_report(y_test, predictions, digits=3))

    # Refit on all available data (seed + feedback) for the shipped model.
    final_pipeline = make_pipeline()
    final_pipeline.fit(titles, labels)
    joblib.dump(final_pipeline, MODEL_PATH)
    print(f"Saved trained model to {MODEL_PATH}")


if __name__ == "__main__":
    main()
