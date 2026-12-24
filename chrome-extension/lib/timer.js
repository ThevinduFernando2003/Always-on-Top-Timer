// Timer state machine (countdown, Pomodoro, stopwatch). Pure: time is passed in.
// The state is a plain object saved in chrome.storage, so it survives the popup closing.

export const DEFAULT_TIMER_SETTINGS = {
  workMin: 25, breakMin: 5, longBreakMin: 15, longEvery: 4, autoStartNext: true, countdownMin: 5,
};

const MIN = 60000;

export function phaseMs(phase, s) {
  if (phase === 'break') return s.breakMin * MIN;
  if (phase === 'long_break') return s.longBreakMin * MIN;
  return s.workMin * MIN;
}

export function initialTimer(s = DEFAULT_TIMER_SETTINGS, mode = 'pomodoro') {
  const durationMs = mode === 'countdown' ? s.countdownMin * MIN : mode === 'pomodoro' ? phaseMs('work', s) : 0;
  return { mode, status: 'idle', phase: 'work', cycle: 1, durationMs, remainingMs: durationMs, endsAt: null, startedAt: null, elapsedMs: 0 };
}

export function remainingMs(t, now) {
  if (t.mode === 'stopwatch') return 0;
  if (t.status === 'running') return Math.max(0, t.endsAt - now);
  return t.remainingMs;
}

export function elapsedMs(t, now) {
  if (t.mode !== 'stopwatch') return t.durationMs - remainingMs(t, now);
  return t.elapsedMs + (t.status === 'running' ? now - t.startedAt : 0);
}

export function start(t, now) {
  if (t.status === 'running') return t;
  if (t.mode === 'stopwatch') return { ...t, status: 'running', startedAt: now };
  const rem = t.remainingMs > 0 ? t.remainingMs : t.durationMs;
  return { ...t, status: 'running', remainingMs: rem, endsAt: now + rem, startedAt: now };
}

export function pause(t, now) {
  if (t.status !== 'running') return t;
  if (t.mode === 'stopwatch') return { ...t, status: 'paused', elapsedMs: elapsedMs(t, now), startedAt: null };
  return { ...t, status: 'paused', remainingMs: remainingMs(t, now), endsAt: null };
}

export function reset(t, s) {
  return initialTimer(s, t.mode);
}

export function setMode(t, mode, s) {
  return initialTimer(s, mode);
}

export function setCountdown(t, minutes, s) {
  const ms = Math.max(1, Math.min(24 * 60, Math.round(minutes * 60))) * 1000;
  return { ...initialTimer({ ...s, countdownMin: ms / MIN }, 'countdown') };
}

/** True while you are supposed to be focusing (not during a break and not when stopped). */
export function isFocus(t) {
  return t.status === 'running' && (t.mode !== 'pomodoro' || t.phase === 'work');
}

/**
 * Called when the running countdown or phase reaches zero.
 * @returns {{timer:object, event:'countdown_done'|'work_done'|'break_done'}}
 */
export function complete(t, now, s) {
  if (t.mode === 'countdown') {
    return { timer: { ...t, status: 'done', remainingMs: 0, endsAt: null }, event: 'countdown_done' };
  }
  if (t.phase === 'work') {
    const long = t.cycle % s.longEvery === 0;
    const phase = long ? 'long_break' : 'break';
    const dur = phaseMs(phase, s);
    const base = { ...t, phase, durationMs: dur, remainingMs: dur, endsAt: null, status: 'paused' };
    return { timer: s.autoStartNext ? start(base, now) : base, event: 'work_done' };
  }
  const dur = phaseMs('work', s);
  const base = { ...t, phase: 'work', cycle: t.cycle + 1, durationMs: dur, remainingMs: dur, endsAt: null, status: 'paused' };
  return { timer: s.autoStartNext ? start(base, now) : base, event: 'break_done' };
}

export function formatClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function phaseLabel(t) {
  if (t.mode === 'stopwatch') return 'Stopwatch';
  if (t.mode === 'countdown') return t.status === 'done' ? 'Time’s up!' : 'Countdown';
  if (t.phase === 'work') return `Focus · round ${t.cycle}`;
  return t.phase === 'long_break' ? 'Long break' : 'Short break';
}
