// A rough synthetic Rhodes strike: harmonic tone with a strong 2nd harmonic,
// an exponential decay, a short inharmonic "bell" partial at the attack, and a
// pitch that starts sharp and settles, like a real tine.

export interface SynthOptions {
  f0: number;
  sampleRate?: number;
  seconds?: number;
  /** Silence before the strike, seconds. */
  pre?: number;
  /** Level of the 2nd harmonic relative to the fundamental (linear). */
  h2?: number;
  /** Cents the attack starts sharp by. */
  attackSharp?: number;
  noise?: number;
  /** Multiplier on the fundamental, e.g. 0.1 for a phone mic losing the bass. */
  fundamentalGain?: number;
  seed?: number;
}

export function rhodesStrike(o: SynthOptions): Float32Array {
  const sr = o.sampleRate ?? 48000;
  const seconds = o.seconds ?? 1.6;
  const pre = o.pre ?? 0;
  const n = Math.round((seconds + pre) * sr);
  const out = new Float32Array(n);
  const h2 = o.h2 ?? 0.6;
  const sharp = o.attackSharp ?? 20;
  const noise = o.noise ?? 0.0005;
  const fg = o.fundamentalGain ?? 1;
  const amps = [fg, h2, 0.25, 0.12, 0.06, 0.04, 0.02, 0.01];
  let seed = o.seed ?? 1;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  const phases = amps.map(() => 0);
  let bellPhase = 0;
  const start = Math.round(pre * sr);
  for (let i = 0; i < n; i++) {
    let v = noise * rand();
    if (i >= start) {
      const t = (i - start) / sr;
      const env = Math.exp(-t / 1.2) * (1 - Math.exp(-t / 0.002));
      const detune = Math.pow(2, (sharp * Math.exp(-t / 0.03)) / 1200);
      const f = o.f0 * detune;
      for (let k = 0; k < amps.length; k++) {
        const fk = f * (k + 1);
        if (fk >= sr / 2) continue;
        phases[k] += (2 * Math.PI * fk) / sr;
        v += 0.3 * env * amps[k] * Math.sin(phases[k]);
      }
      const bellF = o.f0 * 7.13;
      if (bellF < sr / 2) {
        bellPhase += (2 * Math.PI * bellF) / sr;
        v += 0.2 * Math.exp(-t / 0.04) * Math.sin(bellPhase);
      }
    }
    out[i] = v;
  }
  return out;
}
