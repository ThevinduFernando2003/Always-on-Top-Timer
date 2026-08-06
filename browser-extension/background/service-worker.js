// Background service worker: the timer state machine, tab-title monitoring,
// alarms, and notifications. MV3 service workers are suspended when idle,
// so all state lives in chrome.storage.local and remaining time is always
// computed from a stored endTimestamp -- never decremented in-process here.
//
// Mode-switch semantics deliberately mirror the desktop app's fix (see
// INTERNAL_ARCHITECTURE.md, "Round 2"): switching the active mode only
// pauses whichever mode was running (freezing its remaining time) -- only
// Stop or Reset change the stored values.

import { classify } from "../classifier/classify.js";

const ENTERTAINMENT_HOLD_MS = 4000; // must stay entertainment this long before alerting
const BADGE_REFRESH_ALARM = "badge-refresh";
const COUNTDOWN_ALARM = "countdown-complete";
const POMODORO_ALARM = "pomodoro-complete";

const DEFAULT_STATE = {
  mode: "countdown",
  countdown: { remainingMs: 0, running: false, endTimestamp: null, inputSeconds: 300 },
  pomodoro: {
    phase: "work",
    remainingMs: 25 * 60 * 1000,
    running: false,
    endTimestamp: null,
    workSec: 25 * 60,
    breakSec: 5 * 60,
  },
  stopwatch: { elapsedMs: 0, running: false, startTimestamp: null },
  settings: { screenMonitorEnabled: true, theme: "dark" },
  screenMonitor: { lastLabel: null, lastTitle: "", entertainmentSince: null, alertActive: false },
};

let modelPromise = null;
function loadModel() {
  if (!modelPromise) {
    modelPromise = fetch(chrome.runtime.getURL("classifier/model.json"))
      .then((r) => r.json())
      .catch(() => null);
  }
  return modelPromise;
}

async function getState() {
  const { state } = await chrome.storage.local.get("state");
  return state || structuredClone(DEFAULT_STATE);
}

async function setState(state) {
  await chrome.storage.local.set({ state });
}

function liveSnapshot(state) {
  // Returns a copy with remaining/elapsed values resolved to "now" for
  // display, without mutating the stored (authoritative-when-paused) state.
  const snap = structuredClone(state);
  const now = Date.now();
  if (snap.countdown.running && snap.countdown.endTimestamp) {
    snap.countdown.remainingMs = Math.max(0, snap.countdown.endTimestamp - now);
  }
  if (snap.pomodoro.running && snap.pomodoro.endTimestamp) {
    snap.pomodoro.remainingMs = Math.max(0, snap.pomodoro.endTimestamp - now);
  }
  if (snap.stopwatch.running && snap.stopwatch.startTimestamp) {
    snap.stopwatch.elapsedMs += now - snap.stopwatch.startTimestamp;
  }
  return snap;
}

async function pauseActiveMode(state) {
  if (state.countdown.running) {
    state.countdown.remainingMs = Math.max(0, state.countdown.endTimestamp - Date.now());
    state.countdown.running = false;
    state.countdown.endTimestamp = null;
    await chrome.alarms.clear(COUNTDOWN_ALARM);
  }
  if (state.pomodoro.running) {
    state.pomodoro.remainingMs = Math.max(0, state.pomodoro.endTimestamp - Date.now());
    state.pomodoro.running = false;
    state.pomodoro.endTimestamp = null;
    await chrome.alarms.clear(POMODORO_ALARM);
    await stopScreenMonitorAlert(state);
  }
  if (state.stopwatch.running) {
    state.stopwatch.elapsedMs += Date.now() - state.stopwatch.startTimestamp;
    state.stopwatch.running = false;
    state.stopwatch.startTimestamp = null;
  }
}

async function stopScreenMonitorAlert(state) {
  state.screenMonitor.entertainmentSince = null;
  if (state.screenMonitor.alertActive) {
    state.screenMonitor.alertActive = false;
    await chrome.notifications.clear("entertainment-alert");
  }
}

