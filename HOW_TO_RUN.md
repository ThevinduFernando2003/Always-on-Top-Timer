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
   - Optionally enable **Camera presence** (needs a webcam + OpenCV)
3. Click **Start**
4. Use **Stop** / **Reset** as needed
5. Toggle **Theme** for dark or light mode

### What the monitors do

- **Screen monitor:** watches the active window title. Entertainment (Netflix, TikTok, casual YouTube, etc.) triggers an alert with remaining time. Educational titles are treated as OK.
- **Camera presence:** if your face leaves the frame for a few seconds, you get a “not studying” nudge.

---

## 5. Optional extras

### Linux screen titles

For better screen monitoring on Linux, install `xdotool`:

```bash
sudo apt install xdotool
```

### Camera monitoring

Requires a working webcam. OpenCV is installed via `requirements.txt`. If the camera fails, Pomodoro still works with screen monitoring only.

### Run tests

```bash
# with venv active
python -m unittest test_timer.py -v
```

---

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| `python` not found | Reinstall Python and enable PATH, or use `python3` |
| Tkinter missing (Linux) | `sudo apt install python3-tk` |
| Camera unavailable | Uncheck camera; install `opencv-python` via `pip install -r requirements.txt` |
| Script blocked on Windows | Right-click `run.bat` → Run anyway, or run from Command Prompt |
| Permission denied on `run.sh` | `chmod +x run.sh` |
| Window not on top | The app sets always-on-top; check your OS focus settings |

---

## 7. Share with others

Anyone can use this project:

1. Send them this repo link: https://github.com/ThevinduFernando2003/Always-on-Top-Timer  
2. Ask them to follow **sections 1–3** above  
3. Or share the unzipped folder plus this `HOW_TO_RUN.md` file

No account is required to download and run the app once the repository is public.
