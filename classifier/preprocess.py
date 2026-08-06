"""
Shared text normalization for the classifier, applied identically at
training time (train_classifier.py) and inference time (classify.py) so the
two never drift apart.

Strips a trailing browser-chrome suffix (" - Google Chrome", "- Firefox",
etc.) -- pure window-title noise that carries no content signal and dilutes
the TF-IDF weight of the words that actually matter. Site names that are
real content signal (Netflix, Coursera, YouTube, ...) are deliberately left
in place; only the browser name is noise here.
"""

from __future__ import annotations

import re

_BROWSER_SUFFIX_RE = re.compile(
    r"\s*[-|—]\s*(google chrome|mozilla firefox|microsoft edge|chrome|firefox|edge|safari|brave)\s*$",
    re.IGNORECASE,
)


def strip_browser_suffix(title: str) -> str:
    """Remove a trailing ' - <browser name>' suffix, if present."""
    if not title:
        return title
    return _BROWSER_SUFFIX_RE.sub("", title).strip()


def normalize_for_classification(title: str) -> str:
    return strip_browser_suffix((title or "").strip())
