"""
Generates classifier/data/seed_dataset.csv: a labeled dataset of realistic
window/tab titles for training the educational/entertainment/neutral
classifier.

No network access is used or needed — titles are built by combining curated
site/app name lists with realistic browser-title templates (how Chrome,
Firefox, and Edge actually format tabs), plus a set of hand-labeled
hard/ambiguous rows. Run this script once to (re)produce the CSV; it's
deterministic (fixed random seed) so re-running without changing the source
lists reproduces the same file.

Usage:
    python -m classifier.generate_dataset
"""

from __future__ import annotations

import csv
import random
from pathlib import Path

RANDOM_SEED = 42
OUT_PATH = Path(__file__).parent / "data" / "seed_dataset.csv"

# --------------------------------------------------------------------------
# Site / app names per class
# --------------------------------------------------------------------------

EDU_SITES = [
    "Coursera", "Udemy", "edX", "Khan Academy", "MIT OpenCourseWare", "freeCodeCamp",
    "Codecademy", "LeetCode", "HackerRank", "GeeksforGeeks", "Stack Overflow", "GitHub",
    "MDN Web Docs", "W3Schools", "Brilliant", "Duolingo", "Quizlet", "Anki", "Notion",
    "Jupyter Notebook", "Google Colab", "Overleaf", "Wolfram Alpha", "arXiv",
    "Google Scholar", "JSTOR", "Chegg Study", "Blackboard", "Canvas", "Moodle",
    "Google Classroom", "DataCamp", "Kaggle", "Codewars", "Exercism", "The Odin Project",
    "CS50", "3Blue1Brown", "Crash Course", "TED-Ed", "PBS Space Time", "Pluralsight",
    "LinkedIn Learning", "Skillshare", "SparkNotes", "CliffsNotes", "docs.python.org",
    "developer.mozilla.org", "Stanford Online", "Harvard Online Learning",
    "Wikipedia", "Investopedia", "Britannica", "ResearchGate", "SlideShare",
    "Rosetta Stone", "Memrise", "Grammarly", "DeepL Translate",
    "Google Docs", "Microsoft OneNote", "Evernote", "Obsidian", "RemNote",
    "Numberphile", "Veritasium", "MIT xPro", "Udacity", "Treehouse", "Educative.io",
    "Real Python", "Interview Cake", "AlgoExpert", "Project Euler", "Zoom - Class",
    # YouTube hosts both educational and entertainment content -- included on
    # both site lists (see ENT_SITES too) so the model learns the site name
    # itself is a weak/neutral signal, not an entertainment-coded one.
    "YouTube",
]

EDU_PAGES = [
    "Introduction to Algorithms", "Linear Algebra Lecture 4", "Python Tutorial for Beginners",
    "Chapter 7: Thermodynamics", "Midterm Study Guide", "Data Structures Crash Course",
    "How Neural Networks Work - Explained", "Organic Chemistry Lecture Notes",
    "Calculus II - Problem Set 3", "World History: The Renaissance",
    "SQL Joins Explained", "Two Sum - Easy", "React Hooks Documentation",
    "Machine Learning Specialization", "Statistics 101 Quiz", "Essay Writing Guide",
    "Spanish Vocabulary Practice", "Cell Biology Notes", "Microeconomics Homework",
    "JavaScript Array Methods", "Time Series Analysis Lecture", "Discrete Math Assignment",
    "Operating Systems Chapter 3", "Thesis Draft - Chapter 2", "Physics: Newton's Laws",
    "Database Normalization Tutorial", "Git and GitHub Basics", "Docker for Beginners",
    "CS50x Week 5 Lecture", "Grammar Rules Explained", "Revision Notes: World War II",
    "Exam Prep: Cardiovascular System", "Homework 4 Solutions", "Syllabus Fall 2025",
    "Research Paper Draft", "Literature Review: Climate Change", "Past Paper 2019",
    "Office Hours Notes", "Dissertation Chapter 3", "Coding Interview Practice",
    "Study Group Notes",
    # STEM vocabulary -- calculus/physics/chemistry/CS/econ terms that need
    # to actually exist in the training vocabulary (previously "triple" and
    # "integral" appeared in zero training rows, so the model had no signal
    # for them at all and defaulted to whatever else was in the title).
    "Triple Integral Explained", "Double Integral Practice Problems",
    "Partial Derivatives Tutorial", "Vector Calculus: Gradient and Divergence",
    "Curl of a Vector Field", "Eigenvalues and Eigenvectors Explained",
    "Taylor Series Expansion", "Fourier Transform Basics", "Limits and Continuity",
    "Chain Rule Practice Problems", "Related Rates Word Problems",
    "Integration by Parts Tutorial", "U-Substitution Explained",
    "Multivariable Calculus Lecture", "Differential Equations Introduction",
    "Kinematics: Projectile Motion", "Electromagnetism: Maxwell's Equations",
    "Quantum Entanglement Explained", "Thermodynamic Entropy Lecture",
    "Stoichiometry Practice Problems", "Molarity and Molality Explained",
    "Redox Reactions Tutorial", "Organic Synthesis Mechanisms",
    "Big-O Notation Explained", "Recursion Tutorial for Beginners",
    "Dynamic Programming Practice", "Binary Search Trees Explained",
    "Hash Tables and Hash Maps", "Graph Theory: Shortest Path Algorithms",
    "Number Theory: Prime Factorization", "Probability Theory Lecture",
    "Supply and Demand Explained", "Opportunity Cost Tutorial",
    "GDP and Economic Growth Lecture", "Linear Regression Explained",
    "Matrix Multiplication Tutorial", "Complex Numbers Introduction",
    "Trigonometric Identities Explained", "Series Convergence Tests",
    "Surface Integrals Explained", "Line Integrals Tutorial",
    "Green's Theorem and Stokes' Theorem", "Divergence Theorem Practice",
]

