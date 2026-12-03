import { fft, nextPow2 } from './fft';

export type Samples = Float32Array | Float64Array;

export interface CoarsePitch {
  freq: number;
  /** 0..1, how periodic the signal is. */
  clarity: number;
}

/**
 * McLeod Pitch Method (normalised square difference function), computed with an FFT.
 * Good at finding the period itself rather than a strong harmonic, which matters
 * on a Rhodes where the 2nd harmonic can be louder than the fundamental.
 */
export function mpm(x: Samples, sampleRate: number, minFreq = 35, maxFreq = 3000, threshold = 0.88): CoarsePitch | null {
  const n = x.length;
  const size = nextPow2(2 * n);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n; i++) re[i] = x[i];
  fft(re, im);
  for (let i = 0; i < size; i++) {
    re[i] = re[i] * re[i] + im[i] * im[i];
    im[i] = 0;
  }
  fft(re, im); // power spectrum is real and even, so a forward FFT gives the autocorrelation
  const tauMax = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minFreq));
  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
  const nsdf = new Float64Array(tauMax + 2);
  let m = 0;
  for (let i = 0; i < n; i++) m += 2 * x[i] * x[i];
  if (m <= 1e-12) return null;
  const r0 = re[0] / size;
  nsdf[0] = (2 * r0) / m;
  for (let tau = 1; tau <= tauMax + 1 && tau < n; tau++) {
    m -= x[tau - 1] * x[tau - 1] + x[n - tau] * x[n - tau];
    nsdf[tau] = m > 1e-12 ? (2 * (re[tau] / size)) / m : 0;
  }

  // Collect the highest point of each positive lobe after the first negative dip.
  const peaks: number[] = [];
  let tau = 1;
  while (tau < tauMax && nsdf[tau] > 0) tau++;
  while (tau < tauMax) {
    while (tau < tauMax && nsdf[tau] <= 0) tau++;
    let best = -1;
    while (tau < tauMax && nsdf[tau] > 0) {
      if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
      tau++;
    }
    if (best > 0 && best >= tauMin) peaks.push(best);
  }
  if (!peaks.length) return null;
  let highest = 0;
  for (const p of peaks) highest = Math.max(highest, nsdf[p]);
  const chosen = peaks.find((p) => nsdf[p] >= threshold * highest) ?? peaks[0];
  const a = nsdf[chosen - 1];
  const b = nsdf[chosen];
  const c = nsdf[chosen + 1];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  const period = chosen + Math.max(-0.5, Math.min(0.5, shift));
  return { freq: sampleRate / period, clarity: b };
}

export interface Refined {
  f0: number;
  /** Harmonic levels H1..Hn in dB relative to H1 (H1 = 0). NaN when not measurable. */
  harmonicsDb: number[];
  /** Level of the fundamental peak, dB relative to full scale sine. */
  fundamentalDb: number;
}

/**
 * Precise fundamental from a long window: Hann-windowed, zero-padded FFT, with
 * parabolic interpolation on the log magnitude of the first few harmonics.
 * Each harmonic gives an estimate of f0 (fk / k); they are averaged by strength.
 */
export function refineF0(x: Samples, sampleRate: number, coarse: number, harmonics = 8, searchFraction = 0.04): Refined {
  const n = x.length;
  const size = Math.min(1 << 18, nextPow2(n) * 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let windowSum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    re[i] = x[i] * w;
    windowSum += w;
  }
  fft(re, im);
  const half = size >> 1;
  const mag = new Float64Array(half);
  for (let i = 0; i < half; i++) mag[i] = Math.hypot(re[i], im[i]) * (2 / windowSum);
  const binHz = sampleRate / size;
  const nyquist = sampleRate / 2;

  let num = 0;
  let den = 0;
  const levels: number[] = [];
  let fundamental = coarse;
  for (let k = 1; k <= harmonics; k++) {
    const expected = k * fundamental;
    if (expected > nyquist * 0.9) {
      levels.push(NaN);
      continue;
    }
    const width = k === 1 ? searchFraction : Math.min(searchFraction, 0.02);
    const lo = Math.max(1, Math.floor((expected * (1 - width)) / binHz));
    const hi = Math.min(half - 2, Math.ceil((expected * (1 + width)) / binHz));
    let best = lo;
    for (let i = lo; i <= hi; i++) if (mag[i] > mag[best]) best = i;
    const a = Math.log(mag[best - 1] + 1e-20);
    const b = Math.log(mag[best] + 1e-20);
    const c = Math.log(mag[best + 1] + 1e-20);
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    const freq = (best + shift) * binHz;
    const peak = Math.exp(b - 0.25 * (a - c) * shift);
    levels.push(peak);
    if (k <= 4) {
      const weight = peak * peak;
      num += (freq / k) * weight;
      den += weight;
      // Let the fundamental estimate guide the search for the next harmonics.
      if (k === 1) fundamental = freq;
      else fundamental = num / den;
    }
  }
  const f0 = den > 0 ? num / den : coarse;
  const h1 = levels[0];
  return {
    f0,
    harmonicsDb: levels.map((v) => (Number.isFinite(v) && h1 > 0 ? 20 * Math.log10(v / h1) : NaN)),
    fundamentalDb: 20 * Math.log10(h1 + 1e-20),
  };
}
