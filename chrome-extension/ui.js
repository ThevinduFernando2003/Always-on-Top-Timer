// Shared UI helpers and the timer widget used by the popup, dashboard and floating window.
import { remainingMs, elapsedMs, formatClock, phaseLabel, isFocus } from './lib/timer.js';
import { CATEGORIES, categoryOf } from './lib/categories.js';

export function h(tag, props = {}, ...children) {
  const el = (props && props.doc ? props.doc : document).createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false || k === 'doc') continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export const send = (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra });

export const favicon = (url) => `/_favicon/?pageUrl=${encodeURIComponent(url || 'about:blank')}&size=32`;

export function chip(categoryId, { doc } = {}) {
  const c = categoryOf(categoryId);
  return h('span', { doc, class: 'chip', style: { '--c': c.color } }, h('span', { doc, 'aria-hidden': 'true' }, c.icon), c.label);
}

export function categorySelect(selected, onChange, { includeAuto = false } = {}) {
  const sel = h('select', { class: 'cat-select', 'aria-label': 'Category', onchange: (e) => onChange(e.target.value) },
    includeAuto ? h('option', { value: '' }, 'Automatic') : null,
    CATEGORIES.map((c) => h('option', { value: c.id }, `${c.icon} ${c.label}`)));
  sel.value = selected || '';
  return sel;
}

/** Live state shared by every view on a page. */
export function createStore() {
  const listeners = new Set();
  const store = { state: null, offset: 0 };
  store.refresh = async () => {
    const s = await send('state');
    if (!s || s.error) return;
    store.offset = s.now - Date.now();
    store.state = s;
    listeners.forEach((f) => f(s));
  };
  store.now = () => Date.now() + store.offset;
  store.subscribe = (f) => { listeners.add(f); if (store.state) f(store.state); return () => listeners.delete(f); };
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.timer || changes.current || changes.settings) store.refresh();
  });
  return store;
}

/**
 * The timer widget.
 * @param {HTMLElement} root container to fill
 * @param {object} store from createStore()
 * @param {{compact?: boolean, doc?: Document, onFloat?: Function}} opts
 */
export function mountTimer(root, store, { compact = false, doc = document, onFloat = null } = {}) {
  const H = (tag, props = {}, ...c) => h(tag, { ...props, doc }, ...c);
  const modes = compact ? null : H('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Timer mode' },
    [['pomodoro', 'Pomodoro'], ['countdown', 'Countdown'], ['stopwatch', 'Stopwatch']].map(([id, label]) =>
      H('button', { type: 'button', role: 'radio', 'data-mode': id, onclick: () => send('timer', { action: 'mode', arg: id }) }, label)));
  const phase = H('div', { class: 'phase' });
  const clock = H('div', { class: 'clock', 'aria-live': 'off' });
  const ring = H('div', { class: 'progress' }, H('div', { class: 'progress-fill' }));
  const startBtn = H('button', { type: 'button', class: 'btn primary', onclick: () => {
    const t = store.state?.timer;
    send('timer', { action: t && t.status === 'running' ? 'pause' : 'start' });
  } });
  const resetBtn = H('button', { type: 'button', class: 'btn', onclick: () => send('timer', { action: 'reset' }) }, 'Reset');
  const skipBtn = compact ? null : H('button', { type: 'button', class: 'btn', title: 'Skip to the next phase', onclick: () => send('timer', { action: 'skip' }) }, 'Skip');
  const minutes = compact ? null : H('input', { type: 'number', min: '1', max: '1440', class: 'minutes', 'aria-label': 'Countdown minutes',
    onchange: (e) => send('timer', { action: 'countdown', arg: Number(e.target.value) || 5 }) });
  const minutesRow = compact ? null : H('label', { class: 'minutes-row' }, 'Minutes: ', minutes);
  const floatBtn = onFloat ? H('button', { type: 'button', class: 'btn', title: 'A small timer window that stays on top of all your apps', onclick: onFloat }, '⧉ Float on top') : null;
  const focus = H('div', { class: 'focus-note' });

  root.replaceChildren(...[modes, phase, clock, ring, minutesRow, H('div', { class: 'controls' }, startBtn, resetBtn, skipBtn, floatBtn), focus].filter(Boolean));
  root.classList.add('timer', compact ? 'compact' : 'full');

  let lastDone = false;
  function paint() {
    const s = store.state;
    if (!s) return;
    const t = s.timer;
    const now = store.now();
    if (modes) for (const b of modes.children) b.classList.toggle('active', b.dataset.mode === t.mode);
    phase.textContent = phaseLabel(t);
    const ms = t.mode === 'stopwatch' ? elapsedMs(t, now) : remainingMs(t, now);
    clock.textContent = formatClock(ms);
    root.dataset.phase = t.mode === 'pomodoro' ? t.phase : t.mode;
    root.dataset.status = t.status;
    const frac = t.mode === 'stopwatch' ? (ms % 60000) / 60000 : t.durationMs ? 1 - ms / t.durationMs : 0;
    ring.firstChild.style.width = `${Math.min(100, Math.max(0, frac * 100)).toFixed(2)}%`;
    startBtn.textContent = t.status === 'running' ? 'Pause' : t.status === 'paused' ? 'Resume' : 'Start';
    if (skipBtn) skipBtn.hidden = t.mode !== 'pomodoro';
    if (minutesRow) {
      minutesRow.hidden = !(t.mode === 'countdown' && (t.status === 'idle' || t.status === 'done'));
      if (doc.activeElement !== minutes) minutes.value = Math.round(t.durationMs / 60000) || s.settings.timer.countdownMin;
    }
    focus.textContent = isFocus(t)
      ? '🎯 Focus on: distracting sites will remind you, not-suitable sites are blocked.'
      : t.status === 'running' ? '☕ Break: browse freely.' : '';
    const done = t.status === 'running' && t.mode !== 'stopwatch' && ms <= 0;
    if (done && !lastDone) send('timerCheck');
    lastDone = done;
  }
  const unsub = store.subscribe(paint);
  const iv = setInterval(paint, 250);
  return () => { unsub(); clearInterval(iv); };
}

export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2800);
}

/** Open the always-on-top floating timer (Document Picture-in-Picture). Must run from a click. */
export async function openFloating(store) {
  if (!('documentPictureInPicture' in window)) {
    toast('Floating windows need Chrome 116 or newer.');
    return null;
  }
  const pip = await window.documentPictureInPicture.requestWindow({ width: 280, height: 190 });
  const link = pip.document.createElement('link');
  link.rel = 'stylesheet';
  link.href = chrome.runtime.getURL('ui.css');
  pip.document.head.append(link);
  pip.document.title = 'Focus Timer';
  pip.document.body.className = 'pip';
  const box = pip.document.createElement('div');
  const site = pip.document.createElement('div');
  site.className = 'pip-site';
  pip.document.body.append(box, site);
  const stop = mountTimer(box, store, { compact: true, doc: pip.document });
  const unsub = store.subscribe((s) => {
    const r = s.current?.result;
    site.replaceChildren(...(r ? [chip(r.category, { doc: pip.document }), pip.document.createTextNode(` ${r.host || ''}`)] : []));
  });
  pip.addEventListener('pagehide', () => { stop(); unsub(); });
  return pip;
}
