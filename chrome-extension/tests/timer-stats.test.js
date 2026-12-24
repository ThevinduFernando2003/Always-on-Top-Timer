import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TIMER_SETTINGS as S, initialTimer, start, pause, reset, setMode, setCountdown, complete, isFocus, remainingMs, elapsedMs, formatClock, phaseLabel } from '../lib/timer.js';
import { addTime, summarize, prune, dayKey, lastDays, focusScore, formatDuration } from '../lib/stats.js';

const MIN = 60000;

test('pomodoro runs, pauses and resumes', () => {
  let t = initialTimer(S, 'pomodoro');
  assert.equal(t.durationMs, 25 * MIN);
  t = start(t, 0);
  assert.ok(isFocus(t));
  assert.equal(remainingMs(t, 10 * MIN), 15 * MIN);
  t = pause(t, 10 * MIN);
  assert.equal(remainingMs(t, 99 * MIN), 15 * MIN, 'paused time does not count');
  assert.ok(!isFocus(t));
  t = start(t, 20 * MIN);
  assert.equal(remainingMs(t, 30 * MIN), 5 * MIN);
});

test('pomodoro cycles work → break → work, with a long break every 4 rounds', () => {
  let t = start(initialTimer(S, 'pomodoro'), 0);
  const phases = [];
  let now = 0;
  for (let i = 0; i < 8; i++) {
    now = t.endsAt;
    const r = complete(t, now, S);
    t = r.timer;
    phases.push(`${r.event}:${t.phase}:${t.cycle}`);
  }
  assert.deepEqual(phases, ['work_done:break:1', 'break_done:work:2', 'work_done:break:2', 'break_done:work:3',
    'work_done:break:3', 'break_done:work:4', 'work_done:long_break:4', 'break_done:work:5']);
  assert.equal(t.status, 'running');
});

test('without auto-start the next phase waits', () => {
  const t = complete(start(initialTimer(S, 'pomodoro'), 0), 25 * MIN, { ...S, autoStartNext: false }).timer;
  assert.equal(t.status, 'paused');
  assert.equal(t.phase, 'break');
  assert.ok(!isFocus(t));
});

test('countdown and stopwatch', () => {
  let c = setCountdown(initialTimer(S, 'countdown'), 2, S);
  assert.equal(c.durationMs, 2 * MIN);
  c = start(c, 0);
  const done = complete(c, 2 * MIN, S);
  assert.equal(done.event, 'countdown_done');
  assert.equal(phaseLabel(done.timer), 'Time’s up!');
  assert.equal(start(done.timer, 5 * MIN).endsAt, 7 * MIN, 'restarting a finished countdown runs it again');

  let w = start(setMode(c, 'stopwatch', S), 1000);
  assert.equal(elapsedMs(w, 61000), 60000);
  w = pause(w, 61000);
  w = start(w, 100000);
  assert.equal(elapsedMs(w, 110000), 70000);
  assert.equal(reset(w, S).elapsedMs, 0);
});

test('clock formatting', () => {
  assert.equal(formatClock(25 * MIN), '25:00');
  assert.equal(formatClock(61 * MIN + 5000), '1:01:05');
  assert.equal(formatClock(-5), '00:00');
});

test('time is split at midnight and summarised per category', () => {
  const stats = {};
  const before = new Date(2026, 11, 23, 23, 50).getTime();
  const after = new Date(2026, 11, 24, 0, 20).getTime();
  addTime(stats, 'youtube.com', 'entertainment', before, after);
  addTime(stats, 'coursera.org', 'educational', after, after + 45 * MIN);
  assert.equal(stats['2026-12-23']['youtube.com'].entertainment, 600);
  assert.equal(stats['2026-12-24']['youtube.com'].entertainment, 1200);
  const s = summarize(stats, ['2026-12-24']);
  assert.equal(s.total, 1200 + 2700);
  assert.equal(s.topSites.educational[0].host, 'coursera.org');
  assert.equal(focusScore(s.byCategory), 69);
  prune(stats, 0, new Date(2026, 11, 24, 12).getTime());
  assert.deepEqual(Object.keys(stats), ['2026-12-24']);
  assert.equal(lastDays(3, new Date(2026, 0, 2, 12).getTime()).join(), '2025-12-31,2026-01-01,2026-01-02');
  assert.equal(dayKey(new Date(2026, 4, 3, 1).getTime()), '2026-05-03');
  assert.equal(formatDuration(3700), '1h 2m');
  assert.equal(focusScore({ news: 10 }), null);
});
