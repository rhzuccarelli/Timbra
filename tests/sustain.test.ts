import { describe, expect, it } from 'vitest';
import { Analyzer, type AnalyzerOptions, type LiveReading, type StrikeResult } from '../src/analysis/analyzer';
import { targetFreq } from '../src/analysis/stretch';

const SR = 48000;
const B = 0.0004;

/**
 * A long piano note: struck at `strikes` (seconds), ringing for seconds, while the
 * tuner turns the pin (`centsAt` gives the pitch over time).
 */
function sustained(midi: number, seconds: number, strikes: number[], centsAt: (t: number) => number, opts: { level?: number; noise?: number } = {}): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  const base = targetFreq(midi, 440, 'upright');
  const amps = [0.6, 0.8, 0.5, 0.35, 0.2, 0.12];
  const phases = amps.map(() => 0);
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  const level = opts.level ?? 0.25;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 0;
    let thump = 0;
    for (const s of strikes) {
      if (t < s) continue;
      const u = t - s;
      env = Math.max(env, (0.6 * Math.exp(-u / 0.4) + 0.4 * Math.exp(-u / 4)) * (1 - Math.exp(-u / 0.001)));
      thump += Math.exp(-u / 0.006);
    }
    const f1 = base * Math.pow(2, centsAt(t) / 1200);
    let v = (opts.noise ?? 0.0005) * rand() + 0.2 * level * thump * rand();
    for (let k = 1; k <= amps.length; k++) {
      phases[k - 1] += (2 * Math.PI * k * f1 * Math.sqrt(1 + B * k * k)) / SR;
      v += level * env * amps[k - 1] * Math.sin(phases[k - 1]);
    }
    out[i] = v;
  }
  return out;
}

function run(x: Float32Array, options: AnalyzerOptions) {
  const a = new Analyzer(SR, options);
  const live: { at: number; r: LiveReading }[] = [];
  const strikes: { at: number; r: StrikeResult }[] = [];
  for (let i = 0; i < x.length; i += 1024) {
    const ev = a.push(x.subarray(i, i + 1024));
    const at = (i + 1024) / SR;
    for (const r of ev.live) live.push({ at, r });
    for (const r of ev.strikes) strikes.push({ at, r });
  }
  return { live, strikes };
}

const PIANO: AnalyzerOptions = { a4: 440, lockMidi: null, stretch: 'upright' };

describe('piano: following a ringing string', () => {
  // Struck at 0,5 s, +12 cents; the pin brings it down to 0 between 2 and 4 s; struck again at 6 s.
  const centsAt = (t: number) => (t < 2 ? 12 : t < 4 ? 12 - 6 * (t - 2) : 0);
  const x = sustained(57, 20, [0.5, 6], centsAt);
  const { live, strikes } = run(x, PIANO);

  it('keeps reading live while the pin is turned, long after 1,6 s', () => {
    const late = live.filter((l) => l.at > 2.5 && l.at < 5.9);
    expect(late.length).toBeGreaterThan(30);
    // No gap longer than a fifth of a second.
    for (let i = 1; i < late.length; i++) expect(late[i].at - late[i - 1].at).toBeLessThan(0.2);
    const early = live.find((l) => l.at > 1 && l.at < 1.5)!;
    expect(Math.abs(early.r.cents - 12)).toBeLessThan(1.5);
    const settled = live.filter((l) => l.at > 5 && l.at < 5.9);
    for (const l of settled) expect(Math.abs(l.r.cents)).toBeLessThan(1);
  });

  it('sends a full reading every 1,6 s while it rings, so the map and the guided walk keep up', () => {
    const first = strikes.filter((s) => s.at < 6.2);
    expect(first[0].at).toBeLessThan(2.3);
    expect(Math.abs(first[0].r.cents - 12)).toBeLessThan(1);
    expect(first.length).toBeGreaterThanOrEqual(3);
    // The one sent as the string is struck again reads the tuned pitch.
    const last = first[first.length - 1];
    expect(last.at).toBeGreaterThan(5.9);
    expect(Math.abs(last.r.cents)).toBeLessThan(1);
    for (const s of strikes) expect(s.r.midi).toBe(57);
  });

  it('hears the second strike although the string still rings', () => {
    const second = strikes.filter((s) => s.at > 6.2);
    expect(second.length).toBeGreaterThan(0);
    // Its first reading arrives 1,6 s after the new strike, not when the string fades.
    expect(second[0].at).toBeLessThan(6 + 1.6 + 0.3);
    for (const s of second) expect(Math.abs(s.r.cents)).toBeLessThan(1);
  });

  it('stops following a string when the guided walk moves to the next key', () => {
    const a = new Analyzer(SR, { ...PIANO, lockMidi: 57 });
    let live = 0;
    for (let i = 0; i < x.length && i < 9 * SR; i += 1024) {
      if (i === Math.round(2.5 * SR / 1024) * 1024) a.setOptions({ lockMidi: 58 });
      const ev = a.push(x.subarray(i, i + 1024));
      const at = (i + 1024) / SR;
      if (at > 2.6 && at < 5.9) live += ev.live.length;
    }
    expect(live).toBe(0);
  });

  it('picks up a soft strike through a noisy microphone', () => {
    const soft = sustained(64, 3, [0.5], () => -5, { level: 0.01, noise: 0.004 });
    const r = run(soft, PIANO);
    expect(r.live.length).toBeGreaterThan(5);
    expect(r.strikes.length).toBe(1);
    expect(Math.abs(r.strikes[0].r.cents + 5)).toBeLessThan(1.5);
  });

  it('leaves the Rhodes as it was: one reading per strike, done by 1,6 s', () => {
    const r = run(sustained(57, 4, [0.5], () => 0), { a4: 440, lockMidi: null });
    expect(r.strikes.length).toBe(1);
    expect(r.strikes[0].at).toBeLessThan(2.3);
  });
});
