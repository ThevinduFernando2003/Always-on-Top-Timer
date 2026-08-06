// Runtime classifier for the browser extension: a faithful JS port of the
// trained scikit-learn TfidfVectorizer(ngram_range=(1,2), sublinear_tf=True,
// lowercase=True) -> LogisticRegression pipeline in classifier/model.joblib,
// scored from the plain-JSON export in model.json (see scripts/export_model.py
// -- no retraining, this is the exact same trained model as the desktop app).
//
// Falls back to the zero-dependency keyword heuristic (keyword_fallback.js)
// when confidence is below the threshold, exactly like classifier/classify.py.
//
// Known fidelity caveat: sklearn's default token_pattern uses Python's
// Unicode-aware \w (re.UNICODE is default in Py3), while this uses JS's
// ASCII-only \w. For the English/ASCII tab titles this classifier is built
// for, this hasn't caused any divergence in testing (see tests/classify.test.mjs
// and the Python-vs-JS parity check), but a title full of non-Latin
// characters could theoretically tokenize slightly differently than Python.

import { classifyKeyword } from "./keyword_fallback.js";

export const CONFIDENCE_THRESHOLD = 0.6;

const TOKEN_RE = /\b\w\w+\b/g;

function tokenize(text) {
  const lower = text.toLowerCase();
  const tokens = lower.match(TOKEN_RE) || [];
  const ngrams = tokens.slice();
  for (let i = 0; i < tokens.length - 1; i++) {
    ngrams.push(tokens[i] + " " + tokens[i + 1]);
  }
  return ngrams;
}

function termCounts(ngrams) {
  const counts = new Map();
  for (const term of ngrams) {
    counts.set(term, (counts.get(term) || 0) + 1);
  }
  return counts;
}

/**
 * Builds an L2-normalized sublinear-TF * IDF sparse vector, expressed as a
 * Map<featureIndex, value>, matching sklearn's TfidfVectorizer output for
 * this fitted vocabulary.
 */
function vectorize(text, model) {
  const counts = termCounts(tokenize(text));
  const sparse = new Map();
  for (const [term, count] of counts) {
    const index = model.vocabulary[term];
    if (index === undefined) continue; // out-of-vocabulary -> ignored, matches sklearn
    const tf = 1 + Math.log(count); // sublinear_tf=True
    sparse.set(index, tf * model.idf[index]);
  }
  let normSq = 0;
  for (const value of sparse.values()) normSq += value * value;
  const norm = Math.sqrt(normSq) || 1; // avoid divide-by-zero on empty vectors
  for (const [index, value] of sparse) sparse.set(index, value / norm);
  return sparse;
}

function softmax(scores) {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

/**
 * Runs the trained model on already-vectorized input, returning
 * { label, confidence, probabilities } where probabilities is aligned with
 * model.classes.
 */
export function predict(text, model) {
  const vector = vectorize(text, model);
  const scores = model.classes.map((_, classIndex) => {
    let score = model.intercept[classIndex];
    const coefRow = model.coef[classIndex];
    for (const [featureIndex, value] of vector) {
      score += coefRow[featureIndex] * value;
    }
    return score;
  });
  const probabilities = softmax(scores);
  let bestIndex = 0;
  for (let i = 1; i < probabilities.length; i++) {
    if (probabilities[i] > probabilities[bestIndex]) bestIndex = i;
  }
  return {
    label: model.classes[bestIndex],
    confidence: probabilities[bestIndex],
    probabilities: Object.fromEntries(model.classes.map((c, i) => [c, probabilities[i]])),
  };
}

const OWN_TITLE_MARKERS = ["always on top timer", "focus timer"];

function isOwnWindow(title) {
  const lower = title.toLowerCase();
  return OWN_TITLE_MARKERS.some((m) => lower.includes(m)) || lower === "countdown timer";
}

/**
 * Classify a tab title as 'educational' | 'entertainment' | 'neutral'.
 * @param {string} title
 * @param {object} model - the parsed contents of model.json
 * @returns {"educational"|"entertainment"|"neutral"}
 */
export function classify(title, model) {
  const trimmed = (title || "").trim();
  if (!trimmed) return "neutral";
  if (isOwnWindow(trimmed)) return "neutral";

  if (model) {
    try {
      const { label, confidence } = predict(trimmed, model);
      if (confidence >= CONFIDENCE_THRESHOLD) return label;
    } catch (err) {
      // Fall through to the keyword heuristic -- a bad/missing model must
      // never break classification, matching classify.py's try/except.
    }
  }
  return classifyKeyword(trimmed);
}
