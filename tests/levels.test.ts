import { describe, expect, it } from 'vitest';
import { autoCal, dynamicEdges, dynamicOfLevel } from '../src/analysis/levels';

describe('dynamics from strike level', () => {
  it('uses the calibration when there is one', () => {
    const e = dynamicEdges({ p: -40, ff: -10 }, []);
    expect(e.source).toBe('calibrated');
    expect(dynamicOfLevel(-38, e)).toBe('p');
    expect(dynamicOfLevel(-25, e)).toBe('f');
    expect(dynamicOfLevel(-12, e)).toBe('ff');
  });

  it('works at any input gain: the same playing 20 dB quieter still gives p, f and ff', () => {
    const playing = [-40, -38, -30, -26, -24, -14, -12, -11];
    for (const gain of [0, -20]) {
      const peaks = playing.map((p) => p + gain);
      const e = dynamicEdges(null, peaks);
      expect(e.source).toBe('auto');
      expect(peaks.map((p) => dynamicOfLevel(p, e))).toEqual(['p', 'p', 'f', 'f', 'f', 'ff', 'ff', 'ff']);
    }
  });

  it('waits for enough strikes and a wide enough range before calibrating itself', () => {
    expect(autoCal([-30, -29, -31])).toBeNull();
    expect(autoCal([-30, -29, -31, -30, -28, -32])).toBeNull();
    expect(dynamicEdges(null, []).source).toBe('default');
  });
});
