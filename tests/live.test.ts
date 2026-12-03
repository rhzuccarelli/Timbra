import { describe, expect, it } from 'vitest';
import { Analyzer, liveReading } from '../src/analysis/analyzer';
import { midiToFreq } from '../src/analysis/notes';
import { rhodesStrike } from './synth';

const SR = 48000;

describe('live readings while the note rings', () => {
  for (const [midi, offset, tol] of [[33, 3.2, 2], [57, -4.1, 1], [88, 2.2, 1]] as const) {
    it(`reads key ${midi} within ±${tol} cents from 0,25 s of tone`, () => {
      const f0 = midiToFreq(midi) * Math.pow(2, offset / 1200);
      const x = rhodesStrike({ f0, sampleRate: SR, seconds: 0.4 });
      const r = liveReading(x.subarray(0, Math.round(0.4 * SR)), 0, SR, { a4: 440, lockMidi: null });
      expect(r).not.toBeNull();
      expect(r!.midi).toBe(midi);
      expect(Math.abs(r!.cents - offset)).toBeLessThan(tol);
    });
  }

  it('streams the first live reading within 0,3 s of the strike, long before the final one', () => {
    const pre = 0.5;
    const x = rhodesStrike({ f0: midiToFreq(57) * Math.pow(2, 2 / 1200), sampleRate: SR, pre, seconds: 2 });
    const a = new Analyzer(SR, { a4: 440, lockMidi: null });
    let firstLive = NaN;
    let finalAt = NaN;
    for (let i = 0; i < x.length; i += 1024) {
      const ev = a.push(x.subarray(i, i + 1024));
      const t = (i + 1024) / SR - pre;
      if (ev.live.length && Number.isNaN(firstLive)) {
        firstLive = t;
        expect(Math.abs(ev.live[0].cents - 2)).toBeLessThan(1.5);
      }
      if (ev.strikes.length && Number.isNaN(finalAt)) finalAt = t;
    }
    expect(firstLive).toBeLessThan(0.3);
    expect(finalAt).toBeGreaterThan(firstLive + 1);
  });
});