ENT_SITES = [
    "Netflix", "Disney+", "Hulu", "Prime Video", "HBO Max", "Twitch", "TikTok",
    "Instagram", "Facebook", "Reddit", "Discord", "Spotify", "Steam", "Epic Games",
    "Roblox", "Minecraft", "Fortnite", "Crunchyroll", "Hotstar", "Snapchat", "Pinterest",
    "Peacock", "Paramount+", "Apple TV+", "Tubi", "Pluto TV", "Funimation",
    "PlayStation Network", "Xbox Live", "Nintendo eShop", "9GAG", "BuzzFeed", "Imgur",
    "Tumblr", "Twitter", "X", "League of Legends", "Valorant", "Genshin Impact",
    "Call of Duty", "Candy Crush", "Among Us", "Clash of Clans", "ESPN", "DAZN",
    "WWE Network", "IGN", "YouTube Gaming", "YouTube Shorts", "YouTube Music",
    "SoundCloud", "Vimeo", "MyAnimeList",
    # See the matching comment on EDU_SITES -- YouTube is deliberately on
    # both lists.
    "YouTube",
]

ENT_PAGES = [
    "Stranger Things Season 4", "Live Now: Ranked Gameplay", "Funny Cats Compilation #12",
    "The Office Series Marathon", "New Music Video Drop", "Season 2 Episode 4",
    "xQc Playing Fortnite", "Meme Compilation 2024", "Gameplay Highlights",
    "Comedy Night Live", "Anime Episode 12", "Trailer: New Movie 2024",
    "Prank War Vlog", "ASMR Relaxing Sounds", "ASMR Eating Show", "Reaction Video",
    "Top 10 Fails", "Gaming Montage", "Livestream: Just Chatting", "Cartoon Marathon",
    "Weekend Vlog", "Unboxing Haul", "r/funny Top Posts", "DMs from Friends",
    "Story - Friends Group Chat", "Voice Call - Gaming Squad", "New Episode Drop",
    "Season Finale Recap", "Highlight Reel", "Late Night Talk Show Clips",
    "Music Playlist - Chill Vibes", "Watch Party", "Fan Theories Discussion",
    # Generic creator/challenge-style content -- often has no obvious
    # "entertainment" keyword (no mention of gaming/comedy/movie/etc.), so
    # the model needs its own signal for this pattern rather than relying
    # on the keyword fallback to catch it.
    "$1,000,000 Challenge", "Extreme 24 Hour Challenge", "Try Not To Laugh Challenge",
    "I Spent 100 Hours In A Box", "World's Largest Candy Challenge",
    "Giant Vending Machine Challenge", "Last To Leave Wins $10,000",
    "Surviving 24 Hours Challenge", "Best Friend Vs Bestie Challenge",
    "I Bought Every Item In The Store", "Extreme Hide and Seek Challenge",
]

