// Synthesizes the same alert tones the desktop app plays via winsound.Beep,
// using Web Audio -- no bundled sound files, no per-OS player binaries.
// Runs in an offscreen document because MV3 service workers have no DOM/
// AudioContext access (see chrome.offscreen.createDocument in
// background/service-worker.js).

let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
}

function beep(freq, durationMs, startAt) {
  const ctx = getAudioContext();
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.frequency.value = freq;
  oscillator.type = "sine";

  const start = startAt;
  const end = start + durationMs / 1000;
  const fade = Math.min(0.02, durationMs / 1000 / 4); // short fade to avoid clicks

  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.5, start + fade);
  gain.gain.linearRampToValueAtTime(0.5, end - fade);
  gain.gain.linearRampToValueAtTime(0, end);

  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(end);

  return end;
}

function playNudge() {
  const ctx = getAudioContext();
  let t = ctx.currentTime;
  t = beep(520, 280, t);
  t = beep(420, 280, t + 0.02);
}

function playAlarm() {
  const ctx = getAudioContext();
  let t = ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    t = beep(880, 350, t);
    t = beep(1100, 350, t + 0.02);
    t += 0.08;
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "PLAY_SOUND") return;
  if (message.sound === "nudge") playNudge();
  else if (message.sound === "alarm") playAlarm();
});
