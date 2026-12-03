import { describe, expect, it } from 'vitest';
import { cents, freqToMidi, midiName, midiToFreq } from '../src/analysis/notes';

describe('notes', () => {
  it('names the Mark I range', () => {
    expect(midiName(28)).toBe('E1');
    expect(midiName(57)).toBe('A3');
    expect(midiName(100)).toBe('E7');
  });
  it('converts between frequency and key', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(28)).toBeCloseTo(41.2034, 3);
    expect(freqToMidi(440)).toBeCloseTo(69, 9);
    expect(midiToFreq(69, 442)).toBe(442);
  });
  it('measures cents', () => {
    expect(cents(440 * Math.pow(2, 1 / 1200), 440)).toBeCloseTo(1, 9);
  });
});
