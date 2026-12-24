// JavaScript version of the app's trained classifier (classifier/model.joblib):
// TF-IDF over word 1–2 grams (sublinear tf, L2-normalised) + multinomial logistic regression.
// The weights come from lib/model.json, exported by tools/export_model.py.

// scikit-learn's default token pattern (?u)\b\w\w+\b
const TOKEN = /[\p{L}\p{N}\p{M}_]{2,}/gu;

export function tokenize(text) {
  return String(text || '').toLowerCase().match(TOKEN) || [];
}

export function createModel(json) {
  const index = new Map(json.terms.map((t, i) => [t, i]));
  const { idf, coef, intercept, classes } = json;

  function vectorize(text) {
    const words = tokenize(text);
    const counts = new Map();
    const add = (term) => {
      const i = index.get(term);
      if (i !== undefined) counts.set(i, (counts.get(i) || 0) + 1);
    };
    words.forEach((w) => add(w));
    for (let i = 0; i < words.length - 1; i++) add(`${words[i]} ${words[i + 1]}`);
    const vec = new Map();
    let norm = 0;
    for (const [i, c] of counts) {
      const v = (1 + Math.log(c)) * idf[i];
      vec.set(i, v);
      norm += v * v;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [i, v] of vec) vec.set(i, v / norm);
    return vec;
  }

  function probabilities(text) {
    const vec = vectorize(text);
    const scores = classes.map((_, k) => {
      let s = intercept[k];
      for (const [i, v] of vec) s += coef[k][i] * v;
      return s;
    });
    const max = Math.max(...scores);
    const exps = scores.map((s) => Math.exp(s - max));
    const total = exps.reduce((a, b) => a + b, 0);
    return exps.map((e) => e / total);
  }

  return {
    classes,
    probabilities,
    predict(text) {
      const p = probabilities(text);
      let best = 0;
      for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
      return { label: classes[best], confidence: p[best], probs: Object.fromEntries(classes.map((c, k) => [c, p[k]])) };
    },
  };
}
