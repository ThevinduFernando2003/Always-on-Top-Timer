# How to Open and Run Always-On-Top Timer

This guide is for **any user** on Windows, macOS, or Linux. No coding experience required.

---

## 1. Get the project

### Option A — Download ZIP (easiest)

1. Open the GitHub repo:  
   https://github.com/ThevinduFernando2003/Always-on-Top-Timer
2. Click the green **Code** button → **Download ZIP**
3. Unzip the folder anywhere (Desktop, Documents, etc.)

### Option B — Clone with Git

```bash
git clone https://github.com/ThevinduFernando2003/Always-on-Top-Timer.git
cd Always-on-Top-Timer
```

If you want the latest feature branch:

```bash
git clone https://github.com/ThevinduFernando2003/Always-on-Top-Timer.git
cd Always-on-Top-Timer
git checkout feature/pomodoro-stopwatch-camera
```

---

## 2. Install Python (one-time)

You need **Python 3.9+**.

| OS | What to do |
|---|---|
| **Windows** | Download from https://www.python.org/downloads/ — check **Add python.exe to PATH** during install |
| **macOS** | `brew install python` or install from python.org |
| **Linux (Ubuntu/Debian)** | `sudo apt update && sudo apt install python3 python3-venv python3-tk python3-pip` |

Confirm it works:

```bash
python --version
```

or:

```bash
python3 --version
```

---

## 3. Run the app

### Windows (recommended)

1. Open the project folder
2. Double-click **`run.bat`**
3. The first run creates a virtual environment and installs packages (needs internet)
4. The timer window opens on top of other apps

If double-click does nothing, open **Command Prompt** in the folder and run:

```bat
run.bat
```

### macOS / Linux (recommended)

1. Open Terminal in the project folder
2. Make the script executable (first time only):

```bash
chmod +x run.sh
```

3. Run:

```bash
./run.sh
```

### Manual run (any OS)

```bash
python -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
python timer.py
```

---

## 4. Using the app

1. Pick a mode at the top: **Timer**, **Pomodoro**, or **Stopwatch**
2. For Pomodoro study sessions:
   - Leave **Screen monitor** checked to detect entertainment vs educational windows
   - Optionally enable **Camera presence** (off by default — needs a webcam + OpenCV)
3. Click **Start**
4. Use **Stop** / **Reset** as needed
5. Toggle **Theme** for dark or light mode

### What the monitors do

- **Screen monitor:** watches the active window title and classifies it with a trained model (falling back to keyword matching if the model isn't available). Entertainment (Netflix, TikTok, casual YouTube, etc.) triggers an alert with remaining time. Educational titles are treated as OK. If an alert is wrong, click **Actually Educational** / **Actually Neutral** on it — that correction is saved locally to `classifier/data/user_feedback.csv` (never sent anywhere) and can be folded into the model by re-running `python -m classifier.train_classifier`.
- **Camera presence:** if your face leaves the frame for a few seconds, you get a "not studying" nudge. If the camera can't open at all, a dialog explains why (no webcam found / in use by another app / OS blocking access) with buttons to open your OS's camera privacy settings, retry, or continue without the camera.

---

## 5. Optional extras

### Linux screen titles

For better screen monitoring on Linux, install `xdotool`:

```bash
sudo apt install xdotool
```

### Linux sound

Alert sounds need `paplay` (from `pulseaudio-utils`) or `aplay` (from `alsa-utils`) — usually already installed on desktop distros:

```bash
sudo apt install pulseaudio-utils
```

### Camera monitoring

Requires a working webcam. OpenCV is installed via `requirements.txt`. If the camera fails, Pomodoro still works with screen monitoring only — see the in-app dialog for the specific reason and next step.

### Run tests

```bash
# with venv active
python -m unittest discover -v
```

On Linux with no physical display, run under Xvfb to confirm the GUI actually initializes:

```bash
sudo apt install python3-tk xvfb
xvfb-run python -m unittest discover -v
```

### Retraining the classifier

If you've submitted feedback corrections (see above), or edited `classifier/generate_dataset.py`:

```bash
python -m classifier.generate_dataset   # only if you changed the dataset generator
python -m classifier.train_classifier   # always, to fold in user_feedback.csv
```

---

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| `python` not found | Reinstall Python and enable PATH, or use `python3` |
| Tkinter missing (Linux) | `sudo apt install python3-tk` |
| Camera unavailable | Check the in-app dialog for the specific reason (no device / in use / permission blocked) and follow its instructions; or uncheck camera and continue with screen monitoring only |
| First run seems stuck | It isn't — scikit-learn/scipy/OpenCV total ~150–250 MB on first install, which can take several minutes. The window prints a warning about this before the install starts. |
| No sound on macOS/Linux | macOS needs `afplay` (built in); Linux needs `paplay` or `aplay` (`sudo apt install pulseaudio-utils`) |
| macOS screen titles always empty | Grant Automation/Accessibility permission for your terminal the first time you're prompted — an empty title without a crash means permission wasn't granted yet, not that it's broken |
| Script blocked on Windows | Right-click `run.bat` → Run anyway, or run from Command Prompt |
| Permission denied on `run.sh` | `chmod +x run.sh` |
| Window not on top | The app sets always-on-top and re-asserts it every few seconds; check your OS focus settings if it still doesn't stick |

---

## 7. Share with others

Anyone can use this project:

1. Send them this repo link: https://github.com/ThevinduFernando2003/Always-on-Top-Timer  
2. Ask them to follow **sections 1–3** above  
3. Or share the unzipped folder plus this `HOW_TO_RUN.md` file

No account is required to download and run the app once the repository is public.
