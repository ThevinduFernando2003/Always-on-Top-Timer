// Background service worker: runs the timer, classifies the active tab, tracks time per category
// and applies your focus rules (nudge or block) while a focus session is running.
import { classify, createModel, overrideKey } from './lib/classify.js';
import { categoryOf } from './lib/categories.js';
import { DEFAULT_TIMER_SETTINGS, initialTimer, start, pause, reset, setMode, setCountdown, complete, isFocus, remainingMs, phaseLabel } from './lib/timer.js';
import { addTime, prune } from './lib/stats.js';

export const DEFAULT_SETTINGS = {
  timer: DEFAULT_TIMER_SETTINGS,
  // What happens on each kind of site while you are focusing: allow | nudge | block
  actions: {
    educational: 'allow', research: 'allow', work: 'allow', news: 'allow', other: 'allow',
    social: 'nudge', entertainment: 'nudge', shopping: 'nudge', not_suitable: 'block',
  },
  alwaysBlockNotSuitable: false,
  tracking: true,
  sound: true,
  keepDays: 60,
};

const local = chrome.storage.local;
const session = chrome.storage.session;
const NUDGE_EVERY_MS = 3 * 60000;
const recentNudges = new Map();

/* ---------- state helpers ---------- */
let modelPromise = null;
function getModel() {
  modelPromise ||= fetch(chrome.runtime.getURL('lib/model.json')).then((r) => r.json()).then(createModel).catch(() => null);
  return modelPromise;
}

async function getSettings() {
  const { settings } = await local.get('settings');
  const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  s.timer = { ...DEFAULT_TIMER_SETTINGS, ...(settings?.timer || {}) };
  s.actions = { ...DEFAULT_SETTINGS.actions, ...(settings?.actions || {}) };
  return s;
}

async function getTimer() {
  const { timer } = await local.get('timer');
  return timer || initialTimer((await getSettings()).timer);
}

async function getOverrides() {
  return (await local.get('overrides')).overrides || {};
}

async function classifyPage(url, title) {
  const [model, overrides] = await Promise.all([getModel(), getOverrides()]);
  return classify({ url, title }, { model, overrides });
}

/* ---------- timer ---------- */
async function saveTimer(timer) {
  await local.set({ timer });
  await chrome.alarms.clear('timer-end');
  if (timer.status === 'running' && timer.mode !== 'stopwatch') {
    await chrome.alarms.create('timer-end', { when: Math.max(Date.now() + 500, timer.endsAt) });
  }
  await updateBadge();
}

async function timerAction(action, arg) {
  const s = await getSettings();
  const t = await getTimer();
  const now = Date.now();
  const next = {
    start: () => start(t, now), pause: () => pause(t, now), reset: () => reset(t, s.timer),
    mode: () => setMode(t, arg, s.timer), countdown: () => setCountdown(t, arg, s.timer),
    skip: () => (t.mode === 'pomodoro' ? complete({ ...t, status: 'running', endsAt: now }, now, s.timer).timer : t),
  }[action];
  if (!next) return t;
  const timer = next();
  await saveTimer(timer);
  if (action === 'start' && isFocus(timer)) checkActiveTab();
  return timer;
}

async function checkTimerEnd() {
  const t = await getTimer();
  if (t.status !== 'running' || t.mode === 'stopwatch' || remainingMs(t, Date.now()) > 1000) return;
  const s = await getSettings();
  const { timer, event } = complete(t, Date.now(), s.timer);
  await saveTimer(timer);
  const text = {
    countdown_done: ['Time’s up!', 'Your countdown has finished.'],
    work_done: ['Focus round done. Take a break!', `${phaseLabel(timer)}: ${Math.round(timer.durationMs / 60000)} minutes. Stand up, stretch, drink some water.`],
    break_done: ['Break over. Back to focus!', `Round ${timer.cycle} starts now.`],
  }[event];
  chrome.notifications.create(`timer-${Date.now()}`, { type: 'basic', iconUrl: 'icons/icon128.png', title: text[0], message: text[1], priority: 2 });
  if (s.sound) playSound('alarm');
  if (event === 'break_done') checkActiveTab();
}

