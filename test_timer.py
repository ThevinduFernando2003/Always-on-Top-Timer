"""Automated tests for classifier, timers, and screen monitor."""

from __future__ import annotations

import threading
import time
import tkinter as tk
import unittest
from unittest.mock import patch

from timer import (
    AlwaysOnTopTimer,
    CameraStatus,
    ScreenContentMonitor,
    StudyMonitor,
    classify_screen_content,
)


class TestClassifyScreenContent(unittest.TestCase):
    def test_educational_sites(self):
        cases = [
            "Python Tutorial - W3Schools - Chrome",
            "Khan Academy | Free Online Courses - Firefox",
            "Coursera | Learn without limits",
            "Stack Overflow - How to reverse a linked list",
            "MDN Web Docs - Array.prototype.map()",
            "LeetCode - Two Sum",
            "CS50 Lecture 3 - Algorithms - YouTube",
            "freeCodeCamp.org - Learn JavaScript",
            "GitHub - microsoft/vscode",
            "Jupyter Notebook - Untitled",
        ]
        for title in cases:
            with self.subTest(title=title):
                self.assertEqual(
                    classify_screen_content(title),
                    "educational",
                    f"Expected educational for: {title}",
                )

    def test_entertainment_sites(self):
        cases = [
            "Netflix - Stranger Things",
            "Twitch - xQc playing Fortnite",
            "TikTok - Chrome",
            "Instagram - Chrome",
            "Reddit - r/memes",
            "Discord",
            "YouTube - Funny Cat Compilations",
            "YouTube Music",
            "YouTube Shorts",
            "Steam - Counter-Strike 2",
            "Prime Video - The Boys",
            "Comedy Night Live - YouTube",
        ]
        for title in cases:
            with self.subTest(title=title):
                self.assertEqual(
                    classify_screen_content(title),
                    "entertainment",
                    f"Expected entertainment for: {title}",
                )

    def test_educational_youtube(self):
        self.assertEqual(
            classify_screen_content("Linear Algebra Explained - 3Blue1Brown - YouTube"),
            "educational",
        )
        self.assertEqual(
            classify_screen_content("Crash Course World History - YouTube"),
            "educational",
        )
        self.assertEqual(
            classify_screen_content("How to Learn Python - Tutorial - YouTube"),
            "educational",
        )

    def test_plain_youtube_defaults_entertainment(self):
        self.assertEqual(
            classify_screen_content("Some Random Video - YouTube"),
            "entertainment",
        )

    def test_neutral_and_own_app(self):
        self.assertEqual(classify_screen_content(""), "neutral")
        self.assertEqual(classify_screen_content("Always On Top Timer"), "neutral")
        self.assertEqual(classify_screen_content("Notepad"), "neutral")
        self.assertEqual(classify_screen_content("File Explorer"), "neutral")


class TestScreenContentMonitor(unittest.TestCase):
    def test_alerts_after_hold_on_entertainment(self):
        events = []
        titles = iter(
            [
                "Netflix - Show",
                "Netflix - Show",
                "Netflix - Show",
                "Netflix - Show",
                "Netflix - Show",
            ]
        )
        lock = threading.Lock()

        def provider():
            with lock:
                try:
                    return next(titles)
                except StopIteration:
                    return "Netflix - Show"

        class FastMonitor(ScreenContentMonitor):
            def _loop(self):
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
                            now - self._entertainment_since >= 0.3
                            and not self._alert_active
                        ):
                            self._alert_active = True
                            self.on_entertainment(label, title)
                    else:
                        self._entertainment_since = None
                        if self._alert_active:
                            self._alert_active = False
                            self.on_ok()
                    time.sleep(0.1)

        mon = FastMonitor(
            on_entertainment=lambda label, title: events.append(("ent", title)),
            on_ok=lambda: events.append(("ok",)),
        )
        mon.title_provider = provider
        mon.start()
        time.sleep(1.0)
        mon.stop()
        self.assertTrue(any(e[0] == "ent" for e in events), f"Events: {events}")

    def test_clears_alert_when_switching_to_educational(self):
        events = []
        state = {"n": 0}

        def provider():
            state["n"] += 1
            if state["n"] < 6:
                return "Netflix - Show"
            return "Khan Academy | Algebra"

        class FastMonitor(ScreenContentMonitor):
            def _loop(self):
                while self.running:
                    title = self.title_provider()
                    label = classify_screen_content(title)
                    now = time.time()
                    if label == "entertainment":
                        if self._entertainment_since is None:
                            self._entertainment_since = now
                        elif now - self._entertainment_since >= 0.2 and not self._alert_active:
                            self._alert_active = True
                            self.on_entertainment(label, title)
                    else:
                        self._entertainment_since = None
                        if self._alert_active:
                            self._alert_active = False
                            self.on_ok()
                    time.sleep(0.08)

        mon = FastMonitor(
            on_entertainment=lambda label, title: events.append("ent"),
            on_ok=lambda: events.append("ok"),
        )
        mon.title_provider = provider
        mon.start()
        time.sleep(1.2)
        mon.stop()
        self.assertIn("ent", events)
        self.assertIn("ok", events)


