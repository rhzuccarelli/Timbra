// Stretch tuning for acoustic pianos.
//
// Piano strings are stiff, so their upper partials run sharp of whole multiples of
// the fundamental (inharmonicity). Octaves tuned beat-free by ear therefore come
// out wider than 2:1, and a well-tuned piano sits below equal temperament in the
// bass and above it in the treble: the Railsback curve. A Rhodes tine has almost
// no inharmonicity and is tuned to plain equal temperament.

import { freqToMidi, midiToFreq } from './notes';

export type Instrument = 'rhodes' | 'piano';
export type PianoSize = 'grand' | 'upright';
/** How far the octaves are widened. 'none' is plain equal temperament. */
export type Stretch = 'none' | PianoSize;

/** Rhodes Mark I 73: E1 (MIDI 28) to E7 (MIDI 100). */
export const MARK_I_73 = { lowest: 28, highest: 100, count: 73, label: 'E1–E7' } as const;
/** Acoustic piano: A0 (MIDI 21) to C8 (MIDI 108). */
export const PIANO_88 = { lowest: 21, highest: 108, count: 88, label: 'A0–C8' } as const;

export type KeyRange = { lowest: number; highest: number; count: number; label: string };

export function keyRange(instrument: Instrument): KeyRange {
  return instrument === 'piano' ? PIANO_88 : MARK_I_73;
}

export function stretchOf(instrument: Instrument, size: PianoSize): Stretch {
  return instrument === 'piano' ? size : 'none';
}

/**
 * Average stretch of a mid-size grand, as the fundamental's offset from equal
 * temperament in cents (MIDI note, cents). Shaped after the Railsback curve:
 * flat through the middle, about −25 cents at A0 and +28 cents at C8.
 */
const GRAND_CURVE: [number, number][] = [
  [21, -26],
  [24, -20],
  [36, -8],
  [48, -3],
  [60, -0.8],
  [69, 0],
  [72, 0.6],
  [84, 4],
  [96, 12],
  [108, 28],
];

/** Shorter strings are stiffer, so an upright needs more stretch than a grand. */
const SCALE: Record<Stretch, number> = { none: 0, grand: 1, upright: 1.3 };

/** Target offset from equal temperament for a key, in cents. A4 is always 0. */
export function stretchCents(midi: number, stretch: Stretch): number {
  const scale = SCALE[stretch];
  if (!scale) return 0;
  const c = GRAND_CURVE;
  if (midi <= c[0][0]) return c[0][1] * scale;
  for (let i = 1; i < c.length; i++) {
    const [m1, v1] = c[i];
    if (midi <= m1) {
      const [m0, v0] = c[i - 1];
      return (v0 + ((midi - m0) / (m1 - m0)) * (v1 - v0)) * scale;
    }
  }
  return c[c.length - 1][1] * scale;
}

/** Frequency a key should sound at, stretch included. */
export function targetFreq(midi: number, a4: number, stretch: Stretch = 'none'): number {
  return midiToFreq(midi, a4) * Math.pow(2, stretchCents(midi, stretch) / 1200);
}

/** The key whose stretched target is nearest to a frequency. */
export function nearestKey(freq: number, a4: number, stretch: Stretch = 'none'): number {
  const m = freqToMidi(freq, a4);
  const first = Math.round(m);
  return Math.round(m - stretchCents(first, stretch) / 100);
}
