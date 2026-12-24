import { h, send, chip, favicon, categorySelect, createStore, mountTimer, openFloating, toast } from './ui.js';
import { CATEGORIES, categoryOf } from './lib/categories.js';
import { summarize, dayKey, lastDays, focusScore, formatDuration } from './lib/stats.js';

const $ = (id) => document.getElementById(id);
const store = createStore();
const float = () => openFloating(store).then((w) => { if (w) $('float-prompt').hidden = true; }).catch((e) => toast(`Could not float the timer: ${e.message}`));
mountTimer($('timer'), store, { onFloat: float });

if (location.hash === '#welcome') $('welcome').hidden = false;
if (location.hash === '#float') $('float-prompt').hidden = false;
$('welcome-close').addEventListener('click', () => { $('welcome').hidden = true; history.replaceState(null, '', 'dashboard.html'); });
$('float-now').addEventListener('click', float);

/* ---------- today & week ---------- */
async function renderStats() {
  const stats = await send('stats');
  const now = Date.now();
  const today = summarize(stats, [dayKey(now)]);
  $('today-bar').replaceChildren(...CATEGORIES.filter((c) => today.byCategory[c.id]).map((c) =>
    h('span', { title: `${c.label}: ${formatDuration(today.byCategory[c.id])}`, style: { width: `${(today.byCategory[c.id] / today.total) * 100}%`, background: c.color } })));
  const rows = CATEGORIES.filter((c) => today.byCategory[c.id]).sort((a, b) => today.byCategory[b.id] - today.byCategory[a.id]);
  $('today-list').replaceChildren(...rows.map((c) => h('li', {},
    chip(c.id), h('span', { class: 'dur' }, formatDuration(today.byCategory[c.id])),
    h('span', { class: 'sites' }, (today.topSites[c.id] || []).slice(0, 4).map((s) => `${s.host} ${formatDuration(s.seconds)}`).join(' · ')))));
  if (!rows.length) $('today-list').append(h('li', { class: 'muted' }, 'No browsing recorded yet today.'));
  const score = focusScore(today.byCategory);
  $('score').textContent = score == null ? '' : `Focus score ${score}%`;
  $('score').title = 'Share of time on Educational, Research and Work sites compared with Entertainment, Social, Shopping and Not Suitable';

  const days = lastDays(7, now);
  const sums = days.map((d) => summarize(stats, [d]));
  const max = Math.max(1, ...sums.map((s) => s.total));
  $('week').replaceChildren(...days.map((d, i) => {
    const s = sums[i];
    const label = new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'short' });
    return h('div', { class: 'day' },
      h('span', { class: 'small muted' }, s.total ? formatDuration(s.total) : ''),
      h('div', { class: 'stack', style: { height: `${Math.max(2, (s.total / max) * 150)}px` } },
        CATEGORIES.filter((c) => s.byCategory[c.id]).map((c) => h('span', { title: `${c.label}: ${formatDuration(s.byCategory[c.id])}`, style: { flex: `${s.byCategory[c.id]} 0 0`, background: c.color } }))),
      h('span', { class: 'day-label' }, label));
  }));
}

/* ---------- open tabs grouped by category ---------- */
async function renderTabs() {
  const tabs = await send('tabs');
  const groups = new Map(CATEGORIES.map((c) => [c.id, []]));
  for (const t of tabs) groups.get(t.result.category)?.push(t);
  const box = $('tab-groups');
  box.replaceChildren();
  for (const c of CATEGORIES) {
    const list = groups.get(c.id);
    if (!list.length) continue;
    const distracting = ['entertainment', 'social', 'shopping', 'not_suitable'].includes(c.id);
    box.append(h('div', { class: 'group', style: { '--c': c.color } },
      h('div', { class: 'group-head' }, chip(c.id), h('span', { class: 'small muted' }, `${list.length} ${list.length === 1 ? 'tab' : 'tabs'}`),
        distracting ? h('button', { class: 'btn small danger', type: 'button', onclick: () => closeTabs(list.map((t) => t.id), c.label) }, 'Close all') : null),
      h('ul', { class: 'tabs' }, list.map((t) => h('li', {},
        h('img', { src: favicon(t.url), width: 16, height: 16, alt: '' }),
        h('span', { class: 'tab-text', title: `${t.title}\n${t.url}`, onclick: () => send('focusTab', { id: t.id, windowId: t.windowId }) },
          h('span', { class: 'tab-title' }, t.title || t.url), h('span', { class: 'tab-why' }, t.result.reason)),
        h('span', { class: 'tab-actions' },
          /^https?:/.test(t.url || '') ? categorySelect(t.result.category, async (cat) => { await send('setOverride', { url: t.url, category: cat }); toast(`Saved: ${t.result.host} is now ${categoryOf(cat).label}`); renderTabs(); renderOverrides(); }) : null,
          h('button', { class: 'icon-btn', type: 'button', title: 'Close tab', 'aria-label': 'Close tab', onclick: () => closeTabs([t.id]) }, '✕')))))));
  }
}

