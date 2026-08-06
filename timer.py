"""
Always-On-Top Timer with Pomodoro, stopwatch, camera presence,
and screen-content classification (educational vs entertainment).
"""

from __future__ import annotations

import os
import platform
import subprocess
import sys
import tempfile
import threading
import time
import tkinter as tk
from tkinter import messagebox
from typing import Callable, Optional

from classifier.classify import classify as classify_screen_content, log_feedback

try:
    import winsound
except ImportError:
    winsound = None

try:
    import cv2

    CAMERA_AVAILABLE = True
except ImportError:
    CAMERA_AVAILABLE = False

# Production durations
POMODORO_WORK_SEC = 25 * 60
POMODORO_BREAK_SEC = 5 * 60

# Detection thresholds
ABSENCE_THRESHOLD_SEC = 5
ENTERTAINMENT_HOLD_SEC = 4  # must stay entertainment this long before alert
SCREEN_POLL_SEC = 1.5
TOPMOST_REASSERT_MS = 4000

ASSETS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "sounds")
NUDGE_WAV = os.path.join(ASSETS_DIR, "nudge.wav")
ALARM_WAV = os.path.join(ASSETS_DIR, "alarm.wav")


class CameraStatus:
    OK = "ok"
    NO_MODULE = "no_module"
    ALREADY_RUNNING = "already_running"
    NO_DEVICE = "no_device"
    IN_USE = "in_use"
    PERMISSION_DENIED = "permission_denied"
    UNKNOWN_ERROR = "unknown_error"


def get_active_window_title() -> str:
    """Return the foreground window title on Windows, macOS, or Linux when possible."""
    system = platform.system()
    try:
        if system == "Windows":
            import ctypes

            user32 = ctypes.windll.user32
            hwnd = user32.GetForegroundWindow()
            length = user32.GetWindowTextLengthW(hwnd)
            if length <= 0:
                return ""
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            return buf.value or ""

        if system == "Darwin":
            script = (
                'tell application "System Events" to get name of '
                "first application process whose frontmost is true"
            )
            result = subprocess.run(
                ["osascript", "-e", script],
                capture_output=True,
                text=True,
                timeout=2,
            )
            return (result.stdout or "").strip()

        if system == "Linux":
            # Prefer xdotool when available
            result = subprocess.run(
                ["xdotool", "getactivewindow", "getwindowname"],
                capture_output=True,
                text=True,
                timeout=2,
            )
            if result.returncode == 0:
                return (result.stdout or "").strip()
    except Exception:
        return ""
    return ""


# Best-effort substrings native camera backends print to stderr when the OS
# blocks access or another process holds the device. Not exhaustive and not
# guaranteed on every OS/driver version -- see README for the caveat. When
# nothing matches, a failed open is reported as NO_DEVICE (the most common
# real-world cause) rather than guessing.
_PERMISSION_DENIAL_MARKERS = (
    "not authorized",
    "permission denied",
    "access is denied",
    "not authorized to capture",
    "authorization denied",
    "camera access",
)
_IN_USE_MARKERS = (
    "device or resource busy",
    "already in use",
    "in use by another",
    "could not lock",
    "device busy",
    "vidioc_streamon",
)


def _open_camera_with_diagnostics(index: int = 0):
    """
    Opens the camera while capturing native stderr output, so permission
    denial (AVFoundation/DirectShow/V4L2) can be told apart from a missing
    device. Returns (capture_or_None, opened, read_ok, captured_stderr).
    """
    captured = ""
    saved_fd = None
    tmp_file = None
    stderr_fd = None

    try:
        stderr_fd = sys.stderr.fileno()
        saved_fd = os.dup(stderr_fd)
        tmp_file = tempfile.TemporaryFile(mode="w+")
        os.dup2(tmp_file.fileno(), stderr_fd)
    except Exception:
        saved_fd = None  # stderr redirection unsupported here; proceed without it

    cap = None
    opened = False
    read_ok = False
    try:
        if platform.system() == "Windows":
            cap = cv2.VideoCapture(index, cv2.CAP_DSHOW)
            if not cap.isOpened():
                cap.release()
                cap = cv2.VideoCapture(index)
        else:
            cap = cv2.VideoCapture(index)
        opened = cap.isOpened()
        if opened:
            read_ok, _ = cap.read()
    finally:
        if saved_fd is not None:
            try:
                os.dup2(saved_fd, stderr_fd)
                os.close(saved_fd)
            except Exception:
                pass
            try:
                tmp_file.seek(0)
                captured = tmp_file.read()
                tmp_file.close()
            except Exception:
                captured = ""

    return cap, opened, read_ok, captured