class TestCameraStatus(unittest.TestCase):
    """StudyMonitor.start() must return a distinct status per real-world cause."""

    def test_no_module_when_opencv_unavailable(self):
        with patch("timer.CAMERA_AVAILABLE", False):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            self.assertEqual(sm.start(), CameraStatus.NO_MODULE)

    def test_already_running(self):
        with patch("timer.CAMERA_AVAILABLE", True):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            sm.running = True
            self.assertEqual(sm.start(), CameraStatus.ALREADY_RUNNING)

    def test_no_device_when_capture_fails_with_no_stderr_signal(self):
        with patch("timer.CAMERA_AVAILABLE", True), patch(
            "timer._open_camera_with_diagnostics", return_value=(None, False, False, "")
        ):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            self.assertEqual(sm.start(), CameraStatus.NO_DEVICE)

    def test_permission_denied_when_stderr_has_denial_marker(self):
        denial_text = "AVFoundation: this app is not authorized to capture video"
        with patch("timer.CAMERA_AVAILABLE", True), patch(
            "timer._open_camera_with_diagnostics", return_value=(None, False, False, denial_text)
        ):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            self.assertEqual(sm.start(), CameraStatus.PERMISSION_DENIED)

    def test_in_use_when_stderr_has_busy_marker(self):
        busy_text = "VIDIOC_STREAMON: Device or resource busy"
        with patch("timer.CAMERA_AVAILABLE", True), patch(
            "timer._open_camera_with_diagnostics", return_value=(None, False, False, busy_text)
        ):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            self.assertEqual(sm.start(), CameraStatus.IN_USE)

    def test_unknown_error_when_opening_raises(self):
        with patch("timer.CAMERA_AVAILABLE", True), patch(
            "timer._open_camera_with_diagnostics", side_effect=Exception("boom")
        ):
            sm = StudyMonitor(on_absent=lambda: None, on_present=lambda: None)
            self.assertEqual(sm.start(), CameraStatus.UNKNOWN_ERROR)


