// Tests for the JS classifier port. Mirrors the case lists in
// test_classifier.py's TestIndependentEdgeCases and TestReportedBugRegressions
// so both implementations are held to the same bar. Run with:
//   node --test browser-extension/tests/classify.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { classify } from "../classifier/classify.js";
import { classifyKeyword } from "../classifier/keyword_fallback.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(
  readFileSync(path.join(__dirname, "..", "classifier", "model.json"), "utf-8")
);

test("keyword fallback: educational sites", () => {
  const cases = [
    "Python Tutorial - W3Schools - Chrome",
    "Khan Academy | Free Online Courses - Firefox",
    "Coursera | Learn without limits",
    "Stack Overflow - How to reverse a linked list",
    "LeetCode - Two Sum",
  ];
  for (const title of cases) {
    assert.equal(classifyKeyword(title), "educational", title);
  }
});

test("keyword fallback: entertainment sites", () => {
  const cases = ["Netflix - Stranger Things", "Twitch - xQc playing Fortnite", "Discord"];
  for (const title of cases) {
    assert.equal(classifyKeyword(title), "entertainment", title);
  }
});

test("keyword fallback: neutral and own window", () => {
  assert.equal(classifyKeyword(""), "neutral");
  assert.equal(classifyKeyword("Notepad"), "neutral");
});

test("classify: empty and own-window titles are neutral", () => {
  assert.equal(classify("", model), "neutral");
  assert.equal(classify("Always On Top Timer", model), "neutral");
});

test("classify: falls back to keyword heuristic without a model", () => {
  assert.equal(classify("Netflix - Stranger Things", null), "entertainment");
  assert.equal(classify("Khan Academy | Algebra", null), "educational");
});

// Mirrors TestIndependentEdgeCases.CASES in test_classifier.py.
test("independent edge cases classified correctly", () => {
  const cases = [
    ["Time Series Analysis - Wikipedia", "educational"],
    ["Better Call Saul - Full Series - Netflix", "entertainment"],
    ["Discord - CS50 Study Group", "educational"],
    ["Discord - Friday Night Gaming Session", "entertainment"],
    ["YouTube - Lecture: Quantum Mechanics Basics", "educational"],
    ["YouTube - Try Not To Laugh Challenge", "entertainment"],
    ["Zoom - Guest Lecture: AI Ethics", "educational"],
    ["Reddit - r/MachineLearning research discussion", "educational"],
    ["Reddit - r/gaming clips", "entertainment"],
    ["Twitch - Live Python Coding Tutorial", "educational"],
    ["Twitch - Watching Valorant Ranked", "entertainment"],
    ["Notion - Thesis Outline", "educational"],
    ["TikTok - Chemistry Experiment Explained", "educational"],
    ["Spotify - Today's Top Hits", "entertainment"],
  ];
  const failures = [];
  for (const [title, expected] of cases) {
    const actual = classify(title, model);
    if (actual !== expected) failures.push(`${title}: expected ${expected}, got ${actual}`);
  }
  assert.deepEqual(failures, []);
});

// Mirrors TestReportedBugRegressions.CASES in test_classifier.py. One case
// is intentionally NOT mirrored here: "... - Google Chrome" -- the Python
// version strips that suffix via classifier/preprocess.py because desktop
// OS window titles include it, but real browser tab titles (what this
// extension actually reads via chrome.tabs) never have a trailing browser
// name, so there's nothing to strip and no equivalent case to test.
test("reported bug regressions: math/science YouTube content is educational", () => {
  const cases = [
    ["Triple Integral | Integral Calculus - YouTube", "educational"],
    ["Triple Integral | Integral Calculus", "educational"],
    ["Surface Integrals in Vector Fields - YouTube", "educational"],
    ["Laplace Transform Examples - YouTube", "educational"],
    ["Quantum Field Theory Lecture 3 - YouTube", "educational"],
    ["GitHub - microsoft/vscode", "educational"],
    ["MrBeast $1,000,000 Challenge - YouTube", "entertainment"],
    ["Funny Fails Compilation 2024 - YouTube", "entertainment"],
  ];
  const failures = [];
  for (const [title, expected] of cases) {
    const actual = classify(title, model);
    if (actual !== expected) failures.push(`${title}: expected ${expected}, got ${actual}`);
  }
  assert.deepEqual(failures, []);
});
