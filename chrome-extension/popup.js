import { h, send, chip, favicon, categorySelect, createStore, mountTimer } from './ui.js';
import { CATEGORIES } from './lib/categories.js';
import { summarize, dayKey, focusScore, formatDuration } from './lib/stats.js';

const $ = (id) => document.getElementById(id);
const store = createStore();
mountTimer($('timer'), store);

$('open-dash').addEventListener('click', () => { chrome.tabs.create({ url: 'dashboard.html' }); window.close(); });
// The floating window must be opened from a page that stays open, so it starts from the dashboard.
$('float').addEventListener('click', () => { chrome.tabs.create({ url: 'dashboard.html#float' }); window.close(); });

const CONF = { high: 'Sure', medium: 'Fairly sure', low: 'Best guess' };

store.subscribe((s) => {
  const cur = s.current;
  const r = cur?.result;
  const web = r && /^https?:/.test(cur.url || '');
  $('site').hidden = !r;
  if (!r) return;
  $('site-icon').src = favicon(cur.url);
  $('site-host').textContent = web ? r.host : (cur.title || 'Browser page');
  $('site-chip').replaceChildren(chip(r.category));
  $('site-reason').textContent = r.reason;
  $('site-conf').textContent = CONF[r.confidence] || '';
  const fix = $('site-fix');
  fix.closest('label').hidden = !web;
  if (web) {
    fix.replaceChildren(categorySelect(r.category, async (category) => {
      await send('setOverride', { url: cur.url, category });
      store.refresh();
    }));
  }
});

async function renderToday() {
  const stats = await send('stats');
  const sum = summarize(stats, [dayKey(Date.now())]);
  const bar = $('today-bar');
  bar.replaceChildren(...CATEGORIES.filter((c) => sum.byCategory[c.id]).map((c) =>
    h('span', { title: `${c.label}: ${formatDuration(sum.byCategory[c.id])}`, style: { width: `${(sum.byCategory[c.id] / sum.total) * 100}%`, background: c.color } })));
  const legend = $('today-legend');
  const rows = CATEGORIES.filter((c) => sum.byCategory[c.id]).sort((a, b) => sum.byCategory[b.id] - sum.byCategory[a.id]).slice(0, 5);
  legend.replaceChildren(...rows.map((c) => h('li', {}, chip(c.id), h('span', { class: 'dur' }, formatDuration(sum.byCategory[c.id])))));
  if (!rows.length) legend.append(h('li', { class: 'muted small' }, 'Browse for a while and your day will appear here.'));
  const score = focusScore(sum.byCategory);
  $('score').textContent = score == null ? '' : `Focus score ${score}%`;
}

store.refresh();
renderToday();