/* ---------- sound (offscreen document) ---------- */
async function playSound(name) {
  try {
    const exists = (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;
    if (!exists) {
      await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Play the timer alarm and focus reminders' });
    }
    await chrome.runtime.sendMessage({ type: 'offscreen-play', sound: name });
  } catch (e) {
    console.warn('sound failed', e);
  }
}

/* ---------- badge ---------- */
async function updateBadge(result) {
  const t = await getTimer();
  if (t.status === 'running' || t.status === 'paused') {
    const ms = t.mode === 'stopwatch' ? 0 : remainingMs(t, Date.now());
    const text = t.mode === 'stopwatch' ? '⏱' : t.status === 'paused' ? '❚❚' : `${Math.ceil(ms / 60000)}m`;
    const color = t.status === 'paused' ? '#64748b' : t.mode === 'pomodoro' && t.phase !== 'work' ? '#2563eb' : '#0d9488';
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    return;
  }
  const r = result || (await session.get('current')).current?.result;
  const c = r ? categoryOf(r.category) : null;
  await chrome.action.setBadgeText({ text: c ? c.short : '' });
  if (c) await chrome.action.setBadgeBackgroundColor({ color: c.color });
}

/* ---------- active tab, tracking and focus rules ---------- */
let idleState = 'active';

async function flushTracking(now = Date.now(), keepGoing = true) {
  const { current } = await session.get('current');
  if (!current || !current.tracking) return;
  const s = await getSettings();
  if (s.tracking && current.result?.host) {
    const { stats = {} } = await local.get('stats');
    addTime(stats, current.result.host, current.result.category, current.since, now);
    prune(stats, s.keepDays, now);
    await local.set({ stats });
  }
  await session.set({ current: keepGoing ? { ...current, since: now } : { ...current, tracking: false } });
}

async function checkActiveTab() {
  const now = Date.now();
  await flushTracking(now, false);
  const win = await chrome.windows.getLastFocused().catch(() => null);
  const [tab] = win?.focused ? await chrome.tabs.query({ active: true, windowId: win.id }) : [];
  if (!tab) { await session.set({ current: null }); return updateBadge(null); }
  const result = await classifyPage(tab.url || tab.pendingUrl || '', tab.title);
  const trackable = /^https?:/.test(tab.url || '') && idleState === 'active';
  await session.set({ current: { tabId: tab.id, url: tab.url, title: tab.title, result, since: now, tracking: trackable } });
  await updateBadge(result);
  await applyRules(tab, result, true);
}

async function applyRules(tab, result, isActive) {
  if (!/^https?:/.test(tab.url || '')) return;
  const s = await getSettings();
  const t = await getTimer();
  let action = isFocus(t) ? s.actions[result.category] || 'allow' : 'allow';
  if (result.category === 'not_suitable' && s.alwaysBlockNotSuitable) action = 'block';
  if (action === 'allow') return;
  const { allow = {} } = await session.get('allow');
  if ((allow[result.host] || 0) > Date.now()) return;

  const c = categoryOf(result.category);
  if (action === 'block') {
    const q = new URLSearchParams({ url: tab.url, cat: result.category, reason: result.reason, host: result.host });
    await chrome.tabs.update(tab.id, { url: chrome.runtime.getURL(`blocked.html?${q}`) });
    return;
  }
  if (action === 'nudge' && isActive) {
    // Page loads fire several events at once; claim the reminder synchronously so only one is shown.
    if ((recentNudges.get(result.host) || 0) > Date.now() - NUDGE_EVERY_MS) return;
    recentNudges.set(result.host, Date.now());
    const { nudged = {} } = await session.get('nudged');
    if ((nudged[result.host] || 0) > Date.now() - NUDGE_EVERY_MS) return;
    nudged[result.host] = Date.now();
    const left = t.mode === 'stopwatch' ? '' : ` ${Math.ceil(remainingMs(t, Date.now()) / 60000)} min of focus left.`;
    const id = `nudge-${tab.id}-${Date.now()}`;
    const { notes = {} } = await session.get('notes');
    notes[id] = { tabId: tab.id, url: tab.url };
    await session.set({ nudged, notes });
    chrome.notifications.create(id, {
      type: 'basic', iconUrl: 'icons/icon128.png', priority: 1,
      title: `${c.icon} ${c.label} during focus time`,
      message: `${result.host}: ${result.reason}.${left}`,
      buttons: [{ title: 'Close this tab' }, { title: 'It’s for study / work' }],
    });
    if (s.sound) playSound('nudge');
  }
}

chrome.tabs.onActivated.addListener(() => checkActiveTab());
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!info.url && !info.title && info.status !== 'complete') return;
  if (tab.active) return checkActiveTab();
  if (info.url) {
    const result = await classifyPage(tab.url, tab.title);
    applyRules(tab, result, false); // background tabs: only blocking applies
  }
});
chrome.windows.onFocusChanged.addListener(() => checkActiveTab());
chrome.idle.setDetectionInterval(120);
chrome.idle.onStateChanged.addListener((state) => { idleState = state; checkActiveTab(); });

