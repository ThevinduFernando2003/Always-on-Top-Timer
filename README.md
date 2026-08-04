# Always-On-Top Timer

A free, cross-platform productivity timer that stays on top of your other apps. Includes a custom countdown, **Pomodoro (25 min work / 5 min break)**, stopwatch, optional camera presence checks, and **screen monitoring** that nudges you when entertainment content is detected during study time.

**Repository:** https://github.com/ThevinduFernando2003/Always-on-Top-Timer

> New here? Read **[HOW_TO_RUN.md](HOW_TO_RUN.md)** for a full beginner-friendly walkthrough.

---

## Quick start (any OS)

### Windows

1. Download or clone this repo
2. Double-click **`run.bat`**
3. Wait for the first-time setup, then use the timer

### macOS / Linux

```bash
chmod +x run.sh
./run.sh
```

### Manual

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python timer.py
```

---

## Features

* **Always on top** — stays visible over browsers, IDEs, and games
* **Three modes** — custom countdown, Pomodoro (25 / 5), stopwatch
* **Screen monitor** — classifies the active window as educational vs entertainment and alerts during Pomodoro work
* **Camera presence** — optional webcam face check during focus time
* **Sound alerts** — when a phase ends and when you drift off-task
* **Dark / light themes** — slate + teal UI
* **One-click launchers** — `run.bat` (Windows) and `run.sh` (macOS/Linux)

---

## Requirements

| Need | Notes |
|---|---|
| Python 3.9+ | https://www.python.org/downloads/ |
| Tkinter | Bundled with most Python installs; on Linux: `sudo apt install python3-tk` |
| OpenCV | Installed automatically from `requirements.txt` (camera feature) |
| Internet (first run) | To download packages into `.venv` |

---

## Using Pomodoro + monitoring

1. Open **Pomodoro**
2. Keep **Screen monitor** checked (and optionally **Camera presence**)
3. Click **Start**
4. Entertainment windows (Netflix, TikTok, casual YouTube, etc.) trigger an alert with remaining time
5. Educational windows (Coursera, Khan Academy, tutorials, lectures, docs) are treated as OK
6. When 25 minutes end, a sound plays and a 5-minute break starts (monitors pause)

Screen classification uses the **active window title** (heuristics, not full video AI).

| Educational examples | Entertainment examples |
|---|---|
| Coursera, Khan Academy, LeetCode, MDN, Stack Overflow, tutorials, lectures | Netflix, Twitch, TikTok, Reddit, Discord, YouTube Shorts / Music |
| YouTube titles with tutorial / lecture / explained / course | Plain YouTube titles without study signals |

---

## Platform notes

* **Windows:** full support for screen titles + camera
* **macOS:** screen titles via System Events; camera via OpenCV
* **Linux:** install `python3-tk`; for screen titles install `xdotool` (`sudo apt install xdotool`)

---

## Tests

```bash
python -m unittest test_timer.py -v
```

---

## Project files

| File | Purpose |
|---|---|
| `timer.py` | Main application |
| `run.bat` | Windows one-click launcher |
| `run.sh` | macOS / Linux launcher |
| `requirements.txt` | Python dependencies |
| `HOW_TO_RUN.md` | Detailed open & run guide for any user |
| `test_timer.py` | Automated tests |

---

## Contributing / sharing

This project is meant to be usable by anyone:

1. Make sure the GitHub repo is **public**
2. Share the repo URL or a ZIP download
3. Point people to [HOW_TO_RUN.md](HOW_TO_RUN.md)

```bash
git clone https://github.com/ThevinduFernando2003/Always-on-Top-Timer.git
cd Always-on-Top-Timer
```

---

## License

Use freely for personal study and productivity. Contributions welcome via pull requests.
