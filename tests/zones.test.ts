import { describe, expect, it } from 'vitest';
import { modelHarmonics } from '../src/analysis/pickup';
import { barks, distanceToZone, strengthOf, zoneById, zoneOf, ZONES } from '../src/analysis/zones';

describe('voicing zones', () => {
  it('cover 0 to 2,5 curve widths without gaps', () => {
    for (let i = 1; i < ZONES.length; i++) expect(ZONES[i].from).toBe(ZONES[i - 1].to);
    expect(ZONES[0].from).toBe(0);
  });
  it('place the soft-strike minimum of H2 in the Round zone', () => {
    let best = 0;
    let bestDb = Infinity;
    for (let o = 0.1; o < 2.4; o += 0.01) {
      const h = modelHarmonics(o, 0.2);
      if (h[1] - h[0] < bestDb) { bestDb = h[1] - h[0]; best = o; }
    }
    expect(zoneOf(best).id).toBe('round');
  });
  it('more swing means more 2nd harmonic at every offset (harder strike, brighter)', () => {
    for (const o of [0.3, 0.6, 1, 1.7]) {
      const soft = modelHarmonics(o, 0.2);
      const hard = modelHarmonics(o, 1.2);
      expect(hard[1] - hard[0]).toBeGreaterThan(soft[1] - soft[0]);
    }
  });
  it('measures distance to a target zone', () => {
    const round = zoneById('round')!;
    expect(distanceToZone(0.6, round)).toBe(0);
    expect(distanceToZone(0.4, round)).toBeCloseTo(-0.1);
    expect(distanceToZone(1.0, round)).toBeCloseTo(0.15);
  });
  it('classifies strength and bark', () => {
    expect(strengthOf(0.3)).toBe('soft');
    expect(strengthOf(0.8)).toBe('medium');
    expect(strengthOf(1.5)).toBe('hard');
    expect(barks(0.4, 0.6)).toBe(true);
    expect(barks(1.0, 0.6)).toBe(false);
  });
});