// ---------------------------------------------------------------- Actions

async function handleSetMode(state, { mode }) {
  await pauseActiveMode(state);
  state.mode = mode;
  return state;
}

async function handleStart(state) {
  const now = Date.now();
  if (state.mode === "countdown" && !state.countdown.running) {
    if (state.countdown.remainingMs <= 0) {
      if (!(state.countdown.inputSeconds > 0)) return state;
      state.countdown.remainingMs = state.countdown.inputSeconds * 1000;
    }
    state.countdown.running = true;
    state.countdown.endTimestamp = now + state.countdown.remainingMs;
    await chrome.alarms.create(COUNTDOWN_ALARM, { when: state.countdown.endTimestamp });
  } else if (state.mode === "pomodoro" && !state.pomodoro.running) {
    state.pomodoro.running = true;
    state.pomodoro.endTimestamp = now + state.pomodoro.remainingMs;
    await chrome.alarms.create(POMODORO_ALARM, { when: state.pomodoro.endTimestamp });
  } else if (state.mode === "stopwatch" && !state.stopwatch.running) {
    state.stopwatch.running = true;
    state.stopwatch.startTimestamp = now;
  }
  return state;
}

async function handleStop(state) {
  await pauseActiveMode(state);
  return state;
}

async function handleReset(state) {
  await pauseActiveMode(state);
  if (state.mode === "countdown") {
    state.countdown.remainingMs = 0;
  } else if (state.mode === "pomodoro") {
    state.pomodoro.phase = "work";
    state.pomodoro.remainingMs = state.pomodoro.workSec * 1000;
  } else {
    state.stopwatch.elapsedMs = 0;
  }
  return state;
}

async function handleSetCountdownInput(state, { totalSeconds }) {
  state.countdown.inputSeconds = Math.max(0, Math.floor(totalSeconds));
  return state;
}

async function handleSetSetting(state, { key, value }) {
  state.settings[key] = value;
  return state;
}

// ---------------------------------------------------------------- Alarms

async function playSound(sound) {
  const hasDoc = await chrome.offscreen.hasDocument?.();
  if (!hasDoc) {
    await chrome.offscreen.createDocument({
      url: "offscreen/offscreen.html",
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Play timer alert tones",
    });
  }
  chrome.runtime.sendMessage({ type: "PLAY_SOUND", sound }).catch(() => {});
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const state = await getState();

  if (alarm.name === COUNTDOWN_ALARM) {
    state.countdown.running = false;
    state.countdown.remainingMs = 0;
    state.countdown.endTimestamp = null;
    await playSound("alarm");
    chrome.notifications.create("countdown-complete", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Timer",
      message: "Time's up!",
    });
  } else if (alarm.name === POMODORO_ALARM) {
    state.pomodoro.running = false;
    state.pomodoro.endTimestamp = null;
    await stopScreenMonitorAlert(state);
    await playSound("alarm");
    if (state.pomodoro.phase === "work") {
      chrome.notifications.create("pomodoro-complete", {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "Pomodoro",
        message: `${state.pomodoro.workSec / 60}-minute work session complete! Take a ${
          state.pomodoro.breakSec / 60
        }-minute break.`,
      });
      state.pomodoro.phase = "break";
      state.pomodoro.remainingMs = state.pomodoro.breakSec * 1000;
      state.pomodoro.running = true;
      state.pomodoro.endTimestamp = Date.now() + state.pomodoro.remainingMs;
      await chrome.alarms.create(POMODORO_ALARM, { when: state.pomodoro.endTimestamp });
    } else {
      chrome.notifications.create("pomodoro-complete", {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "Pomodoro",
        message: `Break is over! Ready for another ${state.pomodoro.workSec / 60}-minute session?`,
      });
      state.pomodoro.phase = "work";
      state.pomodoro.remainingMs = state.pomodoro.workSec * 1000;
      // Matches the desktop app: after a full work+break cycle, Pomodoro
      // waits for the user to press Start again rather than auto-continuing.
    }
  } else if (alarm.name === BADGE_REFRESH_ALARM) {
    await refreshBadge(state);
  }

  await setState(state);
});

