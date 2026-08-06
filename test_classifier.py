"""
Tests for the classifier package: the zero-dependency keyword fallback, the
combined model+fallback runtime path, and an independent held-out set of
ambiguous titles that are NOT built from classifier/generate_dataset.py's
templates or site lists -- this is what actually proves the classifier
improved on plain substring counting, unlike a test built from the same
keyword lists it's checking.
"""

from __future__ import annotations

import csv
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from classifier import classify as classify_module
from classifier.keyword_fallback import classify_keyword
from classifier.preprocess import normalize_for_classification, strip_browser_suffix


class TestKeywordFallback(unittest.TestCase):
    """The zero-dependency heuristic must work with no ML installed."""

    def test_educational_sites(self):
        cases = [
            "Python Tutorial - W3Schools - Chrome",
            "Khan Academy | Free Online Courses - Firefox",
            "Coursera | Learn without limits",
            "Stack Overflow - How to reverse a linked list",
            "MDN Web Docs - Array.prototype.map()",
            "LeetCode - Two Sum",
            "CS50 Lecture 3 - Algorithms - YouTube",
            "freeCodeCamp.org - Learn JavaScript",
            "GitHub - microsoft/vscode",
            "Jupyter Notebook - Untitled",
        ]
        for title in cases:
            with self.subTest(title=title):
                self.assertEqual(classify_keyword(title), "educational")

    def test_entertainment_sites(self):
        cases = [
            "Netflix - Stranger Things",
            "Twitch - xQc playing Fortnite",
            "TikTok - Chrome",
            "Instagram - Chrome",
            "Reddit - r/memes",
            "Discord",
            "YouTube - Funny Cat Compilations",
            "YouTube Music",
            "YouTube Shorts",
            "Steam - Counter-Strike 2",
            "Prime Video - The Boys",
            "Comedy Night Live - YouTube",
        ]
        for title in cases:
            with self.subTest(title=title):
                self.assertEqual(classify_keyword(title), "entertainment")

    def test_neutral_and_own_app(self):
        self.assertEqual(classify_keyword(""), "neutral")
        self.assertEqual(classify_keyword("Notepad"), "neutral")
        self.assertEqual(classify_keyword("File Explorer"), "neutral")


class TestRuntimeClassify(unittest.TestCase):
    """The combined model + keyword-fallback path used by the app."""

    def test_empty_and_own_window_are_neutral(self):
        self.assertEqual(classify_module.classify(""), "neutral")
        self.assertEqual(classify_module.classify("Always On Top Timer"), "neutral")

    def test_falls_back_to_keyword_when_model_unavailable(self):
        with patch.object(classify_module, "_load_model", return_value=None):
            self.assertEqual(
                classify_module.classify("Netflix - Stranger Things"), "entertainment"
            )
            self.assertEqual(
                classify_module.classify("Khan Academy | Algebra"), "educational"
            )

    def test_corrupt_model_file_falls_back_without_raising(self):
        # A corrupt/unreadable model file must be caught inside _load_model
        # itself, so classify() still returns a valid label.
        with tempfile.TemporaryDirectory() as tmp:
            bad_model_path = Path(tmp) / "model.joblib"
            bad_model_path.write_text("not a real model", encoding="utf-8")
            with patch.object(classify_module, "MODEL_PATH", bad_model_path), \
                 patch.object(classify_module, "_model_load_attempted", False), \
                 patch.object(classify_module, "_model", None):
                result = classify_module.classify("Netflix - Show")
                self.assertIn(result, ("educational", "entertainment", "neutral"))


class TestFeedbackLogging(unittest.TestCase):
    def test_log_feedback_writes_header_and_row(self):
        with tempfile.TemporaryDirectory() as tmp:
            feedback_path = Path(tmp) / "user_feedback.csv"
            with patch.object(classify_module, "FEEDBACK_CSV", feedback_path):
                classify_module.log_feedback("Time Series Lecture - Coursera", "educational")

            with open(feedback_path, newline="", encoding="utf-8") as f:
                rows = list(csv.reader(f))
            self.assertEqual(rows[0], ["title", "label"])
            self.assertEqual(rows[1], ["Time Series Lecture - Coursera", "educational"])

    def test_log_feedback_appends_without_duplicating_header(self):
        with tempfile.TemporaryDirectory() as tmp:
            feedback_path = Path(tmp) / "user_feedback.csv"
            with patch.object(classify_module, "FEEDBACK_CSV", feedback_path):
                classify_module.log_feedback("Title A", "educational")
                classify_module.log_feedback("Title B", "neutral")

            with open(feedback_path, newline="", encoding="utf-8") as f:
                rows = list(csv.reader(f))
            self.assertEqual(len(rows), 3)
            self.assertEqual(rows[0], ["title", "label"])

    def test_log_feedback_rejects_invalid_label(self):
        with self.assertRaises(ValueError):
            classify_module.log_feedback("Some title", "not_a_real_label")


