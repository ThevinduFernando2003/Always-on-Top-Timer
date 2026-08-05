#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

PYTHON_BIN=""
if command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="python3"
elif command -v python >/dev/null 2>&1; then
  PYTHON_BIN="python"
else
  echo "Python 3 was not found. Install it, then run this script again."
  echo "  macOS:   brew install python"
  echo "  Ubuntu:  sudo apt install python3 python3-venv python3-tk"
  exit 1
fi

if [ ! -x ".venv/bin/python" ]; then
  echo "Creating virtual environment..."
  "$PYTHON_BIN" -m venv .venv
fi

echo "Installing / updating dependencies..."
echo "(First run only: downloads ~150-250 MB, mostly scikit-learn/scipy for the"
echo " content classifier. This can take several minutes - please wait, do not"
echo " close this terminal.)"
.venv/bin/python -m pip install --upgrade pip >/dev/null
.venv/bin/python -m pip install -r requirements.txt

echo "Starting Always-On-Top Timer..."
.venv/bin/python timer.py