NEUTRAL_APPS = [
    "File Explorer", "Finder", "Notepad", "TextEdit", "Calculator", "Windows Settings",
    "System Preferences", "Terminal", "Command Prompt", "PowerShell", "Task Manager",
    "Microsoft Word", "Microsoft Excel", "Microsoft PowerPoint", "Microsoft Outlook",
    "Gmail", "Google Calendar", "Google Maps", "Weather", "Amazon", "eBay",
    "Slack", "Microsoft Teams", "Zoom Meeting", "Skype", "WhatsApp Web", "Banking App",
    "News", "The Weather Channel", "Photos", "Preview", "Adobe Acrobat Reader",
    "Control Panel", "Disk Utility", "Activity Monitor", "Downloads", "Settings",
]

NEUTRAL_PAGES = [
    "Untitled Document", "New Tab", "Inbox (12)", "Order Confirmation",
    "Weekly Schedule", "Meeting at 3 PM", "Grocery List", "Flight Booking Confirmation",
    "Team Standup", "Project Budget.xlsx", "Photo Album - Vacation 2023",
    "System Information", "Untitled - Notepad", "Recycle Bin", "Downloads Folder",
    "Invoice #4521", "Doctor's Appointment", "Package Tracking", "Home",
]

# --------------------------------------------------------------------------
# Title templates -- how browsers/OSes actually format window/tab titles
# --------------------------------------------------------------------------

TEMPLATES_PAGE_SITE = [
    "{page} - {site} - Google Chrome",
    "{page} - {site} - Mozilla Firefox",
    "{page} - {site} - Microsoft Edge",
    "{page} | {site}",
    "{site} | {page}",
    "{site}: {page}",
    "{page} — {site}",
    "{page} - {site}",
    "{site} - {page} - Chrome",
]

TEMPLATES_SITE_ONLY = [
    "{site} - Google Chrome",
    "{site} - Mozilla Firefox",
    "{site}",
    "{site} | Home",
]

# --------------------------------------------------------------------------
# Deliberately hard / ambiguous hand-labeled rows (spec-required)
# --------------------------------------------------------------------------

