# Always-On-Top Pro Timer

A lightweight always-on-top productivity timer with Pomodoro, stopwatch, camera presence checks, and **screen content monitoring** that flags entertainment vs educational windows during study time.

## Features

* **Always On Top** — stays above other apps
* **Three modes** — custom countdown, Pomodoro (25 / 5), stopwatch
* **Screen monitor** — reads the active window title and classifies educational vs entertainment content; alerts if entertainment is detected during Pomodoro work
* **Camera presence** — optional webcam face check during Pomodoro work
* **Sound alerts** — phase complete and focus nudges
* **Dark / light themes** — slate + teal visual theme

## Prerequisites

* Python 3.x
* Tkinter (usually bundled with Python)
* OpenCV for camera monitoring: `pip install -r requirements.txt`

## How to Run

```bash
pip install -r requirements.txt
python timer.py
```

### Pomodoro + monitoring

1. Open **Pomodoro**
2. Keep **Screen monitor** checked (and optionally **Camera presence**)
3. **Start** — 25 min focus begins
4. If the active window looks like entertainment (Netflix, TikTok, generic YouTube, etc.), an alert appears with remaining time and a nudge sound
5. Educational titles (Coursera, Khan Academy, tutorials, lectures, IDE/docs) are treated as OK
6. When 25 min ends, a sound plays and a 5 min break starts (monitors pause)

### How screen classification works

The monitor reads the **foreground window title** (Windows) and matches keywords:

| Educational examples | Entertainment examples |
|---|---|
| Coursera, Khan Academy, LeetCode, MDN, Stack Overflow, tutorials, lectures | Netflix, Twitch, TikTok, Reddit, Discord, YouTube Shorts / Music |
| YouTube titles with tutorial / lecture / explained / course | Plain YouTube titles without study signals |

This is heuristic (title-based), not full video understanding.

## Tests

```bash
python -m unittest test_timer.py -v
```
