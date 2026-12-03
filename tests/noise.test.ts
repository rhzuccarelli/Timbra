import { describe, expect, it } from 'vitest';
import { analyzeNoise, NOISE_FFT, NoiseMeter, powerSpectrum, snrVerdict } from '../src/analysis/noise';

const SR = 48000;

function noise(seconds: number, parts: { f: number; a: number }[], white = 1e-4, seed = 7): Float32Array {
  const n = Math.round(seconds * SR);
  const x = new Float32Array(n);
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let i = 0; i < n; i++) {
    let v = white * rand();
    for (const p of parts) v += p.a * Math.sin((2 * Math.PI * p.f * i) / SR);
    x[i] = v;
  }
  return x;
}

describe('noise and hum', () => {
  it('measures a tone at its true level', () => {
    const p = powerSpectrum(noise(NOISE_FFT / SR, [{ f: 1000, a: 0.01 }], 0));
    const r = analyzeNoise(p, SR);
    // A sine of amplitude 0,01 has mean square 5e-5: −43 dB.
    expect(r.tones[0].freq).toBeCloseTo(1000, -1);
    expect(r.tones[0].db).toBeCloseTo(-43, 0);
  });

  it('finds 50 Hz hum and its harmonics', () => {
    const r = analyzeNoise(powerSpectrum(noise(NOISE_FFT / SR, [{ f: 50, a: 0.003 }, { f: 100, a: 0.001 }, { f: 150, a: 0.0005 }])), SR);
    expect(r.hum?.mains).toBe(50);
    expect(r.hum!.lines.map((l) => l.k)).toEqual([1, 2, 3]);
    expect(r.hum!.buzzy).toBe(false);
  });

  it('tells 60 Hz from 50 Hz, and calls mostly odd harmonics buzz', () => {
    const r = analyzeNoise(powerSpectrum(noise(NOISE_FFT / SR, [{ f: 60, a: 0.0005 }, { f: 180, a: 0.003 }, { f: 300, a: 0.002 }])), SR);
    expect(r.hum?.mains).toBe(60);
    expect(r.hum!.buzzy).toBe(true);
  });

  it('reports no hum on clean noise', () => {
    const r = analyzeNoise(powerSpectrum(noise(NOISE_FFT / SR, [])), SR);
    expect(r.hum).toBeNull();
    expect(r.tones).toHaveLength(0);
  });

  it('only reports from quiet input', () => {
    const m = new NoiseMeter(SR);
    const x = noise(1, [{ f: 50, a: 0.003 }]);
    let report = null;
    for (let i = 0; i + 512 <= x.length; i += 512) report = m.push(x.subarray(i, i + 512), false) ?? report;
    expect(report).toBeNull();
    for (let i = 0; i + 512 <= x.length; i += 512) report = m.push(x.subarray(i, i + 512), true) ?? report;
    expect(report?.hum?.mains).toBe(50);
  });

  it('gives a plain verdict on signal to noise', () => {
    expect(snrVerdict(75)).toBe('good');
    expect(snrVerdict(50)).toBe('ok');
    expect(snrVerdict(30)).toBe('noisy');
  });
});