chrome.notifications.onButtonClicked.addListener(async (id, button) => {
  const { notes = {} } = await session.get('notes');
  const note = notes[id];
  chrome.notifications.clear(id);
  if (!note) return;
  if (button === 0) chrome.tabs.remove(note.tabId).catch(() => {});
  if (button === 1) await setOverride(note.url, 'educational');
});

async function setOverride(url, category) {
  const key = overrideKey(url);
  if (!key) return;
  const overrides = await getOverrides();
  if (category) overrides[key] = category; else delete overrides[key];
  await local.set({ overrides });
  await checkActiveTab();
}

/* ---------- alarms & lifecycle ---------- */
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'timer-end') await checkTimerEnd();
  if (a.name === 'heartbeat') {
    await flushTracking();
    await checkTimerEnd();
    await updateBadge();
  }
});

async function boot() {
  await chrome.alarms.create('heartbeat', { periodInMinutes: 0.5 });
  const t = await getTimer();
  await saveTimer(t);
  await checkActiveTab();
}
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await boot();
  if (reason === 'install') chrome.tabs.create({ url: 'dashboard.html#welcome' });
});
chrome.runtime.onStartup.addListener(boot);

/* ---------- messages from the popup, dashboard and blocked page ---------- */
async function allTabs() {
  const tabs = await chrome.tabs.query({});
  return Promise.all(tabs.map(async (t) => ({
    id: t.id, windowId: t.windowId, title: t.title, url: t.url, active: t.active,
    result: await classifyPage(t.url || '', t.title),
  })));
}

const handlers = {
  async state() {
    const [timer, settings, { current }] = await Promise.all([getTimer(), getSettings(), session.get('current')]);
    return { timer, settings, current, now: Date.now() };
  },
  timer: (m) => timerAction(m.action, m.arg),
  timerCheck: () => checkTimerEnd(),
  async classify(m) { return classifyPage(m.url, m.title); },
  async setOverride(m) { await setOverride(m.url, m.category); return getOverrides(); },
  async removeOverride(m) { const o = await getOverrides(); delete o[m.key]; await local.set({ overrides: o }); await checkActiveTab(); return o; },
  overrides: () => getOverrides(),
  async stats() { await flushTracking(); return (await local.get('stats')).stats || {}; },
  async clearStats() { await local.set({ stats: {} }); return true; },
  tabs: () => allTabs(),
  async closeTabs(m) { await chrome.tabs.remove(m.ids); return true; },
  async focusTab(m) { await chrome.tabs.update(m.id, { active: true }); await chrome.windows.update(m.windowId, { focused: true }); return true; },
  async saveSettings(m) {
    const s = await getSettings();
    const next = { ...s, ...m.settings, timer: { ...s.timer, ...(m.settings.timer || {}) }, actions: { ...s.actions, ...(m.settings.actions || {}) } };
    await local.set({ settings: next });
    const t = await getTimer();
    if (t.status === 'idle') await saveTimer(initialTimer(next.timer, t.mode));
    return next;
  },
  async allowFor(m) {
    const { allow = {} } = await session.get('allow');
    allow[m.host] = Date.now() + m.minutes * 60000;
    await session.set({ allow });
    return true;
  },
  async playTest() { await playSound('alarm'); return true; },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !handlers[msg?.type]) return false;
  Promise.resolve(handlers[msg.type](msg)).then(reply, (e) => reply({ error: String(e?.message || e) }));
  return true;
});

boot();