class TestIndependentEdgeCases(unittest.TestCase):
    """
    Held-out ambiguous titles, hand-labeled, NOT taken from
    classifier/generate_dataset.py's templates/site lists or its own
    HARD_CASES. This is the test that actually demonstrates improvement
    over plain substring counting (e.g. "series" inside "Time Series").
    Runs against the real shipped classify() (model when available, else
    keyword fallback) -- whichever path the app actually uses.
    """

    CASES = [
        ("Time Series Analysis - Wikipedia", "educational"),
        ("Better Call Saul - Full Series - Netflix", "entertainment"),
        ("Discord - CS50 Study Group", "educational"),
        ("Discord - Friday Night Gaming Session", "entertainment"),
        ("YouTube - Lecture: Quantum Mechanics Basics", "educational"),
        ("YouTube - Try Not To Laugh Challenge", "entertainment"),
        ("Zoom - Guest Lecture: AI Ethics", "educational"),
        ("Reddit - r/MachineLearning research discussion", "educational"),
        ("Reddit - r/gaming clips", "entertainment"),
        ("Twitch - Live Python Coding Tutorial", "educational"),
        ("Twitch - Watching Valorant Ranked", "entertainment"),
        ("Notion - Thesis Outline", "educational"),
        ("TikTok - Chemistry Experiment Explained", "educational"),
        ("Spotify - Today's Top Hits", "entertainment"),
    ]

    def test_edge_cases_classified_correctly(self):
        failures = []
        for title, expected in self.CASES:
            actual = classify_module.classify(title)
            if actual != expected:
                failures.append(f"{title!r}: expected {expected}, got {actual}")
        self.assertEqual(failures, [], "Misclassified edge cases:\n" + "\n".join(failures))


class TestBrowserSuffixPreprocessing(unittest.TestCase):
    def test_strips_known_browser_suffixes(self):
        self.assertEqual(
            strip_browser_suffix("Triple Integral | Integral Calculus - Google Chrome"),
            "Triple Integral | Integral Calculus",
        )
        self.assertEqual(
            strip_browser_suffix("Some Page - Mozilla Firefox"), "Some Page"
        )
        self.assertEqual(strip_browser_suffix("Some Page - Edge"), "Some Page")
        self.assertEqual(strip_browser_suffix("Some Page | Safari"), "Some Page")

    def test_leaves_content_site_names_alone(self):
        # Only browser chrome is stripped -- YouTube/Netflix/Coursera etc.
        # are real content signal and must be preserved.
        self.assertEqual(
            strip_browser_suffix("Triple Integral - YouTube"), "Triple Integral - YouTube"
        )
        self.assertEqual(
            strip_browser_suffix("Stranger Things - Netflix"), "Stranger Things - Netflix"
        )

    def test_normalize_handles_empty_and_none(self):
        self.assertEqual(normalize_for_classification(""), "")
        self.assertEqual(normalize_for_classification(None), "")


class TestReportedBugRegressions(unittest.TestCase):
    """
    Permanent regression coverage for a real user-reported bug: math/science
    lecture titles on YouTube were misclassified as entertainment. Root
    cause was data scarcity, not a code defect -- "youtube" was a rare,
    noisy token in training (biasing its learned weight toward
    entertainment) and "triple"/"integral" didn't exist in the vocabulary
    at all. Fixed via classifier/preprocess.py + a much larger, more
    balanced dataset (see classifier/generate_dataset.py and
    INTERNAL_ARCHITECTURE.md). These titles are close variants of the
    reported one, not the literal training rows, so this also checks
    generalization rather than memorization.
    """

    CASES = [
        ("Triple Integral | Integral Calculus - YouTube", "educational"),
        ("Triple Integral | Integral Calculus", "educational"),
        ("Triple Integral | Integral Calculus - Google Chrome", "educational"),
        ("Surface Integrals in Vector Fields - YouTube", "educational"),
        ("Laplace Transform Examples - YouTube", "educational"),
        ("Quantum Field Theory Lecture 3 - YouTube", "educational"),
        ("GitHub - microsoft/vscode", "educational"),
        # Genuine unlabeled entertainment must still be caught -- the fix
        # must not have overcorrected into never flagging entertainment.
        ("MrBeast $1,000,000 Challenge - YouTube", "entertainment"),
        ("Funny Fails Compilation 2024 - YouTube", "entertainment"),
    ]

    def test_regression_cases_classified_correctly(self):
        failures = []
        for title, expected in self.CASES:
            actual = classify_module.classify(title)
            if actual != expected:
                failures.append(f"{title!r}: expected {expected}, got {actual}")
        self.assertEqual(failures, [], "Regressed:\n" + "\n".join(failures))


if __name__ == "__main__":
    unittest.main(verbosity=2)