class TestTimerAppLogic(unittest.TestCase):
    def setUp(self):
        self.root = tk.Tk()
        self.root.withdraw()
        self.app = AlwaysOnTopTimer(self.root, work_sec=3, break_sec=2)

    def tearDown(self):
        try:
            self.app.on_close()
        except tk.TclError:
            pass

    def test_format_time(self):
        self.assertEqual(self.app.format_time(0), "00:00:00")
        self.assertEqual(self.app.format_time(65), "00:01:05")
        self.assertEqual(self.app.format_time(3661), "01:01:01")

    def test_mode_switch(self):
        self.app.show_mode("pomodoro")
        self.assertEqual(self.app.mode, "pomodoro")
        self.assertEqual(self.app.pomodoro_time_left, 3)
        self.app.show_mode("stopwatch")
        self.assertEqual(self.app.mode, "stopwatch")
        self.app.show_mode("countdown")
        self.assertEqual(self.app.mode, "countdown")

    def test_switching_away_and_back_preserves_pomodoro_progress(self):
        self.app.screen_enabled.set(False)
        self.app.camera_enabled.set(False)
        self.app.show_mode("pomodoro")
        self.app.start_pomodoro()
        # Let it tick down at least once (real 1s cadence).
        deadline = time.time() + 1.5
        while self.app.pomodoro_time_left == 3 and time.time() < deadline:
            self.root.update()
            time.sleep(0.05)
        ticked_value = self.app.pomodoro_time_left
        self.assertLess(ticked_value, 3, "Pomodoro should have ticked down at least once")

        # Jumping to another tab and back must not reset the value or phase.
        self.app.show_mode("countdown")
        self.app.show_mode("pomodoro")
        self.assertEqual(self.app.pomodoro_time_left, ticked_value)
        self.assertEqual(self.app.pomodoro_phase, "work")
        # Switching pauses it -- it shouldn't still be auto-running.
        self.assertFalse(self.app.pomodoro_running)

    def test_switching_away_and_back_preserves_countdown_progress(self):
        self.app.show_mode("countdown")
        self.app.h_var.set("0")
        self.app.m_var.set("0")
        self.app.s_var.set("5")
        self.app.start_countdown()
        deadline = time.time() + 1.5
        while self.app.countdown_time_left == 5 and time.time() < deadline:
            self.root.update()
            time.sleep(0.05)
        ticked_value = self.app.countdown_time_left
        self.assertLess(ticked_value, 5, "Countdown should have ticked down at least once")

        self.app.show_mode("pomodoro")
        self.app.show_mode("countdown")
        self.assertEqual(self.app.countdown_time_left, ticked_value)
        self.assertEqual(self.app.time_label.cget("text"), self.app.format_time(ticked_value))
        self.assertFalse(self.app.running)

    def test_reset_is_the_only_thing_that_zeroes_progress(self):
        self.app.show_mode("countdown")
        self.app.h_var.set("0")
        self.app.m_var.set("0")
        self.app.s_var.set("5")
        self.app.start_countdown()
        deadline = time.time() + 1.5
        while self.app.countdown_time_left == 5 and time.time() < deadline:
            self.root.update()
            time.sleep(0.05)
        self.assertGreater(self.app.countdown_time_left, 0)

        # Just stopping (pausing) must not reset it.
        self.app.stop_action()
        self.assertGreater(self.app.countdown_time_left, 0)

        # Only Reset zeroes it back out.
        self.app.reset_action()
        self.assertEqual(self.app.countdown_time_left, 0)

    def test_countdown_runs_and_stops(self):
        self.app.show_mode("countdown")
        self.app.h_var.set("0")
        self.app.m_var.set("0")
        self.app.s_var.set("2")
        from unittest.mock import patch

        with patch("timer.messagebox.showinfo"), patch.object(self.app, "play_alarm"):
            self.app.start_countdown()
            self.assertTrue(self.app.running)
            deadline = time.time() + 3.5
            while self.app.running and time.time() < deadline:
                self.root.update()
                time.sleep(0.05)
        self.assertFalse(self.app.running)
        self.assertEqual(self.app.time_label.cget("text"), "00:00:00")

    def test_stopwatch_counts_up(self):
        self.app.show_mode("stopwatch")
        self.app.start_stopwatch()
        self.assertTrue(self.app.stopwatch_running)
        deadline = time.time() + 0.5
        while time.time() < deadline:
            self.root.update()
            time.sleep(0.05)
        self.app.stop_action()
        self.assertFalse(self.app.stopwatch_running)
        self.assertGreaterEqual(self.app.stopwatch_elapsed, 0.3)

    def test_pomodoro_starts_with_work_phase(self):
        self.app.show_mode("pomodoro")
        self.app.screen_enabled.set(False)
        self.app.camera_enabled.set(False)
        self.app.start_pomodoro()
        self.assertTrue(self.app.pomodoro_running)
        self.assertEqual(self.app.pomodoro_phase, "work")
        self.app.stop_action()
        self.assertFalse(self.app.pomodoro_running)

    def test_theme_toggle(self):
        was_dark = self.app.is_dark_mode
        self.app.toggle_theme()
        self.assertNotEqual(self.app.is_dark_mode, was_dark)


if __name__ == "__main__":
    unittest.main(verbosity=2)
