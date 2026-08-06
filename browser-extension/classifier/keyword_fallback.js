// Zero-dependency keyword heuristic for classifying tab titles.
//
// Direct port of classifier/keyword_fallback.py -- same keyword banks, same
// tie-break logic, kept in sync by hand (see classify.test.mjs, which
// mirrors test_classifier.py's cases). Used directly when no trained model
// is available, and as the fallback when the trained model's confidence is
// below the threshold (see classify.js).

export const EDUCATIONAL_KEYWORDS = [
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
];

export const ENTERTAINMENT_KEYWORDS = [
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
];

// Ambiguous hosts: classify by title keywords when present.
export const VIDEO_HOSTS = ["youtube", "youtu.be", "vimeo"];

/**
 * Classify a tab title as 'educational' | 'entertainment' | 'neutral' using
 * substring keyword counting only. No ML, no network access.
 * @param {string} windowTitle
 * @returns {"educational"|"entertainment"|"neutral"}
 */
export function classifyKeyword(windowTitle) {
  const title = (windowTitle || "").trim().toLowerCase();
  if (!title) return "neutral";

  if (
    title.includes("always on top timer") ||
    title.includes("focus timer") ||
    title === "countdown timer"
  ) {
    return "neutral";
  }

  const eduHits = EDUCATIONAL_KEYWORDS.reduce((n, kw) => n + (title.includes(kw) ? 1 : 0), 0);
  const entHits = ENTERTAINMENT_KEYWORDS.reduce((n, kw) => n + (title.includes(kw) ? 1 : 0), 0);

  const isVideoHost = VIDEO_HOSTS.some((h) => title.includes(h));

  if (isVideoHost) {
    if (eduHits > 0 && eduHits >= entHits) return "educational";
    if (entHits > 0) return "entertainment";
    // See classifier/keyword_fallback.py for why this is "neutral" and not
    // "entertainment" -- a deliberate risk-bias default that used to
    // compound with borderline model confidence to mislabel real
    // educational content.
    return "neutral";
  }

  if (eduHits > entHits && eduHits > 0) return "educational";
  if (entHits > eduHits && entHits > 0) return "entertainment";
  if (eduHits > 0 && entHits > 0) return entHits >= eduHits ? "entertainment" : "educational";

  return "neutral";
}