class StudyMonitor:
    """Webcam + face detection — checks if the user is at their desk."""

    def __init__(self, on_absent: Callable[[], None], on_present: Callable[[], None]):
        self.on_absent = on_absent
        self.on_present = on_present
        self.running = False
        self._thread: Optional[threading.Thread] = None
        self._capture = None
        self._face_cascade = None
        self._last_face_time = time.time()
        self._alert_active = False

    def start(self) -> str:
        """Attempt to start the camera monitor. Returns a CameraStatus code."""
        if not CAMERA_AVAILABLE:
            return CameraStatus.NO_MODULE
        if self.running:
            return CameraStatus.ALREADY_RUNNING

        try:
            cap, opened, read_ok, captured_stderr = _open_camera_with_diagnostics(0)
        except Exception:
            return CameraStatus.UNKNOWN_ERROR

        if not opened or not read_ok:
            if cap is not None:
                cap.release()
            lowered = captured_stderr.lower()
            if any(marker in lowered for marker in _PERMISSION_DENIAL_MARKERS):
                return CameraStatus.PERMISSION_DENIED
            if any(marker in lowered for marker in _IN_USE_MARKERS):
                return CameraStatus.IN_USE
            return CameraStatus.NO_DEVICE

        try:
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            face_cascade = cv2.CascadeClassifier(cascade_path)
            if face_cascade.empty():
                cap.release()
                return CameraStatus.UNKNOWN_ERROR
        except Exception:
            cap.release()
            return CameraStatus.UNKNOWN_ERROR

        self._capture = cap
        self._face_cascade = face_cascade
        self.running = True
        self._last_face_time = time.time()
        self._alert_active = False
        self._thread = threading.Thread(target=self._monitor_loop, daemon=True)
        self._thread.start()
        return CameraStatus.OK

    def stop(self) -> None:
        self.running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2)
        self._thread = None
        if self._capture is not None:
            self._capture.release()
            self._capture = None
        self._alert_active = False

    def _monitor_loop(self) -> None:
        while self.running:
            ret, frame = self._capture.read()
            if not ret:
                time.sleep(0.5)
                continue

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = self._face_cascade.detectMultiScale(
                gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60)
            )

            now = time.time()
            if len(faces) > 0:
                self._last_face_time = now
                if self._alert_active:
                    self._alert_active = False
                    self.on_present()
            elif now - self._last_face_time >= ABSENCE_THRESHOLD_SEC and not self._alert_active:
                self._alert_active = True
                self.on_absent()

            time.sleep(0.3)


class ScreenContentMonitor:
    """
    Polls the active window title and classifies educational vs entertainment.
    Alerts when entertainment content is detected during study time.
    """

    def __init__(
        self,
        on_entertainment: Callable[[str, str], None],
        on_ok: Callable[[], None],
        on_status: Optional[Callable[[str, str], None]] = None,
    ):
        self.on_entertainment = on_entertainment
        self.on_ok = on_ok
        self.on_status = on_status
        self.running = False
        self._thread: Optional[threading.Thread] = None
        self._alert_active = False
        self._entertainment_since: Optional[float] = None
        # Optional override for tests
        self.title_provider: Callable[[], str] = get_active_window_title

    def start(self) -> bool:
        if self.running:
            return False
        self.running = True
        self._alert_active = False
        self._entertainment_since = None
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()
        return True

    def stop(self) -> None:
        self.running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2)
        self._thread = None
        self._alert_active = False
        self._entertainment_since = None

    def _loop(self) -> None:
        while self.running:
            title = self.title_provider()
            label = classify_screen_content(title)

            if self.on_status:
                self.on_status(label, title)

            now = time.time()
            if label == "entertainment":
                if self._entertainment_since is None:
                    self._entertainment_since = now
                elif (
                    now - self._entertainment_since >= ENTERTAINMENT_HOLD_SEC
                    and not self._alert_active
                ):
                    self._alert_active = True
                    self.on_entertainment(label, title)
            else:
                self._entertainment_since = None
                if self._alert_active:
                    self._alert_active = False
                    self.on_ok()

            time.sleep(SCREEN_POLL_SEC)


