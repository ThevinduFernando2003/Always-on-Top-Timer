// Python-vs-JS parity check: runs the JS classifier port over the exact
// same (already browser-suffix-normalized) titles that
// scripts/dump_parity_check_titles.py ran through the real Python
// classify(), and diffs the labels. This is the strongest evidence the JS
// port is a faithful reimplementation of the trained model, not just "it
// passes its own hand-picked tests."
//
// Regenerate parity_check_data.json first if the model or dataset changed:
//   python scripts/dump_parity_check_titles.py
// Then run:
//   node browser-extension/tests/parity_check.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { classify } from "../classifier/classify.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(
  readFileSync(path.join(__dirname, "..", "classifier", "model.json"), "utf-8")
);
const pythonResults = JSON.parse(
  readFileSync(path.join(__dirname, "parity_check_data.json"), "utf-8")
);

let mismatches = 0;
for (const { title, label: pythonLabel } of pythonResults) {
  const jsLabel = classify(title, model);
  if (jsLabel !== pythonLabel) {
    mismatches++;
    console.log(`MISMATCH: ${JSON.stringify(title)}\n  python=${pythonLabel} js=${jsLabel}`);
  }
}

console.log(`\n${pythonResults.length - mismatches}/${pythonResults.length} labels matched.`);
if (mismatches > 0) {
  console.error(`${mismatches} mismatches found.`);
  process.exit(1);
} else {
  console.log("JS port matches the Python model exactly on this sample.");
}
