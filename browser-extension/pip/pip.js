// Runs inside the Document Picture-in-Picture window (see popup.js's Float
// Timer button). Same-origin as the extension popup (chrome-extension://),
// so it has the same chrome.runtime messaging access. Polls state and
// reflects whichever mode is currently active -- it doesn't duplicate any
// timer logic, same thin-view principle as popup.js.

function formatTime(totalMs) {
  const totalSeconds = Math.max(0, Math.floor(totalMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

const timeEl = document.getElementById("pip-time");
const phaseEl = document.getElementById("pip-phase");
const badgeEl = document.getElementById("pip-badge");
const startBtn = document.getElementById("pip-start");
const stopBtn = document.getElementById("pip-stop");

function render(state) {
  document.body.classList.toggle("theme-light", state.settings.theme === "light");

  if (state.mode === "countdown") {
    badgeEl.textContent = "TIMER";
    timeEl.textContent = formatTime(state.countdown.remainingMs);
    phaseEl.textContent = state.countdown.running ? "Running" : "Paused";
  } else if (state.mode === "pomodoro") {
    badgeEl.textContent = "POMODORO";
    timeEl.textContent = formatTime(state.pomodoro.remainingMs);
    phaseEl.textContent = state.pomodoro.phase === "work" ? "Work Session" : "Break";
  } else {
    badgeEl.textContent = "STOPWATCH";
    timeEl.textContent = formatTime(state.stopwatch.elapsedMs);
    phaseEl.textContent = state.stopwatch.running ? "Running" : "Paused";
  }
}

async function refresh() {
  const { state } = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  render(state);
}

startBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "START" });
  refresh();
});

stopBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "STOP" });
  refresh();
});

refresh();
setInterval(refresh, 500);
