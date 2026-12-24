import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));

test('manifest meets Chrome Web Store limits', () => {
  assert.ok(manifest.name.length <= 75);
  assert.ok(manifest.description.length <= 132, `description is ${manifest.description.length} chars`);
  assert.equal(manifest.host_permissions, undefined, 'no access to page content');
  assert.equal(manifest.content_scripts, undefined);
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self'/);
});

test('every referenced file exists', () => {
  const files = [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons),
    'offscreen.html', 'dashboard.html', 'blocked.html', 'lib/model.json', 'sounds/alarm.wav', 'sounds/nudge.wav'];
  for (const f of files) assert.ok(existsSync(new URL(f, root)), `${f} missing`);
});

test('no unsafe or network code', () => {
  const files = ['background.js', 'ui.js', 'popup.js', 'dashboard.js', 'blocked.js', 'offscreen.js', ...readdirSync(new URL('lib/', root)).filter((f) => f.endsWith('.js')).map((f) => `lib/${f}`)];
  for (const f of files) {
    const src = readFileSync(new URL(f, root), 'utf8');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src), `${f} uses an unsafe API`);
    assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon|fetch\((?!chrome\.runtime\.getURL)/.test(src), `${f} makes network requests`);
  }
});
