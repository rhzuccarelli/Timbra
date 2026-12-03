import { describe, expect, it } from 'vitest';
import { measuredSwing, growth, growthVsNeighbours, modelVoicing, nextDynamic, vsTarget, type KeyDynamics } from '../src/analysis/dynamics';

const key = (offset: number): KeyDynamics => ({
  p: { swing: 0.3, at: 0.3, ...modelVoicing(offset, 0.3) },
  f: { swing: 0.8, at: 0.8, ...modelVoicing(offset, 0.8) },
  ff: { swing: 1.6, at: 1.6, ...modelVoicing(offset, 1.6) },
});

describe('dynamics', () => {
  it('asks for p, then f, then ff', () => {
    expect(nextDynamic(undefined)).toBe('p');
    expect(nextDynamic({ p: key(0.6).p })).toBe('f');
    expect(nextDynamic(key(0.6))).toBeNull();
  });
  it('a tine near the centre turns bright from p to ff faster than one far out', () => {
    expect(growth(key(0.3))!).toBeGreaterThan(growth(key(1.8))!);
  });
  it('a key at the target offset matches the target curve', () => {
    expect(Math.abs(vsTarget(key(0.7), 0.7)!)).toBeLessThan(0.01);
    expect(vsTarget(key(0.3), 0.7)!).toBeGreaterThan(3);
  });
  it('uses the swing in the middle of the measured tone', () => {
    expect(measuredSwing(1, 0.6, 2)).toBeCloseTo(Math.exp(-0.75 / 0.6));
    expect(measuredSwing(1, 0.6, 0.55)).toBeCloseTo(Math.exp(-0.35 / 0.6));
  });
  it('flags a key that grows unlike its neighbours', () => {
    const all: Record<number, KeyDynamics> = {};
    for (let m = 50; m <= 60; m++) all[m] = key(0.8);
    all[55] = key(0.3);
    expect(growthVsNeighbours(all, 55)!).toBeGreaterThan(3);
    expect(Math.abs(growthVsNeighbours(all, 52)!)).toBeLessThan(0.5);
  });
});