class AlwaysOnTopTimer:
    MODES = ("countdown", "pomodoro", "stopwatch")

    def __init__(self, root: tk.Tk, work_sec: int = POMODORO_WORK_SEC, break_sec: int = POMODORO_BREAK_SEC):
        self.root = root
        self.work_sec = work_sec
        self.break_sec = break_sec

        self.root.title("Always On Top Timer")
        self.root.geometry("360x480")
        self.root.attributes("-topmost", True)
        self.root.minsize(340, 460)

        self.mode = "countdown"
        # Countdown and Pomodoro each keep their own remaining-time state so
        # switching tabs can never clobber the other mode's progress -- only
        # Stop (pauses, keeps the value) or Reset (zeroes it) may change it.
        self.countdown_time_left = 0
        self.running = False
        self.is_dark_mode = True

        self.pomodoro_phase = "work"
        self.pomodoro_time_left = self.work_sec
        self.pomodoro_running = False

        self.stopwatch_elapsed = 0.0
        self.stopwatch_running = False
        self.stopwatch_start_time: Optional[float] = None

        # Camera presence check is optional and off by default (privacy-sensitive).
        self.camera_enabled = tk.BooleanVar(value=False)
        self.screen_enabled = tk.BooleanVar(value=True)

        self.study_monitor = StudyMonitor(self._on_study_absent, self._on_study_present)
        self.screen_monitor = ScreenContentMonitor(
            self._on_entertainment_detected,
            self._on_content_ok,
            self._on_screen_status,
        )
        self.study_alert_window: Optional[tk.Toplevel] = None
        self.content_alert_window: Optional[tk.Toplevel] = None
        self._last_content_label = "neutral"
        self._last_window_title = ""

        # Visual theme — deep slate + teal (productivity), not purple/cream AI defaults
        self.themes = {
            "dark": {
                "bg": "#0f1419",
                "surface": "#1a2332",
                "fg": "#e8eef4",
                "muted": "#8b9aab",
                "btn_bg": "#243044",
                "btn_fg": "#e8eef4",
                "accent": "#2dd4bf",
                "accent_dim": "#0d9488",
                "warn": "#ea580c",
                "ok": "#34d399",
                "danger": "#ef4444",
                "entry_bg": "#121a24",
            },
            "light": {
                "bg": "#eef2f6",
                "surface": "#ffffff",
                "fg": "#0f172a",
                "muted": "#64748b",
                "btn_bg": "#e2e8f0",
                "btn_fg": "#0f172a",
                "accent": "#0f766e",
                "accent_dim": "#115e59",
                "warn": "#c2410c",
                "ok": "#059669",
                "danger": "#dc2626",
                "entry_bg": "#f8fafc",
            },
        }

        self._clock_after_id = None
        self._topmost_after_id = None
        self._countdown_after_id = None
        self._pomodoro_after_id = None
        self._stopwatch_after_id = None

        self.build_ui()
        self.apply_theme()
        self.update_real_time_clock()
        self._reassert_topmost()
        self.show_mode("countdown")

    # ------------------------------------------------------------------ UI

    def build_ui(self) -> None:
        # Top brand bar
        self.header = tk.Frame(self.root, height=48)
        self.header.pack(fill=tk.X, padx=0, pady=0)
        self.header.pack_propagate(False)

        self.brand_label = tk.Label(
            self.header, text="FOCUS TIMER",
            font=("Segoe UI Semibold", 11),
        )
        self.brand_label.pack(side=tk.LEFT, padx=16, pady=12)

        self.clock_label = tk.Label(self.header, font=("Segoe UI", 9))
        self.clock_label.pack(side=tk.RIGHT, padx=16)

        # Mode switcher
        self.mode_frame = tk.Frame(self.root)
        self.mode_frame.pack(fill=tk.X, padx=14, pady=(10, 0))

        self.mode_buttons = {}
        for label, mode in [("Timer", "countdown"), ("Pomodoro", "pomodoro"), ("Stopwatch", "stopwatch")]:
            btn = tk.Button(
                self.mode_frame, text=label, width=10,
                command=lambda m=mode: self.show_mode(m),
                relief="flat", cursor="hand2",
                font=("Segoe UI Semibold", 9), bd=0, padx=4, pady=6,
            )
            btn.pack(side=tk.LEFT, padx=3, expand=True, fill=tk.X)
            self.mode_buttons[mode] = btn

        # Main surface card
        self.content_frame = tk.Frame(self.root)
        self.content_frame.pack(fill=tk.BOTH, expand=True, padx=14, pady=12)

        # --- Countdown panel ---
        self.countdown_panel = tk.Frame(self.content_frame)

        self.input_frame = tk.Frame(self.countdown_panel)
        self.input_frame.pack(pady=(8, 4))

        self.h_var = tk.StringVar(value="00")
        self.m_var = tk.StringVar(value="05")
        self.s_var = tk.StringVar(value="00")

        entry_font = ("Cascadia Mono", 14) if platform.system() == "Windows" else ("Consolas", 14)
        self._entry_font = entry_font

        self.h_entry = tk.Entry(
            self.input_frame, textvariable=self.h_var, width=3,
            justify="center", font=entry_font, bd=0, highlightthickness=1,
        )
        self.h_entry.pack(side=tk.LEFT, padx=3, ipady=6)
        self.colon1 = tk.Label(self.input_frame, text=":", font=entry_font)
        self.colon1.pack(side=tk.LEFT)

        self.m_entry = tk.Entry(
            self.input_frame, textvariable=self.m_var, width=3,
            justify="center", font=entry_font, bd=0, highlightthickness=1,
        )
        self.m_entry.pack(side=tk.LEFT, padx=3, ipady=6)
        self.colon2 = tk.Label(self.input_frame, text=":", font=entry_font)
        self.colon2.pack(side=tk.LEFT)

        self.s_entry = tk.Entry(
            self.input_frame, textvariable=self.s_var, width=3,
            justify="center", font=entry_font, bd=0, highlightthickness=1,
        )
        self.s_entry.pack(side=tk.LEFT, padx=3, ipady=6)

        self.countdown_hint = tk.Label(
            self.countdown_panel, text="Set hours : minutes : seconds",
            font=("Segoe UI", 8),
        )
        self.countdown_hint.pack(pady=(0, 4))

        # --- Pomodoro panel ---
        self.pomodoro_panel = tk.Frame(self.content_frame)

        self.pomodoro_status = tk.Label(
            self.pomodoro_panel, text="Work Session · 25 min",
            font=("Segoe UI Semibold", 11),
        )
        self.pomodoro_status.pack(pady=(6, 2))

        self.progress_canvas = tk.Canvas(
            self.pomodoro_panel, height=6, highlightthickness=0, bd=0,
        )
        self.progress_canvas.pack(fill=tk.X, padx=8, pady=(4, 8))

        self.monitor_frame = tk.Frame(self.pomodoro_panel)
        self.monitor_frame.pack(pady=2, fill=tk.X)

        self.screen_check = tk.Checkbutton(
            self.monitor_frame,
            text="Screen monitor (edu vs entertainment)",
            variable=self.screen_enabled,
            font=("Segoe UI", 9),
            anchor="w",
        )
        self.screen_check.pack(fill=tk.X, padx=4)

        camera_text = (
            "Camera presence check (off by default)"
            if CAMERA_AVAILABLE
            else "Camera unavailable (pip install opencv-python-headless)"
        )
        self.camera_check = tk.Checkbutton(
            self.monitor_frame,
            text=camera_text,
            variable=self.camera_enabled,
            font=("Segoe UI", 9),
            state=tk.NORMAL if CAMERA_AVAILABLE else tk.DISABLED,
            anchor="w",
        )
        self.camera_check.pack(fill=tk.X, padx=4)

        self.screen_status_label = tk.Label(
            self.pomodoro_panel,
            text="Screen: idle",
            font=("Segoe UI", 8),
            wraplength=300,
            justify="left",
        )
        self.screen_status_label.pack(pady=(4, 2), padx=6, anchor="w")

        self.pomodoro_hint = tk.Label(
            self.pomodoro_panel,
            text="25 min focus · 5 min break · alerts on finish",
            font=("Segoe UI", 8),
        )
        self.pomodoro_hint.pack(pady=(0, 4))

        # --- Stopwatch panel ---
        self.stopwatch_panel = tk.Frame(self.content_frame)

        self.stopwatch_hint = tk.Label(
            self.stopwatch_panel, text="Counts up from zero · Start / Stop / Reset",
            font=("Segoe UI", 9),
        )
        self.stopwatch_hint.pack(pady=12)

        # --- Shared display ---
        mono_family = "Cascadia Mono" if platform.system() == "Windows" else "Consolas"
        self._normal_time_font = (mono_family, 36, "bold")
        self._stopwatch_time_font = (mono_family, 44, "bold")

        self.time_label = tk.Label(
            self.content_frame, text="00:05:00",
            font=self._normal_time_font,
        )
        self.time_label.pack(pady=(8, 4))

        self.phase_badge = tk.Label(
            self.content_frame, text="", font=("Segoe UI", 8),
        )
        self.phase_badge.pack(pady=(0, 6))

        self.btn_frame = tk.Frame(self.content_frame)
        self.btn_frame.pack(pady=4)

        self.start_btn = tk.Button(
            self.btn_frame, text="Start", command=self.start_action,
            width=8, relief="flat", cursor="hand2",
            font=("Segoe UI Semibold", 10), bd=0, pady=6,
        )
        self.start_btn.pack(side=tk.LEFT, padx=4)

        self.stop_btn = tk.Button(
            self.btn_frame, text="Stop", command=self.stop_action,
            width=8, relief="flat", cursor="hand2",
            font=("Segoe UI Semibold", 10), bd=0, pady=6,
        )
        self.stop_btn.pack(side=tk.LEFT, padx=4)

        self.reset_btn = tk.Button(
            self.btn_frame, text="Reset", command=self.reset_action,
            width=8, relief="flat", cursor="hand2",
            font=("Segoe UI Semibold", 10), bd=0, pady=6,
        )
        self.reset_btn.pack(side=tk.LEFT, padx=4)

        self.footer = tk.Frame(self.root)
        self.footer.pack(fill=tk.X, side=tk.BOTTOM)

        self.theme_btn = tk.Button(
            self.footer, text="Theme", command=self.toggle_theme,
            relief="flat", cursor="hand2", font=("Segoe UI", 8), bd=0,
        )
        self.theme_btn.pack(side=tk.BOTTOM, pady=10)

    def show_mode(self, mode: str) -> None:
        if mode not in self.MODES:
            return
        # Pausing (not resetting) whichever mode is currently active -- this
        # never touches countdown_time_left / pomodoro_time_left / phase, so
        # jumping between tabs can't lose progress. Only stop_action() (via
        # the Stop button) and reset_action() (via Reset) are allowed to
        # change those values, and stop_all() itself never does.
        self.stop_all()
        self.mode = mode

        for panel in (self.countdown_panel, self.pomodoro_panel, self.stopwatch_panel):
            panel.pack_forget()

        if mode == "countdown":
            self.countdown_panel.pack(fill=tk.X)
            self.phase_badge.config(text="CUSTOM COUNTDOWN")
            self.time_label.config(font=self._normal_time_font)
            self.root.geometry("360x480")
            if self.countdown_time_left > 0:
                self.time_label.config(text=self.format_time(self.countdown_time_left))
            else:
                self._set_display_from_countdown_input()
        elif mode == "pomodoro":
            self.pomodoro_panel.pack(fill=tk.X)
            self.time_label.config(font=self._normal_time_font)
            self.root.geometry("360x480")
            # Only initialize to a fresh work session if there's truly no
            # in-progress state yet (first time ever, or after Reset).
            self._update_pomodoro_display(reset=(self.pomodoro_time_left <= 0))
            self.phase_badge.config(text="POMODORO")
        else:
            self.stopwatch_panel.pack(fill=tk.X)
            self.time_label.config(font=self._stopwatch_time_font)
            self.root.geometry("480x480")
            self._update_stopwatch_display()
            self.phase_badge.config(text="STOPWATCH")

        self._highlight_mode_button(mode)
        self.apply_theme()

    def _highlight_mode_button(self, active_mode: str) -> None:
        theme = self._theme()
        for mode, btn in self.mode_buttons.items():
            if mode == active_mode:
                btn.config(bg=theme["accent"], fg="#0f1419" if self.is_dark_mode else "#ffffff",
                           activebackground=theme["accent_dim"], activeforeground="#ffffff")
            else:
                btn.config(bg=theme["btn_bg"], fg=theme["btn_fg"],
                           activebackground=theme["surface"], activeforeground=theme["fg"])

    def _theme(self) -> dict:
        return self.themes["dark"] if self.is_dark_mode else self.themes["light"]

    def apply_theme(self) -> None:
        t = self._theme()

        for widget in (
            self.root, self.header, self.mode_frame, self.content_frame,
            self.input_frame, self.btn_frame, self.countdown_panel,
            self.pomodoro_panel, self.stopwatch_panel, self.monitor_frame,
            self.footer,
        ):
            widget.config(bg=t["bg"] if widget in (self.root, self.header, self.footer, self.mode_frame) else t["surface"])

        self.root.config(bg=t["bg"])
        self.header.config(bg=t["bg"])
        self.mode_frame.config(bg=t["bg"])
        self.footer.config(bg=t["bg"])
        self.content_frame.config(bg=t["surface"])
        self.countdown_panel.config(bg=t["surface"])
        self.pomodoro_panel.config(bg=t["surface"])
        self.stopwatch_panel.config(bg=t["surface"])
        self.input_frame.config(bg=t["surface"])
        self.btn_frame.config(bg=t["surface"])
        self.monitor_frame.config(bg=t["surface"])

        self.brand_label.config(bg=t["bg"], fg=t["accent"])
        self.clock_label.config(bg=t["bg"], fg=t["muted"])

        for label in (
            self.colon1, self.colon2, self.time_label, self.countdown_hint,
            self.pomodoro_status, self.pomodoro_hint, self.stopwatch_hint,
            self.phase_badge, self.screen_status_label,
        ):
            label.config(bg=t["surface"], fg=t["fg"])

        self.countdown_hint.config(fg=t["muted"])
        self.pomodoro_hint.config(fg=t["muted"])
        self.stopwatch_hint.config(fg=t["muted"])
        self.phase_badge.config(fg=t["muted"])
        self.screen_status_label.config(fg=t["muted"])

        self.progress_canvas.config(bg=t["btn_bg"], highlightbackground=t["surface"])

        for check in (self.screen_check, self.camera_check):
            check.config(
                bg=t["surface"], fg=t["fg"],
                activebackground=t["surface"], selectcolor=t["btn_bg"],
                activeforeground=t["fg"],
            )

        for entry in (self.h_entry, self.m_entry, self.s_entry):
            entry.config(
                bg=t["entry_bg"], fg=t["fg"], insertbackground=t["fg"],
                highlightbackground=t["btn_bg"], highlightcolor=t["accent"],
                relief="flat",
            )

        self.start_btn.config(
            bg=t["accent"], fg="#0f1419" if self.is_dark_mode else "#ffffff",
            activebackground=t["accent_dim"], activeforeground="#ffffff",
        )
        self.stop_btn.config(bg=t["btn_bg"], fg=t["btn_fg"],
                             activebackground=t["warn"], activeforeground="#ffffff")
        self.reset_btn.config(bg=t["btn_bg"], fg=t["btn_fg"],
                              activebackground=t["btn_bg"], activeforeground=t["fg"])
        self.theme_btn.config(bg=t["bg"], fg=t["muted"],
                              activebackground=t["btn_bg"], activeforeground=t["fg"])

        self._highlight_mode_button(self.mode)
        self._draw_progress()

    def toggle_theme(self) -> None:
        self.is_dark_mode = not self.is_dark_mode
        self.apply_theme()

    def update_real_time_clock(self) -> None:
        try:
            self.clock_label.config(text=time.strftime("%I:%M %p"))
            self._clock_after_id = self.root.after(1000, self.update_real_time_clock)
        except tk.TclError:
            self._clock_after_id = None

    def _reassert_topmost(self) -> None:
        # -topmost isn't equally sticky across window managers (some Linux
        # WMs drop it when another window goes fullscreen), so re-assert
        # periodically rather than relying on the one-time set at startup.
        try:
            self.root.attributes("-topmost", True)
            self._topmost_after_id = self.root.after(TOPMOST_REASSERT_MS, self._reassert_topmost)
        except tk.TclError:
            self._topmost_after_id = None

    # ------------------------------------------------------------------ Audio

    def _play_wav(self, path: str) -> bool:
        """Try to play a bundled WAV via the OS's native player. Returns success."""
        system = platform.system()
        try:
            if system == "Darwin":
                subprocess.run(["afplay", path], timeout=5,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return True
            if system == "Linux":
                for player in ("paplay", "aplay"):
                    try:
                        subprocess.run([player, path], timeout=5,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        return True
                    except (FileNotFoundError, OSError):
                        continue
        except Exception:
            pass
        return False

    def play_alarm(self, long: bool = False) -> None:
        if platform.system() == "Windows" and winsound:
            if long:
                for _ in range(3):
                    winsound.Beep(880, 350)
                    winsound.Beep(1100, 350)
            else:
                winsound.Beep(1000, 700)
            return
        if os.path.exists(ALARM_WAV) and self._play_wav(ALARM_WAV):
            return
        print("\a")

    def play_nudge(self) -> None:
        if platform.system() == "Windows" and winsound:
            winsound.Beep(520, 280)
            winsound.Beep(420, 280)
            return
        if os.path.exists(NUDGE_WAV) and self._play_wav(NUDGE_WAV):
            return
        print("\a")

    # ------------------------------------------------------------------ Helpers

    def format_time(self, total_seconds) -> str:
        total_seconds = max(0, int(total_seconds))
        mins, secs = divmod(total_seconds, 60)
        hours, mins = divmod(mins, 60)
        return f"{hours:02d}:{mins:02d}:{secs:02d}"

    def format_stopwatch_time(self, total_seconds) -> str:
        total_seconds = max(0.0, total_seconds)
        whole_seconds = int(total_seconds)
        millis = int(round((total_seconds - whole_seconds) * 1000))
        if millis >= 1000:
            millis -= 1000
            whole_seconds += 1
        mins, secs = divmod(whole_seconds, 60)
        hours, mins = divmod(mins, 60)
        return f"{hours:02d}:{mins:02d}:{secs:02d}.{millis:03d}"

    def _set_display_from_countdown_input(self) -> None:
        try:
            h = int(self.h_var.get())
            m = int(self.m_var.get())
            s = int(self.s_var.get())
            self.time_label.config(text=self.format_time(h * 3600 + m * 60 + s))
        except ValueError:
            self.time_label.config(text="00:05:00")

    def _draw_progress(self) -> None:
        if not hasattr(self, "progress_canvas"):
            return
        t = self._theme()
        self.progress_canvas.delete("all")
        self.progress_canvas.update_idletasks()
        w = max(self.progress_canvas.winfo_width(), 100)
        h = 6
        total = self.work_sec if self.pomodoro_phase == "work" else self.break_sec
        remaining = self.pomodoro_time_left if self.mode == "pomodoro" else total
        if total <= 0:
            ratio = 0
        else:
            ratio = max(0.0, min(1.0, remaining / total))
        fill_w = int(w * ratio)
        color = t["accent"] if self.pomodoro_phase == "work" else t["ok"]
        self.progress_canvas.create_rectangle(0, 0, w, h, fill=t["btn_bg"], outline="")
        self.progress_canvas.create_rectangle(0, 0, fill_w, h, fill=color, outline="")

    # ------------------------------------------------------------------ Actions

    def start_action(self) -> None:
        if self.mode == "countdown":
            self.start_countdown()
        elif self.mode == "pomodoro":
            self.start_pomodoro()
        else:
            self.start_stopwatch()

    def _cancel_after(self, attr: str) -> None:
        after_id = getattr(self, attr, None)
        if after_id is not None:
            try:
                self.root.after_cancel(after_id)
            except tk.TclError:
                pass
            setattr(self, attr, None)

    def stop_action(self) -> None:
        if self.mode == "countdown":
            self.running = False
            self._cancel_after("_countdown_after_id")
        elif self.mode == "pomodoro":
            self.pomodoro_running = False
            self._cancel_after("_pomodoro_after_id")
            self._stop_monitors()
        else:
            if self.stopwatch_running and self.stopwatch_start_time is not None:
                self.stopwatch_elapsed += time.time() - self.stopwatch_start_time
            self.stopwatch_running = False
            self.stopwatch_start_time = None
            self._cancel_after("_stopwatch_after_id")

    def reset_action(self) -> None:
        self.stop_all()
        if self.mode == "countdown":
            self.countdown_time_left = 0
            self._set_display_from_countdown_input()
        elif self.mode == "pomodoro":
            self.pomodoro_phase = "work"
            self._update_pomodoro_display(reset=True)
            self.screen_status_label.config(text="Screen: idle")
        else:
            self.stopwatch_elapsed = 0
            self._update_stopwatch_display()

    def stop_all(self) -> None:
        self.running = False
        self.pomodoro_running = False
        if self.stopwatch_running and self.stopwatch_start_time is not None:
            self.stopwatch_elapsed += time.time() - self.stopwatch_start_time
        self.stopwatch_running = False
        self.stopwatch_start_time = None
        self._cancel_after("_countdown_after_id")
        self._cancel_after("_pomodoro_after_id")
        self._cancel_after("_stopwatch_after_id")
        self._stop_monitors()
        self._close_study_alert()
        self._close_content_alert()

    # --- Countdown ---

    def start_countdown(self) -> None:
        if self.running:
            return
        # Only (re)read the input fields when there's no in-progress
        # countdown to resume -- pressing Start after a Stop must continue
        # from where it left off, not restart from the input boxes.
        if self.countdown_time_left <= 0:
            try:
                h = int(self.h_var.get())
                m = int(self.m_var.get())
                s = int(self.s_var.get())
            except ValueError:
                messagebox.showerror("Invalid Input", "Please enter valid time values.")
                return
            self.countdown_time_left = h * 3600 + m * 60 + s
            if self.countdown_time_left <= 0:
                messagebox.showerror("Invalid Input", "Please set a time greater than zero.")
                return
        self.running = True
        # Show the current value immediately; the first real decrement only
        # happens after a full second has actually elapsed (avoids eating a
        # second off the count every time Start is pressed/resumed).
        self.time_label.config(text=self.format_time(self.countdown_time_left))
        self._countdown_after_id = self.root.after(1000, self.update_countdown)

    def update_countdown(self) -> None:
        if not self.running:
            return
        if self.countdown_time_left > 0:
            self.countdown_time_left -= 1
        self.time_label.config(text=self.format_time(self.countdown_time_left))
        if self.countdown_time_left > 0:
            self._countdown_after_id = self.root.after(1000, self.update_countdown)
            return

        self._countdown_after_id = None
        self.running = False
        self.root.lift()
        self.play_alarm(long=True)
        messagebox.showinfo("Timer", "Time's up!")

    # --- Pomodoro ---

    def start_pomodoro(self) -> None:
        if self.pomodoro_running:
            return
        self.pomodoro_running = True
        if self.pomodoro_phase == "work":
            self._start_monitors()
        # Show the current value immediately; the first real decrement only
        # happens after a full second has actually elapsed (same fix as
        # start_countdown -- resuming must not eat a second off the count).
        self.time_label.config(text=self.format_time(self.pomodoro_time_left))
        self._draw_progress()
        self._pomodoro_after_id = self.root.after(1000, self.update_pomodoro)

    def _update_pomodoro_display(self, reset: bool = False) -> None:
        if reset:
            self.pomodoro_phase = "work"
            self.pomodoro_time_left = self.work_sec
        t = self._theme()
        if self.pomodoro_phase == "work":
            mins = self.work_sec // 60
            self.pomodoro_status.config(text=f"Work Session · {mins} min", fg=t["accent"])
        else:
            mins = self.break_sec // 60
            self.pomodoro_status.config(text=f"Break · {mins} min", fg=t["ok"])
        self.time_label.config(text=self.format_time(self.pomodoro_time_left))
        self._draw_progress()

    def update_pomodoro(self) -> None:
        if not self.pomodoro_running:
            return

        if self.pomodoro_time_left > 0:
            self.pomodoro_time_left -= 1
        self.time_label.config(text=self.format_time(self.pomodoro_time_left))
        self._draw_progress()
        self._update_alert_timers()

        if self.pomodoro_time_left > 0:
            self._pomodoro_after_id = self.root.after(1000, self.update_pomodoro)
            return

        self._pomodoro_after_id = None
        self.pomodoro_running = False
        self._stop_monitors()
        self._close_study_alert()
        self._close_content_alert()

        if self.pomodoro_phase == "work":
            self.play_alarm(long=True)
            self.root.lift()
            messagebox.showinfo(
                "Pomodoro",
                f"{self.work_sec // 60}-minute work session complete!\nTake a {self.break_sec // 60}-minute break.",
            )
            self.pomodoro_phase = "break"
            self.pomodoro_time_left = self.break_sec
            self._update_pomodoro_display()
            self.pomodoro_running = True
            self._pomodoro_after_id = self.root.after(500, self.update_pomodoro)
        else:
            self.play_alarm(long=True)
            self.root.lift()
            messagebox.showinfo(
                "Pomodoro",
                f"Break is over!\nReady for another {self.work_sec // 60}-minute session?",
            )
            self.pomodoro_phase = "work"
            self.pomodoro_time_left = self.work_sec
            self._update_pomodoro_display()

    # --- Stopwatch ---

    def start_stopwatch(self) -> None:
        if self.stopwatch_running:
            return
        self.stopwatch_running = True
        self.stopwatch_start_time = time.time()
        self.update_stopwatch()

    def _update_stopwatch_display(self) -> None:
        elapsed = self.stopwatch_elapsed
        if self.stopwatch_running and self.stopwatch_start_time is not None:
            elapsed += time.time() - self.stopwatch_start_time
        self.time_label.config(text=self.format_stopwatch_time(elapsed))

    def update_stopwatch(self) -> None:
        if self.stopwatch_running:
            self._update_stopwatch_display()
            self._stopwatch_after_id = self.root.after(30, self.update_stopwatch)

    # --- Monitors ---

    def _start_monitors(self) -> None:
        if self.screen_enabled.get():
            self.screen_monitor.start()
            self.screen_status_label.config(text="Screen: watching…")

        if self.camera_enabled.get():
            self._start_camera_monitor()

    def _start_camera_monitor(self) -> None:
        # Camera failure must never block Pomodoro/screen monitoring.
        status = self.study_monitor.start()
        if status in (CameraStatus.OK, CameraStatus.ALREADY_RUNNING):
            return
        if status == CameraStatus.NO_MODULE:
            messagebox.showinfo(
                "Camera",
                "Camera presence check needs OpenCV, which isn't installed.\n"
                "Install dependencies from requirements.txt to enable it.\n"
                "Continuing with screen monitoring only.",
            )
            self.camera_enabled.set(False)
            return
        self._show_camera_issue_dialog(status)

    def _open_camera_settings(self) -> None:
        system = platform.system()
        try:
            if system == "Windows":
                os.startfile("ms-settings:privacy-webcam")
            elif system == "Darwin":
                subprocess.run(
                    ["open", "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera"],
                    timeout=2,
                )
        except Exception:
            pass

    def _show_camera_issue_dialog(self, status: str) -> None:
        system = platform.system()
        t = self._theme()

        headline_by_status = {
            CameraStatus.NO_DEVICE: "No webcam detected",
            CameraStatus.IN_USE: "Webcam is busy",
            CameraStatus.PERMISSION_DENIED: "Camera access blocked",
            CameraStatus.UNKNOWN_ERROR: "Camera could not start",
        }
        permission_body_by_os = {
            "Windows": (
                "Windows may be blocking camera access for this app.\n"
                "Settings -> Privacy & security -> Camera, and turn on\n"
                "\"Let desktop apps access your camera\"."
            ),
            "Darwin": (
                "macOS may be blocking camera access for this app.\n"
                "System Settings -> Privacy & Security -> Camera, and allow\n"
                "access for your terminal or Python."
            ),
            "Linux": (
                "Camera access may be blocked by your desktop's privacy portal.\n"
                "Check Settings -> Privacy -> Camera, and confirm your user is in\n"
                "the 'video' group (sudo usermod -aG video $USER, then log out)."
            ),
        }
        body_by_status = {
            CameraStatus.NO_DEVICE: "No camera hardware was found on this device.",
            CameraStatus.IN_USE: (
                "Another application appears to be using the webcam.\n"
                "Close it and try again."
            ),
            CameraStatus.PERMISSION_DENIED: permission_body_by_os.get(
                system, "The operating system may be blocking camera access."
            ),
            CameraStatus.UNKNOWN_ERROR: "The webcam could not be started for an unknown reason.",
        }

        win = tk.Toplevel(self.root)
        win.title("Camera")
        win.attributes("-topmost", True)
        win.configure(bg=t["surface"])
        win.resizable(False, False)

        tk.Label(
            win, text=headline_by_status.get(status, "Camera issue"),
            font=("Segoe UI Semibold", 13), bg=t["surface"], fg=t["fg"],
        ).pack(pady=(16, 6), padx=16)

        tk.Label(
            win, text=body_by_status.get(status, ""), font=("Segoe UI", 9),
            bg=t["surface"], fg=t["muted"], wraplength=360, justify="left",
        ).pack(pady=(0, 12), padx=16)

        btn_row = tk.Frame(win, bg=t["surface"])
        btn_row.pack(pady=(0, 16), padx=16)

        def do_retry():
            win.destroy()
            self._start_camera_monitor()

        def do_continue_without():
            self.camera_enabled.set(False)
            win.destroy()

        button_kwargs = dict(
            relief="flat", cursor="hand2", font=("Segoe UI", 9), bd=0, padx=8, pady=4,
            bg=t["btn_bg"], fg=t["btn_fg"], activebackground=t["surface"], activeforeground=t["fg"],
        )

        if status == CameraStatus.PERMISSION_DENIED and system in ("Windows", "Darwin"):
            tk.Button(
                btn_row, text="Open Settings", command=self._open_camera_settings, **button_kwargs
            ).pack(side=tk.LEFT, padx=4)

        tk.Button(btn_row, text="Retry", command=do_retry, **button_kwargs).pack(side=tk.LEFT, padx=4)
        tk.Button(
            btn_row, text="Continue without camera", command=do_continue_without, **button_kwargs
        ).pack(side=tk.LEFT, padx=4)

    def _stop_monitors(self) -> None:
        self.study_monitor.stop()
        self.screen_monitor.stop()

    def _on_study_absent(self) -> None:
        self.root.after(0, self._show_study_alert)

    def _on_study_present(self) -> None:
        self.root.after(0, self._close_study_alert)

    def _on_entertainment_detected(self, label: str, title: str) -> None:
        self.root.after(0, lambda: self._show_content_alert(title))

    def _on_content_ok(self) -> None:
        self.root.after(0, self._close_content_alert)

    def _on_screen_status(self, label: str, title: str) -> None:
        self._last_content_label = label
        self._last_window_title = title
        self.root.after(0, lambda: self._refresh_screen_status(label, title))

    def _refresh_screen_status(self, label: str, title: str) -> None:
        t = self._theme()
        short = (title[:48] + "…") if len(title) > 48 else title
        if label == "educational":
            color = t["ok"]
            text = f"Screen: educational ✓  {short}"
        elif label == "entertainment":
            color = t["danger"]
            text = f"Screen: entertainment ⚠  {short}"
        else:
            color = t["muted"]
            text = f"Screen: neutral  {short}" if short else "Screen: watching…"
        self.screen_status_label.config(text=text, fg=color)

    def _show_study_alert(self) -> None:
        if self.study_alert_window and self.study_alert_window.winfo_exists():
            self._update_alert_timers()
            return

        self.play_nudge()
        t = self._theme()
        self.study_alert_window = self._make_alert_window(
            "Study Alert",
            "Noticed not studying!",
            "Get back to studying — camera lost your face.",
            t["warn"],
        )
        self.root.lift()

    def _show_content_alert(self, title: str) -> None:
        if self.content_alert_window and self.content_alert_window.winfo_exists():
            self._update_alert_timers()
            return

        self.play_nudge()
        t = self._theme()
        short = (title[:60] + "…") if len(title) > 60 else (title or "entertainment content")
        self.content_alert_window = self._make_alert_window(
            "Focus Alert",
            "Entertainment detected!",
            f"Switch to educational content.\n{short}",
            t["danger"],
            is_content=True,
            extra_buttons=[
                ("Actually Educational", lambda: self._submit_content_feedback(title, "educational")),
                ("Actually Neutral", lambda: self._submit_content_feedback(title, "neutral")),
            ],
        )
        self.root.lift()

    def _submit_content_feedback(self, title: str, correct_label: str) -> None:
        # Local-only correction, folded back into classifier training data.
        # See README for exactly what's stored and where.
        try:
            log_feedback(title, correct_label)
        except Exception:
            pass
        self._close_content_alert()

    def _make_alert_window(
        self, title: str, headline: str, body: str, bg: str, is_content: bool = False,
        extra_buttons: Optional[list] = None,
    ) -> tk.Toplevel:
        win = tk.Toplevel(self.root)
        win.title(title)
        win.geometry("380x240" if extra_buttons else "380x200")
        win.attributes("-topmost", True)
        win.configure(bg=bg)
        win.protocol("WM_DELETE_WINDOW", lambda: None)

        tk.Label(
            win, text=headline, font=("Segoe UI Semibold", 15),
            bg=bg, fg="#ffffff",
        ).pack(pady=(16, 4))

        tk.Label(
            win, text=body, font=("Segoe UI", 10),
            bg=bg, fg="#ffffff", wraplength=340, justify="center",
        ).pack(pady=(0, 8))

        timer_lbl = tk.Label(
            win, text="", font=("Cascadia Mono", 13, "bold") if platform.system() == "Windows" else ("Consolas", 13, "bold"),
            bg=bg, fg="#ffffff",
        )
        timer_lbl.pack(pady=(0, 8))

        if is_content:
            self.content_alert_timer_label = timer_lbl
        else:
            self.study_alert_timer_label = timer_lbl

        if extra_buttons:
            btn_row = tk.Frame(win, bg=bg)
            btn_row.pack(pady=(0, 12))
            for text, command in extra_buttons:
                tk.Button(
                    btn_row, text=text, command=command,
                    relief="flat", cursor="hand2", font=("Segoe UI", 8), bd=0, padx=8, pady=4,
                ).pack(side=tk.LEFT, padx=4)

        self._update_alert_timers()

        def repeat_nudge(w=win):
            if w.winfo_exists():
                self.play_nudge()
                w.after(3000, repeat_nudge)

        win.after(3000, repeat_nudge)
        return win

    def _update_alert_timers(self) -> None:
        remaining = f"Remaining: {self.format_time(self.pomodoro_time_left)}"
        if getattr(self, "study_alert_timer_label", None) is not None:
            try:
                if self.study_alert_window and self.study_alert_window.winfo_exists():
                    self.study_alert_timer_label.config(text=remaining)
            except tk.TclError:
                pass
        if getattr(self, "content_alert_timer_label", None) is not None:
            try:
                if self.content_alert_window and self.content_alert_window.winfo_exists():
                    self.content_alert_timer_label.config(text=remaining)
            except tk.TclError:
                pass

    def _close_study_alert(self) -> None:
        if self.study_alert_window and self.study_alert_window.winfo_exists():
            self.study_alert_window.destroy()
        self.study_alert_window = None

    def _close_content_alert(self) -> None:
        if self.content_alert_window and self.content_alert_window.winfo_exists():
            self.content_alert_window.destroy()
        self.content_alert_window = None

    def on_close(self) -> None:
        self.stop_all()
        self._cancel_after("_clock_after_id")
        self._cancel_after("_topmost_after_id")
        self.root.destroy()


if __name__ == "__main__":
    root = tk.Tk()
    app = AlwaysOnTopTimer(root)
    root.protocol("WM_DELETE_WINDOW", app.on_close)
    root.mainloop()
