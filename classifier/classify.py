"""
Runtime entry point for window-title classification.

Tries the trained TF-IDF + LogisticRegression model (classifier/model.joblib)
first; if its top prediction's confidence is below CONFIDENCE_THRESHOLD, or
if scikit-learn/joblib/the model file aren't available for any reason, falls
back to the zero-dependency keyword heuristic. Importing this module never
raises, even with no ML dependencies installed.

Also provides log_feedback(), the local-only feedback loop: when a user
marks an alert as wrong in the app, the (title, correct_label) pair is
appended to classifier/data/user_feedback.csv. That file, combined with
classifier/data/seed_dataset.csv, is what train_classifier.py retrains on.
Nothing here ever makes a network call.
"""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Optional

from .keyword_fallback import classify_keyword
from .preprocess import normalize_for_classification

MODEL_PATH = Path(__file__).parent / "model.joblib"
FEEDBACK_CSV = Path(__file__).parent / "data" / "user_feedback.csv"
# Raised from 0.55: a near-coin-flip model prediction (e.g. 0.48 vs 0.45)
# should defer to the keyword fallback rather than win on a hair's-width
# margin -- see INTERNAL_ARCHITECTURE.md for the case that motivated this.
CONFIDENCE_THRESHOLD = 0.60

VALID_LABELS = ("educational", "entertainment", "neutral")

_model = None
_model_load_attempted = False
ML_AVAILABLE = False


def _own_window(title: str) -> bool:
    t = title.lower()
    return "always on top timer" in t or "focus timer" in t or t == "countdown timer"


def _load_model():
    """Lazily load the trained model. Any failure just disables the ML path."""
    global _model, _model_load_attempted, ML_AVAILABLE
    if _model_load_attempted:
        return _model
    _model_load_attempted = True
    try:
        import joblib  # noqa: F401  (import error -> fall back gracefully)

        if MODEL_PATH.exists():
            _model = joblib.load(MODEL_PATH)
            ML_AVAILABLE = True
    except Exception:
        _model = None
        ML_AVAILABLE = False
    return _model


def classify(window_title: str) -> str:
    """
    Classify a window/tab title as 'educational', 'entertainment', or
    'neutral'. Uses the trained model when confident, otherwise the keyword
    heuristic -- so a low-confidence guess never overrides a reasonable
    default, and this always works even with zero ML dependencies installed.
    """
    title = (window_title or "").strip()
    if not title:
        return "neutral"
    if _own_window(title):
        return "neutral"

    normalized = normalize_for_classification(title)

    model = _load_model()
    if model is not None:
        try:
            proba = model.predict_proba([normalized])[0]
            classes = list(model.classes_)
            best_index = max(range(len(proba)), key=lambda i: proba[i])
            confidence = proba[best_index]
            label = classes[best_index]
            if confidence >= CONFIDENCE_THRESHOLD and label in VALID_LABELS:
                return label
        except Exception:
            pass

    return classify_keyword(normalized)


def log_feedback(title: str, correct_label: str) -> None:
    """
    Append a (title, correct_label) row to data/user_feedback.csv, creating
    the file with a header row if it doesn't exist yet. Local CSV only --
    never transmitted anywhere. See README for the full data-handling note.
    """
    if correct_label not in VALID_LABELS:
        raise ValueError(f"Invalid label: {correct_label!r}")

    FEEDBACK_CSV.parent.mkdir(parents=True, exist_ok=True)
    is_new_file = not FEEDBACK_CSV.exists() or FEEDBACK_CSV.stat().st_size == 0
    with open(FEEDBACK_CSV, "a", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        if is_new_file:
            writer.writerow(["title", "label"])
        writer.writerow([title, correct_label])