async function refreshBadge(state) {
  const snap = liveSnapshot(state);
  let ms = 0;
  let color = "#2dd4bf";
  if (state.mode === "countdown" && state.countdown.running) {
    ms = snap.countdown.remainingMs;
  } else if (state.mode === "pomodoro" && state.pomodoro.running) {
    ms = snap.pomodoro.remainingMs;
    color = state.pomodoro.phase === "work" ? "#2dd4bf" : "#34d399";
  }
  if (ms > 0) {
    const mins = Math.ceil(ms / 60000);
    chrome.action.setBadgeText({ text: `${mins}m` });
    chrome.action.setBadgeBackgroundColor({ color });
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}

chrome.alarms.create(BADGE_REFRESH_ALARM, { periodInMinutes: 1 });

// ---------------------------------------------------------------- Tab monitoring

async function handleTabTitleChange(title) {
  const state = await getState();
  if (
    state.mode !== "pomodoro" ||
    !state.pomodoro.running ||
    state.pomodoro.phase !== "work" ||
    !state.settings.screenMonitorEnabled
  ) {
    return;
  }

  const model = await loadModel();
  const label = classify(title || "", model);
  state.screenMonitor.lastLabel = label;
  state.screenMonitor.lastTitle = title || "";

  const now = Date.now();
  if (label === "entertainment") {
    if (state.screenMonitor.entertainmentSince === null) {
      state.screenMonitor.entertainmentSince = now;
    } else if (
      now - state.screenMonitor.entertainmentSince >= ENTERTAINMENT_HOLD_MS &&
      !state.screenMonitor.alertActive
    ) {
      state.screenMonitor.alertActive = true;
      await playSound("nudge");
      chrome.notifications.create("entertainment-alert", {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "Focus Alert",
        message: `Entertainment detected: ${(title || "").slice(0, 80)}`,
        buttons: [{ title: "Actually Educational" }, { title: "Actually Neutral" }],
        requireInteraction: true,
      });
    }
  } else {
    await stopScreenMonitorAlert(state);
  }

  await setState(state);
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await handleTabTitleChange(tab.title);
  } catch {
    // tab may have closed between the event and chrome.tabs.get -- ignore
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.title !== undefined && tab.active) {
    handleTabTitleChange(changeInfo.title);
  }
});

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (notificationId !== "entertainment-alert") return;
  const state = await getState();
  const label = buttonIndex === 0 ? "educational" : "neutral";
  const { feedback = [] } = await chrome.storage.local.get("feedback");
  feedback.push({ title: state.screenMonitor.lastTitle, label, timestamp: Date.now() });
  await chrome.storage.local.set({ feedback });
  await stopScreenMonitorAlert(state);
  await setState(state);
  chrome.notifications.clear("entertainment-alert");
});

// ---------------------------------------------------------------- Messaging

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    const state = await getState();
    switch (message.type) {
      case "GET_STATE":
        sendResponse({ state: liveSnapshot(state) });
        return;
      case "SET_MODE":
        await setState(await handleSetMode(state, message));
        break;
      case "START":
        await setState(await handleStart(state));
        break;
      case "STOP":
        await setState(await handleStop(state));
        break;
      case "RESET":
        await setState(await handleReset(state));
        break;
      case "SET_COUNTDOWN_INPUT":
        await setState(await handleSetCountdownInput(state, message));
        break;
      case "SET_SETTING":
        await setState(await handleSetSetting(state, message));
        break;
      default:
        break;
    }
    await refreshBadge(state);
    sendResponse({ state: liveSnapshot(state) });
  })();
  return true; // keep the message channel open for the async response
});

chrome.runtime.onInstalled.addListener(async () => {
  const { state } = await chrome.storage.local.get("state");
  if (!state) await setState(structuredClone(DEFAULT_STATE));
});
