// Popup controller: a thin view over the service worker's state. All timer
// logic lives in background/service-worker.js -- this just renders state
// and sends command messages, since the popup itself is ephemeral (closes
// whenever it loses focus) and can't be trusted to hold state.

const MODES = ["countdown", "pomodoro", "stopwatch"];

const el = {
  modeTabs: document.getElementById("mode-tabs"),
  panels: {
    countdown: document.getElementById("countdown-panel"),
    pomodoro: document.getElementById("pomodoro-panel"),
    stopwatch: document.getElementById("stopwatch-panel"),
  },
  timeDisplay: document.getElementById("time-display"),
  modeBadge: document.getElementById("mode-badge"),
  startBtn: document.getElementById("start-btn"),
  stopBtn: document.getElementById("stop-btn"),
  resetBtn: document.getElementById("reset-btn"),
  themeToggle: document.getElementById("theme-toggle"),
  floatBtn: document.getElementById("float-btn"),
  cdH: document.getElementById("cd-h"),
  cdM: document.getElementById("cd-m"),
  cdS: document.getElementById("cd-s"),
  screenMonitorToggle: document.getElementById("screen-monitor-toggle"),
  screenStatus: document.getElementById("screen-status"),
  pomodoroPhaseLabel: document.getElementById("pomodoro-phase-label"),
  progressFill: document.getElementById("progress-fill"),
};

function formatTime(totalMs) {
  const totalSeconds = Math.max(0, Math.floor(totalMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

function render(state) {
  for (const mode of MODES) {
    el.panels[mode].classList.toggle("active", state.mode === mode);
  }
  for (const btn of el.modeTabs.querySelectorAll(".mode-tab")) {
    btn.classList.toggle("active", btn.dataset.mode === state.mode);
  }

  document.body.classList.toggle("theme-light", state.settings.theme === "light");
  document.body.classList.toggle("theme-dark", state.settings.theme !== "light");
  el.screenMonitorToggle.checked = state.settings.screenMonitorEnabled;

  if (state.mode === "countdown") {
    el.timeDisplay.textContent = formatTime(state.countdown.remainingMs);
    el.modeBadge.textContent = "CUSTOM COUNTDOWN";
  } else if (state.mode === "pomodoro") {
    el.timeDisplay.textContent = formatTime(state.pomodoro.remainingMs);
    el.modeBadge.textContent = "POMODORO";
    const isWork = state.pomodoro.phase === "work";
    const totalSec = isWork ? state.pomodoro.workSec : state.pomodoro.breakSec;
    el.pomodoroPhaseLabel.textContent = isWork
      ? `Work Session · ${state.pomodoro.workSec / 60} min`
      : `Break · ${state.pomodoro.breakSec / 60} min`;
    el.pomodoroPhaseLabel.style.color = isWork ? "var(--accent)" : "var(--ok)";
    const ratio = totalSec > 0 ? Math.max(0, Math.min(1, state.pomodoro.remainingMs / 1000 / totalSec)) : 0;
    el.progressFill.style.width = `${ratio * 100}%`;
    el.progressFill.style.background = isWork ? "var(--accent)" : "var(--ok)";

    const { lastLabel, lastTitle } = state.screenMonitor;
    if (!state.pomodoro.running || !isWork) {
      el.screenStatus.textContent = "Screen: idle";
    } else if (lastLabel) {
      const short = lastTitle.length > 40 ? lastTitle.slice(0, 40) + "…" : lastTitle;
      const icon = lastLabel === "educational" ? "✓" : lastLabel === "entertainment" ? "⚠" : "";
      el.screenStatus.textContent = `Screen: ${lastLabel} ${icon} ${short}`;
    } else {
      el.screenStatus.textContent = "Screen: watching…";
    }
  } else {
    el.timeDisplay.textContent = formatTime(state.stopwatch.elapsedMs);
    el.modeBadge.textContent = "STOPWATCH";
  }

  if (!el.cdH.matches(":focus") && !el.cdM.matches(":focus") && !el.cdS.matches(":focus")) {
    if (state.countdown.remainingMs <= 0) {
      const total = state.countdown.inputSeconds;
      el.cdH.value = String(Math.floor(total / 3600)).padStart(2, "0");
      el.cdM.value = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
      el.cdS.value = String(total % 60).padStart(2, "0");
    }
  }
}

let currentState = null;

async function refresh() {
  const { state } = await sendMessage({ type: "GET_STATE" });
  currentState = state;
  render(state);
}

el.modeTabs.addEventListener("click", async (e) => {
  const btn = e.target.closest(".mode-tab");
  if (!btn) return;
  const { state } = await sendMessage({ type: "SET_MODE", mode: btn.dataset.mode });
  currentState = state;
  render(state);
});

el.startBtn.addEventListener("click", async () => {
  if (currentState?.mode === "countdown") {
    await syncCountdownInput();
  }
  const { state } = await sendMessage({ type: "START" });
  currentState = state;
  render(state);
});

el.stopBtn.addEventListener("click", async () => {
  const { state } = await sendMessage({ type: "STOP" });
  currentState = state;
  render(state);
});

el.resetBtn.addEventListener("click", async () => {
  const { state } = await sendMessage({ type: "RESET" });
  currentState = state;
  render(state);
});

el.themeToggle.addEventListener("click", async () => {
  const next = currentState?.settings.theme === "light" ? "dark" : "light";
  const { state } = await sendMessage({ type: "SET_SETTING", key: "theme", value: next });
  currentState = state;
  render(state);
});

el.screenMonitorToggle.addEventListener("change", async () => {
  const { state } = await sendMessage({
    type: "SET_SETTING",
    key: "screenMonitorEnabled",
    value: el.screenMonitorToggle.checked,
  });
  currentState = state;
  render(state);
});

async function syncCountdownInput() {
  const h = parseInt(el.cdH.value, 10) || 0;
  const m = parseInt(el.cdM.value, 10) || 0;
  const s = parseInt(el.cdS.value, 10) || 0;
  await sendMessage({ type: "SET_COUNTDOWN_INPUT", totalSeconds: h * 3600 + m * 60 + s });
}

for (const input of [el.cdH, el.cdM, el.cdS]) {
  input.addEventListener("change", syncCountdownInput);
}

// ---------------------------------------------------------------- Float Timer (Document PiP)

if ("documentPictureInPicture" in window) {
  el.floatBtn.hidden = false;
  el.floatBtn.addEventListener("click", async () => {
    const pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 280,
      height: 170,
    });

    const [markup, styles] = await Promise.all([
      fetch(chrome.runtime.getURL("pip/pip.html")).then((r) => r.text()),
      fetch(chrome.runtime.getURL("pip/pip.css")).then((r) => r.text()),
    ]);

    const styleEl = pipWindow.document.createElement("style");
    styleEl.textContent = styles;
    pipWindow.document.head.append(styleEl);
    pipWindow.document.body.innerHTML = markup;
    pipWindow.document.body.className = document.body.className;

    const scriptEl = pipWindow.document.createElement("script");
    scriptEl.type = "module";
    scriptEl.src = chrome.runtime.getURL("pip/pip.js");
    pipWindow.document.body.append(scriptEl);
  });
}

refresh();
setInterval(refresh, 500);
