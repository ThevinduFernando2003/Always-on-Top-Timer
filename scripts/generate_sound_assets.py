"""
One-time generator for the bundled alert sounds (assets/sounds/*.wav).

Windows plays procedural tones via winsound.Beep and needs no audio file.
macOS (afplay) and Linux (paplay/aplay) need an actual file to play, so we
synthesize the same tone sequences to WAV here with only the stdlib (wave +
struct/math) -- no new dependency. Re-run only if the tone sequences below
change:

    python scripts/generate_sound_assets.py
"""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

SAMPLE_RATE = 44100
OUT_DIR = Path(__file__).parent.parent / "assets" / "sounds"


def _tone(freq: float, duration_ms: int, volume: float = 0.5) -> list[int]:
    n_samples = int(SAMPLE_RATE * duration_ms / 1000)
    samples = []
    fade = max(1, n_samples // 20)  # short fade in/out to avoid clicks
    for i in range(n_samples):
        envelope = 1.0
        if i < fade:
            envelope = i / fade
        elif i > n_samples - fade:
            envelope = (n_samples - i) / fade
        value = math.sin(2 * math.pi * freq * (i / SAMPLE_RATE)) * volume * envelope
        samples.append(int(value * 32767))
    return samples


def _silence(duration_ms: int) -> list[int]:
    return [0] * int(SAMPLE_RATE * duration_ms / 1000)


def _write_wav(path: Path, samples: list[int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(SAMPLE_RATE)
        packed = struct.pack("<%dh" % len(samples), *samples)
        wav_file.writeframes(packed)


def main() -> None:
    # Mirrors play_nudge(): two short descending tones.
    nudge_samples = _tone(520, 280) + _silence(20) + _tone(420, 280)
    _write_wav(OUT_DIR / "nudge.wav", nudge_samples)

    # Mirrors play_alarm(long=True): three repeats of a two-tone chime.
    alarm_samples: list[int] = []
    for _ in range(3):
        alarm_samples += _tone(880, 350) + _silence(20) + _tone(1100, 350) + _silence(80)
    _write_wav(OUT_DIR / "alarm.wav", alarm_samples)

    print(f"Wrote {OUT_DIR / 'nudge.wav'}")
    print(f"Wrote {OUT_DIR / 'alarm.wav'}")


if __name__ == "__main__":
    main()
