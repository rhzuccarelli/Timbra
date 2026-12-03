import { describe, expect, it } from 'vitest';
import { Analyzer, analyzeStrike } from '../src/analysis/analyzer';
import { midiToFreq } from '../src/analysis/notes';
import { rhodesStrike } from './synth';

const SR = 48000;

function strikeAt(midi: number, offsetCents: number, extra: Parameters<typeof rhodesStrike>[0] extends infer O ? Partial<O> : never = {}) {
  const f0 = midiToFreq(midi) * Math.pow(2, offsetCents / 1200);
  return rhodesStrike({ f0, sampleRate: SR, ...extra });
}

describe('analyzeStrike, auto key detection', () => {
  const cases: [number, number, number][] = [
    // midi, offset in cents, allowed error in cents
    [28, -7.3, 0.5], // E1, lowest key
    [33, 4.1, 0.5], // A1
    [45, -2.6, 0.2], // A2
    [57, 2.5, 0.2], // A3
    [64, -0.8, 0.2], // E4
    [72, 6.4, 0.2], // C5
    [88, -3.3, 0.2], // E6
    [100, 1.7, 0.2], // E7, highest key
  ];
  for (const [midi, offset, tol] of cases) {
    it(`reads key ${midi} at ${offset} cents within ±${tol}`, () => {
      const r = analyzeStrike(strikeAt(midi, offset), 0, SR, { a4: 440, lockMidi: null });
      expect(r).not.toBeNull();
      expect(r!.midi).toBe(midi);
      expect(Math.abs(r!.cents - offset)).toBeLessThan(tol);
    });
  }

  it('ignores the sharp attack', () => {
    const r = analyzeStrike(strikeAt(57, 0, { attackSharp: 40 }), 0, SR, { a4: 440, lockMidi: null })!;
    expect(Math.abs(r.cents)).toBeLessThan(0.2);
    // ...but the trace shows it.
    expect(r.trace[0].cents).toBeGreaterThan(5);
    expect(Math.abs(r.trace[r.trace.length - 1].cents)).toBeLessThan(1);
  });

  it('finds the right key when the fundamental is weak (phone mic on a bass key)', () => {
    const r = analyzeStrike(strikeAt(33, 3, { fundamentalGain: 0.15, h2: 1 }), 0, SR, { a4: 440, lockMidi: null })!;
    expect(r.midi).toBe(33);
    expect(Math.abs(r.cents - 3)).toBeLessThan(1);
  });

  it('respects A4', () => {
    const r = analyzeStrike(rhodesStrike({ f0: midiToFreq(57, 442), sampleRate: SR }), 0, SR, { a4: 442, lockMidi: null })!;
    expect(r.midi).toBe(57);
    expect(Math.abs(r.cents)).toBeLessThan(0.2);
  });

  it('reports the 2nd harmonic level relative to the fundamental', () => {
    const r = analyzeStrike(strikeAt(57, 0, { h2: 0.5 }), 0, SR, { a4: 440, lockMidi: null })!;
    expect(r.harmonicsDb[0]).toBeCloseTo(0, 6);
    expect(r.harmonicsDb[1]).toBeGreaterThan(-7);
    expect(r.harmonicsDb[1]).toBeLessThan(-5);
  });
});

describe('analyzeStrike, locked key', () => {
  it('measures a badly detuned tine against the locked key', () => {
    const r = analyzeStrike(strikeAt(57, 45), 0, SR, { a4: 440, lockMidi: 57 })!;
    expect(r.midi).toBe(57);
    expect(r.locked).toBe(true);
    expect(Math.abs(r.cents - 45)).toBeLessThan(0.3);
  });
});

describe('Analyzer, streaming', () => {
  function stream(signal: Float32Array, analyzer: Analyzer, block = 2048) {
    const strikes = [];
    for (let i = 0; i < signal.length; i += block) strikes.push(...analyzer.push(signal.subarray(i, i + block)).strikes);
    return strikes;
  }

  it('detects a strike after silence and reports one result', () => {
    const a = new Analyzer(SR, { a4: 440, lockMidi: null });
    const strikes = stream(strikeAt(57, -3.2, { pre: 0.5, seconds: 2.5 }), a);
    expect(strikes).toHaveLength(1);
    expect(strikes[0].midi).toBe(57);
    expect(Math.abs(strikes[0].cents + 3.2)).toBeLessThan(0.3);
    expect(strikes[0].noiseFloorDb).toBeLessThan(-60);
  });

  it('reports nothing for silence', () => {
    const a = new Analyzer(SR, { a4: 440, lockMidi: null });
    expect(stream(new Float32Array(SR * 2), a)).toHaveLength(0);
  });

  it('handles two strikes in a row', () => {
    const a = new Analyzer(SR, { a4: 440, lockMidi: null });
    const one = strikeAt(57, 1.5, { pre: 0.3, seconds: 1.0, seed: 3 });
    const two = strikeAt(59, -2.0, { pre: 0, seconds: 2.0, seed: 4 });
    const both = new Float32Array(one.length + two.length);
    both.set(one);
    both.set(two, one.length);
    const strikes = stream(both, a);
    expect(strikes.map((s) => s.midi)).toEqual([57, 59]);
  });
});