HARD_CASES = [
    ("Time Series Analysis Lecture - Coursera - Google Chrome", "educational"),
    ("Time Series Forecasting Tutorial - YouTube", "educational"),
    ("The Office Series Marathon - Netflix", "entertainment"),
    ("Comedy Series Awards - IMDb", "entertainment"),
    ("Discord - Study Group Voice Call", "educational"),
    ("Discord - Gaming Squad Voice Call", "entertainment"),
    ("Zoom Meeting - CS 101 Office Hours", "educational"),
    ("Zoom Meeting - Family Catch Up", "neutral"),
    ("Learn to Play Guitar - YouTube", "educational"),
    ("Guitar Hero Live - Twitch", "entertainment"),
    ("Documentary: The History of Rome - Netflix", "educational"),
    ("Stand-up Comedy Special - Netflix", "entertainment"),
    ("Crash Course Statistics - YouTube", "educational"),
    ("Crash Bandicoot Speedrun - Twitch", "entertainment"),
    ("Khan Academy - Personal Finance", "educational"),
    ("Personal Finance App - Banking", "neutral"),
    ("Reddit - r/AskHistorians", "educational"),
    ("Reddit - r/funny", "entertainment"),
    # "Reddit" is otherwise strongly entertainment-coded in training (many
    # generated Reddit+entertainment-page combos, only a couple educational
    # counter-examples) -- add more educational subreddit variety so the
    # model doesn't learn "reddit" itself as an entertainment signal.
    ("Reddit - r/AskScience discussion thread", "educational"),
    ("Reddit - r/explainlikeimfive", "educational"),
    ("Reddit - r/Python programming help", "educational"),
    ("Reddit - r/dataisbeautiful", "educational"),
    ("Reddit - r/compsci research paper thread", "educational"),
    ("Reddit - r/artificial discussion", "educational"),
    ("Reddit - r/HomeworkHelp calculus question", "educational"),
    ("LinkedIn Learning - Excel for Data Analysis", "educational"),
    ("Excel - Q3 Budget.xlsx", "neutral"),
    ("How Video Games Are Made - YouTube Documentary", "educational"),
    ("Minecraft Let's Play Episode 20", "entertainment"),
    ("Duolingo - Spanish Streak Day 40", "educational"),
    ("Spotify - Study Focus Playlist", "neutral"),
    ("Spotify - Top Hits 2024", "entertainment"),
    ("News - Breaking: Election Results", "neutral"),
    ("News Bloopers Compilation - YouTube", "entertainment"),
    ("MIT OpenCourseWare - 6.006 Lecture 12", "educational"),
    ("Steam - Educational Games Sale", "entertainment"),
    ("Google Docs - Meeting Notes", "neutral"),
    ("Twitch - Live Coding Session", "educational"),
    ("Twitch - Study With Me Stream", "educational"),
    ("Twitch - Coding Livestream: Building a Web App", "educational"),
    ("Twitch - Software Engineering Interview Prep Stream", "educational"),
    # Reported bug: math/science lecture content on YouTube was misclassified
    # as entertainment because "youtube" was a rare, noisy token in training
    # (see INTERNAL_ARCHITECTURE.md). These teach the model that a math/
    # science title suffixed with "- YouTube" is still educational.
    ("Triple Integral | Integral Calculus - YouTube", "educational"),
    ("Triple Integral | Integral Calculus", "educational"),
    ("Double Integral in Polar Coordinates - YouTube", "educational"),
    ("Partial Derivatives Explained - YouTube", "educational"),
    ("Vector Calculus Lecture 5 - YouTube", "educational"),
    ("Organic Chemistry Reaction Mechanisms - YouTube", "educational"),
    ("Newtonian Mechanics: Projectile Motion - YouTube", "educational"),
    ("Linear Algebra: Eigenvalues Explained - YouTube", "educational"),
    ("online.uom.lk - Calculus Lecture Recording", "educational"),
    ("MOOC Platform - Discrete Mathematics Module 3", "educational"),
    # GitHub / "Microsoft" disambiguation -- the site name alone shouldn't
    # force a label; a personal non-code repo isn't automatically educational
    # just because it's hosted on GitHub.
    ("GitHub - my-vacation-photos-backup", "neutral"),
    ("GitHub - microsoft/vscode", "educational"),
    ("GitHub - dotfiles-personal-config", "neutral"),
    ("GitHub - my-random-notes-repo", "neutral"),
    ("GitHub - family-recipe-collection", "neutral"),
    ("GitHub - wedding-invitation-site", "neutral"),
]

TEMPLATES = TEMPLATES_PAGE_SITE + TEMPLATES_SITE_ONLY


def _build_rows(rng: random.Random, sites, pages, label, target_count) -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    seen = set()
    attempts = 0
    max_attempts = target_count * 20
    while len(rows) < target_count and attempts < max_attempts:
        attempts += 1
        site = rng.choice(sites)
        template = rng.choice(TEMPLATES)
        if "{page}" in template:
            if not pages:
                continue
            page = rng.choice(pages)
            title = template.format(page=page, site=site)
        else:
            title = template.format(site=site)
        title = title.strip()
        if not title or title in seen:
            continue
        seen.add(title)
        rows.append((title, label))
    return rows


def generate() -> list[tuple[str, str]]:
    rng = random.Random(RANDOM_SEED)

    rows: list[tuple[str, str]] = []
    rows += _build_rows(rng, EDU_SITES, EDU_PAGES, "educational", 750)
    rows += _build_rows(rng, ENT_SITES, ENT_PAGES, "entertainment", 700)
    rows += _build_rows(rng, NEUTRAL_APPS, NEUTRAL_PAGES, "neutral", 400)
    rows += HARD_CASES

    rng.shuffle(rows)
    return rows


def main() -> None:
    rows = generate()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["title", "label"])
        writer.writerows(rows)

    counts: dict[str, int] = {}
    for _, label in rows:
        counts[label] = counts.get(label, 0) + 1
    print(f"Wrote {len(rows)} rows to {OUT_PATH}")
    for label, count in sorted(counts.items()):
        print(f"  {label}: {count}")


if __name__ == "__main__":
    main()
