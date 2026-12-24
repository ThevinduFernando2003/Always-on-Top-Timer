// Plays alert sounds for the background worker (service workers cannot play audio).
const SOUNDS = { alarm: 'sounds/alarm.wav', nudge: 'sounds/nudge.wav' };
let closeTimer;
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'offscreen-play' || !SOUNDS[msg.sound]) return;
  const audio = new Audio(SOUNDS[msg.sound]);
  audio.play().catch(() => {});
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => window.close(), 15000);
});
