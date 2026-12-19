import { describe, expect, it } from 'vitest';
import { analyzeStrike, liveReading } from '../src/analysis/analyzer';
import { nearestKey, stretchCents, targetFreq } from '../src/analysis/stretch';
import { pianoStrike } from './synth';

const SR = 48000;

describe('stretch curve', () => {
  it('leaves A4 and the Rhodes alone', () => {
    expect(stretchCents(69, 'grand')).toBe(0);
    expect(stretchCents(69, 'upright')).toBe(0);
    for (let m = 21; m <= 108; m++) expect(stretchCents(m, 'none')).toBe(0);
  });

  it('runs flat in the bass and sharp in the treble, more on an upright', () => {
    let prev = -Infinity;
    for (let m = 21; m <= 108; m++) {
      const c = stretchCents(m, 'grand');
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
    }
    expect(stretchCents(21, 'grand')).toBeLessThan(-20);
    expect(stretchCents(108, 'grand')).toBeGreaterThan(20);
    expect(stretchCents(21, 'upright')).toBeLessThan(stretchCents(21, 'grand'));
    expect(stretchCents(108, 'upright')).toBeGreaterThan(stretchCents(108, 'grand'));
  });

  it('finds the key from a stretched frequency', () => {
    for (let m = 21; m <= 108; m++) {
      expect(nearestKey(targetFreq(m, 440, 'upright'), 440, 'upright')).toBe(m);
      expect(nearestKey(targetFreq(m, 440, 'upright') * Math.pow(2, 20 / 1200), 440, 'upright')).toBe(m);
    }
  });
});

/** Typical inharmonicity along a piano: higher in the treble and the lowest wound strings. */
function typicalB(midi: number): number {
  if (midi < 33) return 0.0004;
  return 0.0002 * Math.pow(2, (midi - 45) / 12 / 1.1) + 0.00005;
}

describe('analyzeStrike on a piano string', () => {
  const cases: [number, number, number, number][] = [
    // midi, offset from the stretched target in cents, fundamental gain, allowed error
    [21, 3.2, 0.15, 1], // A0, weak fundamental
    [28, -4.1, 0.3, 1], // E1
    [33, 2.0, 0.5, 0.5], // A1
    [45, -1.5, 1, 0.3], // A2
    [60, 0.7, 1, 0.3], // C4
    [69, -2.2, 1, 0.3], // A4
    [84, 1.4, 1, 0.3], // C6
    [96, -3.0, 1, 0.5], // C7
    [108, 2.5, 1, 1], // C8
  ];
  for (const [midi, offset, fg, tol] of cases) {
    it(`reads key ${midi} at ${offset} cents from its stretched target within ±${tol}`, () => {
      const f1 = targetFreq(midi, 440, 'upright') * Math.pow(2, offset / 1200);
      const x = pianoStrike({ f1, b: typicalB(midi), sampleRate: SR, fundamentalGain: fg });
      const opts = { a4: 440, lockMidi: null, stretch: 'upright' as const };
      const r = analyzeStrike(x, 0, SR, opts);
      expect(r).not.toBeNull();
      expect(r!.midi).toBe(midi);
      expect(Math.abs(r!.cents - offset)).toBeLessThan(tol);
      expect(r!.stretchCents).toBeCloseTo(stretchCents(midi, 'upright'), 6);

      const live = liveReading(x.subarray(0, Math.round(0.6 * SR)), 0, SR, opts);
      expect(live?.midi).toBe(midi);
      expect(Math.abs(live!.cents - offset)).toBeLessThan(tol * 2);
    });
  }

  it('reads a locked key too', () => {
    const f1 = targetFreq(40, 440, 'grand') * Math.pow(2, -6 / 1200);
    const r = analyzeStrike(pianoStrike({ f1, b: typicalB(40), sampleRate: SR, fundamentalGain: 0.6 }), 0, SR, { a4: 440, lockMidi: 40, stretch: 'grand' })!;
    expect(r.midi).toBe(40);
    expect(Math.abs(r.cents + 6)).toBeLessThan(0.3);
  });
});
