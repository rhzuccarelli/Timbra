# Timbra

Tuner and voicing assistant for the Fender Rhodes. A web app for iPhone, iPad and Mac, installable from the browser and usable offline.

Version 0.1 is the first milestone: the audio prototype with the tuning screen.

## What works

| Screen | What it does |
| --- | --- |
| 01 Tune | Detects each key strike, ignores the sharp attack, and reads the settled pitch in cents. Needle, strobe and a pitch trace of the whole strike. Guided walk moves to the next key once a key is in tolerance (±1, ±3 or ±5 cents). Key lock keeps the reading on one key. |
| 02 Voice | Harmonics H1 to H8 of the last strike and the voicing value (H2 − H1 in dB). Capture a key as the reference and match the others to it. **Pickup curve (estimate)**: where the tine rests on the pickup's magnetic curve, and how far it swings, worked out from how the harmonics change as the note decays. Averages the last 3 strikes of each key. Five voicing zones (Hollow, Bell, Round, Warm, Mellow) are marked on the curve; pick one, or the reference key, as the target and Timbra tells you how far each tine is from it. |
| 03 Map | All 73 keys of the Mark I, by octave: in tolerance, close, needs work, not measured. Pitch, voicing, or pickup offset against the target. Tap a key to tune it or start a guided walk there. |
| 04 Noise | Noise floor, and signal to noise with a plain verdict (good from 60 dB, OK from 40 dB, below that too noisy) and what to do about it. Mains hum: 50 or 60 Hz and up to 8 harmonics, ground hum or buzz, with likely causes. A noise spectrum of the quiet between strikes, with hum lines and other steady tones (whine) marked. |
| Settings | Instrument (Rhodes Mark I, or acoustic piano with stretch tuning), input device, channel (mix, left or right, for stereo interfaces like the TP-7), A4, keep the screen awake. |

### Acoustic pianos

Settings, Model: **Piano** switches Timbra to 88 keys (A0 to C8) with stretched octaves. Piano strings are stiff, so their overtones run sharp and octaves only sound clean when slightly wide; each key's target follows an average Railsback-style curve (`src/analysis/stretch.ts`), about −26 cents at A0 and +28 at C8 for a grand, 1.3 times that for an upright. A4 stays at the reference. The pitch reading fits the string's inharmonicity from its first six partials and reports the true fundamental, so a strong 3rd partial in the bass does not pull it sharp. Voice and the voicing and pickup measures are hidden for the piano, and its readings are kept apart from the Rhodes. Mute the other strings of each note and tune one string at a time, then the unison by ear. A piano note is followed for as long as it rings (up to 30 s): the reading stays live while you turn the pin, a full reading is filed every 1,6 s, and a new strike is heard even while the string still sounds (a 4 dB rise is enough). Strikes are picked up from 12 dB over the noise floor, for a microphone in a room.

Turn the phone sideways on the Tune screen for large type at the bench.

## Using it

1. Connect the Rhodes output to the audio interface (for example the TP-7 over USB-C), and the interface to the iPhone, iPad or Mac.
2. Open the app over https, tap **Start listening** and allow audio access.
3. In Settings, pick the interface and the channel the Rhodes is on.
4. Strike a key at medium strength and let it ring for about half a second.

Install on iPhone or iPad: Safari, Share, Add to Home Screen.

## Development

```sh
npm install
npm run dev      # local server; open the printed address
npm test         # analysis tests on synthetic Rhodes strikes
npm run build    # production build in dist/
```

Audio input needs a secure page: `localhost` works, and so does the https GitHub Pages site. To try it on a phone during development, use the GitHub Pages build or an https tunnel.

### How the audio works

`public/capture-worklet.js` (AudioWorklet) collects input blocks, `src/analysis/worker.ts` (Web Worker) runs the analysis, and the screens only receive results.

- **Strike detection** (`src/analysis/analyzer.ts`): level rises 20 dB over the running noise floor.
- **Live reading**: about 0,25 s after a strike the Tune screen shows a provisional reading (marked LIVE), updated every 60 ms while the note rings; the final, more precise reading replaces it when the note fades or after 1,6 s.
- **Listening bar**: under the header on every screen, with an input meter and the noise floor. It says when iOS has paused audio (a tap resumes it), when no audio is arriving, or when the input is unplugged.
- **Pitch**: the McLeod method finds the key; a long, zero-padded FFT over the settled part of the note (from 150 ms to about 1.35 s) refines the frequency from the first four harmonics.
- **Accuracy on synthetic strikes**: within ±0.2 cents from A2 up, ±0.5 cents on the lowest octave (see `tests/analyzer.test.ts`).

- **Pickup curve** (`src/analysis/pickup.ts`): the model from the Rhodes action lab. Flux through the coil is φ(u) = 1/(1+u²), u being the tine tip's distance from the pickup centre in curve widths (w); the tine swings as u = offset + a₀·e^(−t/τ)·sin ωt and the coil gives dφ/dt. H1 to H3 are measured every few tens of milliseconds through the decay and (offset, a₀, τ) are fitted to them with a grid search. It is an estimate in curve widths, not millimetres, and assumes the pickup behaves like the model; the sign of the offset (which side of centre) cannot be heard. A centred tine gives mostly even harmonics (hollow, little fundamental); further off centre the sound gets cleaner and quieter. Strike each key 3 times, soft to hard, to calibrate against your own Rhodes.
- **Voicing zones** (`src/analysis/zones.ts`) are Timbra's own approximate presets derived from the model, not factory values. A soft strike gives the least 2nd harmonic near u ≈ 0,58, the curve's steepest point, which sits in the Round zone. A harder strike always adds 2nd harmonic at any offset, so H2 − H1 is only comparable between strikes of the same strength; the pickup offset already accounts for the swing.

Browser voice processing (echo cancellation, noise suppression, automatic gain) is switched off; the Tune screen warns if a browser keeps it on.

## Deployment

Every push to `main` builds and publishes to GitHub Pages through `.github/workflows/deploy.yml`. It needs Pages turned on once: repository Settings, Pages, Source: **GitHub Actions**.

## Credits

OCR B font: MIT licence, see `public/fonts/OCR-B-LICENSE.txt`. Schibsted Grotesk: Google Fonts, SIL Open Font License.
