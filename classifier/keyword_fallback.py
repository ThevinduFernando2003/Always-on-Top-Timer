"""
Zero-dependency keyword heuristic for classifying window titles.

Used directly when no trained model is available, and as the fallback when
the trained model's confidence is below the threshold (see classify.py).
"""

from __future__ import annotations

EDUCATIONAL_KEYWORDS = (
    "coursera", "udemy", "edx", "khan academy", "khanacademy",
    "wikipedia", "stack overflow", "stackoverflow", "github",
    "leetcode", "geeksforgeeks", "hackerrank", "codewars",
    "tutorial", "lecture", "course", "documentation", "docs.",
    "textbook", "study", "learn", "exam", "quiz", "classroom",
    "moodle", "blackboard", "canvas", "brilliant.org", "duolingo",
    "mit ocw", "opencourseware", "scholar", "research", "arxiv",
    "w3schools", "mdn web", "freecodecamp", "codecademy",
    "chegg", "quizlet", "anki", "notion", "obsidian",
    "visual studio", "vs code", "pycharm", "intellij",
    "jupyter", "colab", "how to", "explained", "crash course",
    "lesson", "chapter", "homework", "assignment", "syllabus",
    "kaggle", "datacamp", "pluralsight", "linkedin learning",
    "skillshare", "the odin project", "exercism", "cs50",
    "wolfram alpha", "overleaf", "google scholar", "jstor",
    "sparknotes", "cliffsnotes", "grammarly", "google classroom",
    "zoom - class", "lecture notes", "revision", "past paper",
    "thesis", "dissertation", "problem set", "office hours",
)

ENTERTAINMENT_KEYWORDS = (
    "netflix", "disney+", "disney plus", "hulu", "prime video",
    "hbo max", "max -", "twitch", "tiktok", "instagram",
    "facebook", "reddit", "discord", "spotify", "steam",
    "epic games", "roblox", "minecraft", "fortnite",
    "youtube music", "youtube shorts", "shorts",
    "meme", "comedy", "funny", "gaming", "gameplay",
    "vlog", "reaction", "prank", "asmr", "music video",
    "trailer", "movie", "anime", "cartoon", "series",
    "twitter", "x.com", "snapchat", "pinterest",
    "crunchyroll", "hotstar", "youtube kids",
    "peacock", "paramount+", "apple tv+", "tubi", "pluto tv",
    "funimation", "clash of clans", "among us", "league of legends",
    "valorant", "genshin impact", "call of duty", "candy crush",
    "playstation network", "xbox live", "nintendo eshop",
    "9gag", "buzzfeed", "imgur", "giphy", "tumblr", "live now",
)

# Ambiguous hosts: classify by title keywords when present
VIDEO_HOSTS = ("youtube", "youtu.be", "vimeo")


def classify_keyword(window_title: str) -> str:
    """
    Classify active window title as educational, entertainment, or neutral
    using substring keyword counting only. No ML, no network access.

    Returns: 'educational' | 'entertainment' | 'neutral'
    """
    title = (window_title or "").strip().lower()
    if not title:
        return "neutral"

    if "always on top timer" in title or "focus timer" in title or title == "countdown timer":
        return "neutral"

    edu_hits = sum(1 for kw in EDUCATIONAL_KEYWORDS if kw in title)
    ent_hits = sum(1 for kw in ENTERTAINMENT_KEYWORDS if kw in title)

    is_video_host = any(h in title for h in VIDEO_HOSTS)

    if is_video_host:
        if edu_hits > 0 and edu_hits >= ent_hits:
            return "educational"
        if ent_hits > 0:
            return "entertainment"
        # Plain YouTube/Vimeo with genuinely no keyword signal either way:
        # previously defaulted to "entertainment" as a deliberate risk bias,
        # but that compounded with borderline-low model confidence to
        # mislabel real educational content (e.g. math/science lecture
        # titles with no recognized keyword) as entertainment. Neutral is
        # the more honest "we don't know" default -- the ML model is what
        # should be catching genuine entertainment content with no keyword
        # hit, not this fallback's guess.
        return "neutral"

    if edu_hits > ent_hits and edu_hits > 0:
        return "educational"
    if ent_hits > edu_hits and ent_hits > 0:
        return "entertainment"
    if edu_hits > 0 and ent_hits > 0:
        return "entertainment" if ent_hits >= edu_hits else "educational"

    return "neutral"