async function closeTabs(ids, label) {
  if (ids.length > 1 && !confirm(`Close ${ids.length} ${label} tabs?`)) return;
  await send('closeTabs', { ids });
  toast(`Closed ${ids.length} ${ids.length === 1 ? 'tab' : 'tabs'}. Press Ctrl+Shift+T to reopen.`);
  renderTabs();
}

/* ---------- guide ---------- */
$('guide').replaceChildren(...CATEGORIES.map((c) => h('div', {}, chip(c.id), c.blurb)));

/* ---------- settings ---------- */
const ACTIONS = [['allow', 'Allow'], ['nudge', 'Remind me'], ['block', 'Block']];
function renderSettings(s) {
  const f = $('settings');
  for (const k of ['workMin', 'breakMin', 'longBreakMin', 'longEvery']) if (document.activeElement !== f[k]) f[k].value = s.timer[k];
  f.autoStartNext.checked = s.timer.autoStartNext;
  f.sound.checked = s.sound;
  f.tracking.checked = s.tracking;
  f.alwaysBlockNotSuitable.checked = s.alwaysBlockNotSuitable;
  $('actions').replaceChildren(...CATEGORIES.map((c) => {
    const sel = h('select', { name: `action-${c.id}`, 'aria-label': `${c.label} during focus` }, ACTIONS.map(([v, l]) => h('option', { value: v }, l)));
    sel.value = s.actions[c.id] || 'allow';
    return h('label', {}, chip(c.id), sel);
  }));
}

$('settings').addEventListener('change', async () => {
  const f = $('settings');
  const num = (k, lo, hi) => Math.min(hi, Math.max(lo, Number(f[k].value) || lo));
  const actions = Object.fromEntries(CATEGORIES.map((c) => [c.id, f[`action-${c.id}`].value]));
  await send('saveSettings', { settings: {
    timer: { workMin: num('workMin', 1, 180), breakMin: num('breakMin', 1, 60), longBreakMin: num('longBreakMin', 1, 120), longEvery: num('longEvery', 2, 12), autoStartNext: f.autoStartNext.checked },
    sound: f.sound.checked, tracking: f.tracking.checked, alwaysBlockNotSuitable: f.alwaysBlockNotSuitable.checked, actions,
  } });
  toast('Settings saved.');
});
$('test-sound').addEventListener('click', () => send('playTest'));
$('clear-stats').addEventListener('click', async () => {
  if (!confirm('Delete all recorded browsing time?')) return;
  await send('clearStats');
  renderStats();
  toast('History cleared.');
});

async function renderOverrides() {
  const o = await send('overrides');
  const ul = $('overrides');
  const entries = Object.entries(o);
  ul.replaceChildren(...entries.map(([key, cat]) => h('li', {}, chip(cat), h('span', {}, key),
    h('button', { class: 'btn small', type: 'button', onclick: async () => { await send('removeOverride', { key }); renderOverrides(); renderTabs(); } }, 'Undo'))));
  if (!entries.length) ul.append(h('li', { class: 'muted small' }, 'None yet. Change a site’s category from the popup or the tab list and it will show here.'));
}

let settingsShown = false;
store.subscribe((s) => { if (!settingsShown) { renderSettings(s.settings); settingsShown = true; } });
$('tabs-refresh').addEventListener('click', renderTabs);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'complete' || info.title) scheduleTabs(); });
chrome.tabs.onRemoved.addListener(() => scheduleTabs());
let tabTimer;
function scheduleTabs() { clearTimeout(tabTimer); tabTimer = setTimeout(renderTabs, 400); }

store.refresh();
renderStats();
renderTabs();
renderOverrides();
setInterval(renderStats, 60000);
