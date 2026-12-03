import { describe, expect, it } from 'vitest';
import { analyzeStrike } from '../src/analysis/analyzer';
import { fitPickup, flux, harmonicFrames, modelHarmonics } from '../src/analysis/pickup';

const SR = 48000;

/** A tine swinging over the pickup curve, heard as the coil voltage dphi/dt. */
function throughPickup(o: { f0: number; offset: number; swing: number; tau: number; seconds?: number; noise?: number; seed?: number }) {
  const n = Math.round((o.seconds ?? 1.6) * SR);
  const out = new Float32Array(n);
  let seed = o.seed ?? 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  let prev = flux(o.offset);
  let peak = 0;
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const attack = 1 - Math.exp(-t / 0.002);
    const u = o.offset + o.swing * attack * Math.exp(-t / o.tau) * Math.sin(2 * Math.PI * o.f0 * t);
    const f = flux(u);
    raw[i] = f - prev;
    prev = f;
    peak = Math.max(peak, Math.abs(raw[i]));
  }
  for (let i = 0; i < n; i++) out[i] = (0.3 * raw[i]) / peak + (o.noise ?? 0.0003) * rand();
  return out;
}

describe('pickup model', () => {
  it('a centred tine gives almost no fundamental (all even harmonics)', () => {
    const [h1, h2] = modelHarmonics(0, 0.5);
    expect(h2 - h1).toBeGreaterThan(60);
  });
  it('a small swing far off centre is nearly a pure fundamental', () => {
    const [h1, h2, h3] = modelHarmonics(1.5, 0.05);
    expect(h1 - h2).toBeGreaterThan(25);
    expect(h1 - h3).toBeGreaterThan(50);
  });
});

describe('fitPickup recovers offset and swing from the decay', () => {
  const cases = [
    { f0: 220, offset: 0.3, swing: 0.8, tau: 1.5 },
    { f0: 220, offset: 0.7, swing: 1.2, tau: 2.0 },
    { f0: 110, offset: 1.0, swing: 0.6, tau: 2.5 },
    { f0: 440, offset: 1.4, swing: 1.5, tau: 1.0 },
    { f0: 523, offset: 0.5, swing: 0.4, tau: 1.2 },
  ];
  for (const c of cases) {
    it(`offset ${c.offset}, swing ${c.swing}, ${c.f0} Hz`, () => {
      const x = throughPickup(c);
      const fit = fitPickup(harmonicFrames(x, 0, SR, c.f0))!;
      expect(fit).not.toBeNull();
      expect(Math.abs(fit.offset - c.offset)).toBeLessThan(0.1);
      expect(Math.abs(fit.swing / c.swing - 1)).toBeLessThan(0.15);
      expect(Math.abs(fit.tau / c.tau - 1)).toBeLessThan(0.25);
      expect(fit.confident).toBe(true);
    });
  }

  it('is part of every strike result', () => {
    const x = throughPickup({ f0: 220, offset: 0.6, swing: 0.9, tau: 1.6 });
    const r = analyzeStrike(x, 0, SR, { a4: 440, lockMidi: null })!;
    expect(r.midi).toBe(57);
    expect(r.pickup).not.toBeNull();
    expect(Math.abs(r.pickup!.offset - 0.6)).toBeLessThan(0.1);
  });

  it('returns null when there is too little to fit', () => {
    expect(fitPickup([])).toBeNull();
  });
});
