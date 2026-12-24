"""Export classifier/model.joblib to chrome-extension/lib/model.json for in-browser use.

The extension re-implements the same TF-IDF (word 1-2 grams, sublinear tf, L2 norm) and
multinomial logistic regression in JavaScript, so the browser needs no Python.

Usage (from the repo root, with the app's venv active):
    python chrome-extension/tools/export_model.py
"""
import json
import warnings
from pathlib import Path

import joblib

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "chrome-extension" / "lib" / "model.json"

with warnings.catch_warnings():
    warnings.simplefilter("ignore")
    pipe = joblib.load(ROOT / "classifier" / "model.joblib")
tfidf = pipe.named_steps["tfidf"]
clf = pipe.named_steps["clf"]

assert tfidf.ngram_range == (1, 2) and tfidf.sublinear_tf and tfidf.norm == "l2" and tfidf.lowercase
vocab = tfidf.vocabulary_
terms = [None] * len(vocab)
for term, i in vocab.items():
    terms[i] = term

model = {
    "classes": list(clf.classes_),
    "terms": terms,
    "idf": [round(float(v), 5) for v in tfidf.idf_],
    "coef": [[round(float(v), 5) for v in row] for row in clf.coef_],
    "intercept": [round(float(v), 5) for v in clf.intercept_],
}
OUT.write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")
print(f"{OUT.relative_to(ROOT)}: {len(terms)} terms, classes {model['classes']}, {OUT.stat().st_size // 1024} KB")

# Reference predictions so the JavaScript port can be checked for parity.
import csv
rows = list(csv.DictReader(open(ROOT / "classifier" / "data" / "seed_dataset.csv", encoding="utf-8")))
sample = [r["title"] for r in rows[::7]] + [
    "Time Series Analysis Lecture 4 - YouTube", "The Office Series Marathon - Netflix",
    "python tutorial - Google Search", "Lo-fi beats to study to - YouTube", "café résumé naïve",
]
probs = pipe.predict_proba(sample)
ref = [{"title": t, "probs": [round(float(p), 6) for p in pr]} for t, pr in zip(sample, probs)]
(ROOT / "chrome-extension" / "tests" / "model_reference.json").write_text(json.dumps(ref), encoding="utf-8")
print(f"wrote {len(ref)} reference predictions")
