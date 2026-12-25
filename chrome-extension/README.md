# Focus Timer: Chrome extension

The browser version of Always-on-Top Timer: **Pomodoro, countdown and stopwatch**, a timer that **floats on top of every window**, and **clear website categories** so you always know whether you're studying, working or drifting.

<p align="center">
  <img src="docs/screenshots/dashboard.png" width="640" alt="Focus Timer dashboard: Pomodoro timer and today's time by category">
</p>
<p align="center">
  <img src="docs/screenshots/popup.png" width="240" alt="Focus Timer popup with the current site's category and the timer">
  <img src="docs/screenshots/blocked.png" width="360" alt="Block page shown for a not-suitable site during a focus round">
</p>

## Features
- **Every site gets a category**, with the reason shown:
  📚 Educational · 🔬 Research · 💼 Work & Productivity · 📰 News · 💬 Social Media · 🎬 Entertainment · 🛒 Shopping · ⛔ Not Suitable (adult, gambling, piracy) · 🌐 Other
- **Mixed sites are judged page by page.** A YouTube chemistry lecture is Educational, a music video is Entertainment, and a Google search for "python tutorial" is Educational. This uses the same trained classifier as the desktop app (`classifier/model.joblib`), running in the browser.
- **Focus rules.** During a Pomodoro focus round, distracting sites remind you and not-suitable sites are blocked. Each category can be set to *Allow*, *Remind me* or *Block*. Breaks are free time.
- **Float on top.** A small timer window that stays above all apps, using Chrome's Document Picture-in-Picture.
- **Dashboard.** Today's time per category with a focus score, all open tabs grouped by category (close all distracting tabs in one click), the last 7 days, and settings.
- **Learns from you.** Change a site's category once (or a single YouTube video's) and it remembers.
- Toolbar badge with minutes left, notifications and sounds when a phase ends. Shortcut **Alt+Shift+F**.

<p align="center">
  <img src="docs/screenshots/tabs.png" width="640" alt="Open tabs grouped by category, each with the reason for its category">
  <br><sub>Open tabs grouped by category, with the reason for each.</sub>
</p>

## Privacy
No data leaves your computer. There are no host permissions or content scripts, so it cannot read page content. It sees only tab addresses and titles (`tabs`), and its Content Security Policy blocks network requests. Browsing time is stored in `chrome.storage.local` on your device.

## Install
1. Download `focus-timer-x.y.z.zip` from the repo's Actions artifacts or Releases, or clone the repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `chrome-extension` folder.

## How classification works (`lib/classify.js`)
1. Your own corrections
2. Not-suitable signals: known sites, site-name words, page-title words
3. Search pages: judged by what you searched for
4. Known paths (YouTube Shorts, LinkedIn Learning…), then mixed sites decided by title, then ~600 known sites
5. Domain endings (`.edu`, `.ac.uk`, `.gov`…)
6. The page title alone (research/work words, the trained model, study/entertainment words)

## Development
```bash
cd chrome-extension
npm test            # classifier (incl. parity with the Python model), timer, stats, manifest
npm run package     # dist/focus-timer-<version>.zip
python tools/export_model.py   # after retraining classifier/model.joblib (run from repo root with the app's venv)
```
