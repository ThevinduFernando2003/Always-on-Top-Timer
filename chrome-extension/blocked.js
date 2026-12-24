import { send, chip, createStore, mountTimer, toast } from './ui.js';
import { categoryOf } from './lib/categories.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const url = q.get('url') || '';
const host = q.get('host') || '';
const cat = categoryOf(q.get('cat'));
const safeUrl = /^https?:\/\//i.test(url) ? url : null; // never navigate to anything but a web page

$('chip').replaceChildren(chip(cat.id));
$('host').textContent = host;
$('reason').textContent = q.get('reason') || cat.blurb;
document.title = `Blocked: ${host}`;
if (cat.id === 'not_suitable') {
  $('headline').textContent = 'This site is not suitable';
  $('fix').hidden = true;
}

const store = createStore();
mountTimer($('timer'), store, { compact: true });
store.refresh();

$('back').addEventListener('click', () => {
  if (history.length > 2) history.go(-2); else window.close();
});
$('allow').addEventListener('click', async () => {
  await send('allowFor', { host, minutes: 5 });
  if (safeUrl) location.replace(safeUrl);
});
$('fix').addEventListener('click', async () => {
  if (!safeUrl) return;
  await send('setOverride', { url: safeUrl, category: 'educational' });
  toast('Saved as Educational.');
  location.replace(safeUrl);
});
