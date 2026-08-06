# Focus Timer — browser extension

A Manifest V3 browser extension version of the desktop
[Always-On-Top Timer](../README.md): Pomodoro / countdown / stopwatch, plus
the same trained educational-vs-entertainment tab classifier, packaged as
something you install from a browser's extension store instead of running
Python.

This is a **sibling implementation**, not a wrapper around the Python app —
it reuses the *trained model* (exported to JSON, see below) and ports the
same logic to JavaScript so it runs entirely inside the browser, with no
Python runtime involved at install time.

## What's different from the desktop app, and why

| Desktop app | Extension | Why |
|---|---|---|
| OS window-title hacks (`ctypes`/`osascript`/`xdotool`) | `chrome.tabs` API | Simpler and more reliable — no OS permission dance, and tab titles never carry a "- Google Chrome" suffix, so the desktop app's `preprocess.py` browser-suffix-stripping step isn't needed here at all. |
| `winsound.Beep` / bundled WAV + `afplay`/`paplay` | Web Audio `OscillatorNode` in an offscreen document | No bundled audio files, no per-OS player binaries — genuinely simpler. |
| Truly always-on-top over *any* app | **Chromium-only** always-on-top via [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture) (the "Float Timer" button) | Browser extensions are sandboxed to the browser — there is no cross-app "stay on top of everything" API. Document PiP is the closest real equivalent, but it only exists in Chrome/Edge 116+, not Firefox/Safari. The popup is the fully-portable primary UI; treat Float Timer as a bonus on Chromium browsers. |
| Camera presence check | **Not included** | `getUserMedia` needs a persistent page context and is a much bigger permission ask than this v1 wanted to take on. Could be added later as an opt-in options-page feature. |
| 1.5s polling loop for the active window title | `chrome.tabs.onActivated` / `onUpdated` event listeners | Event-driven instead of polling — reacts immediately to tab switches/title changes rather than checking every 1.5 seconds. |

## Architecture

```
manifest.json                    MV3 manifest
background/service-worker.js     Timer state machine (chrome.storage.local +
                                  chrome.alarms; timestamps, not live counters,
                                  since MV3 service workers get suspended when
                                  idle), tab-title monitoring, notifications
offscreen/                        Web Audio tone playback (service workers have
                                  no AudioContext access -- needs a document)
popup/                            Primary UI: thin view over the service
                                  worker's state, sent/received via
                                  chrome.runtime.sendMessage
pip/                               Content for the Document PiP floating
                                  window, injected by popup.js on "Float Timer"
classifier/
  model.json                      Exported vocabulary/IDF/coefficients from
                                  ../classifier/model.joblib (see
                                  ../scripts/export_model.py) -- same trained
                                  model as the desktop app, not retrained
  classify.js                     JS port of the TF-IDF + LogisticRegression
                                  scoring math
  keyword_fallback.js             JS port of ../classifier/keyword_fallback.py
```

### Mode-switch state handling

Deliberately carries forward the fix from the desktop app's recent bug
round (see `../INTERNAL_ARCHITECTURE.md`): switching modes only **pauses**
whichever mode is running — it freezes the remaining time without resetting
it. Only Stop (pause) or Reset (zero out) change stored values. Timer state
is timestamp-based (`endTimestamp`, computed remaining = `endTimestamp -
Date.now()`) specifically because MV3 service workers can be suspended and
restarted by the browser at any time — a live decrementing counter would
lose time whenever that happens; a stored end-timestamp survives it.

### Classifier fidelity

`classifier/classify.js` is a from-scratch reimplementation of scikit-learn's
`TfidfVectorizer(ngram_range=(1,2), sublinear_tf=True) → LogisticRegression`
scoring — tokenize, build unigram+bigram term frequencies, sublinear TF ×
IDF, L2-normalize, dot with the exported coefficients, softmax. This was
**verified, not assumed**:

- `tests/classify.test.mjs` (`node --test`) mirrors the same edge-case and
  regression-case titles from `../test_classifier.py`.
- `tests/parity_check.mjs` runs the JS port against 382 titles sampled from
  the real training data, comparing label-for-label against the actual
  Python `classify()` output (`../scripts/dump_parity_check_titles.py`
  generates the comparison data) — **382/382 matched** on the last run.

If you ever retrain the model (`python -m classifier.train_classifier` in
the repo root), re-export it for the extension:

```bash
python scripts/export_model.py
```

## Privacy

- The `tabs` permission lets the extension read your active tab's title —
  this is what powers the educational/entertainment classifier. Titles are
  classified **locally in the browser** (no network requests, no external
  API) and never leave your machine.
- Corrections you submit via the alert notification's **Actually
  Educational**/**Actually Neutral** buttons are stored in
  `chrome.storage.local` only — the extension's local equivalent of the
  desktop app's `user_feedback.csv`. Nothing is transmitted anywhere.

## Installing (unpacked, for development/testing)

This has **not been loaded in a real browser from this environment** — no
GUI browser is drivable here, so what's below is the standard, documented
process, not something already click-tested. Please verify it yourself:

1. Open `chrome://extensions` (or `edge://extensions` on Edge).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**, and select this `browser-extension/` folder.
4. Pin the "Focus Timer" icon to the toolbar for easy access.
5. Click the icon to open the popup; try Pomodoro mode with the screen
   monitor enabled, switch to a Netflix/YouTube-style tab, and confirm the
   alert notification appears after ~4 seconds with the feedback buttons.
6. Click **Float Timer** (Chrome/Edge 116+) to test the always-on-top
   Picture-in-Picture window.

## Running the tests

```bash
node --test browser-extension/tests/classify.test.mjs
node browser-extension/tests/parity_check.mjs
```

## Publishing

- **Chrome Web Store**: zip this directory's contents (not the folder
  itself) and upload via the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
  Requires a one-time $5 developer registration fee. Review typically takes
  a few days; the `tabs` permission will need the standard "why does your
  extension need this" justification in the listing (use the privacy
  section above).
- **Firefox Add-ons**: Firefox supports MV3 with some API differences
  (`browser.*` namespace vs `chrome.*`, though `chrome.*` is aliased in
  recent Firefox versions). **Not yet tested there** — the "Float Timer"
  button will simply stay hidden (feature-detected), degrading gracefully
  to the popup-only experience, but the rest should work unmodified;
  verify before publishing.
