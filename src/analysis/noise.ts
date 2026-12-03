// Noise between strikes: an averaged spectrum of the quiet input, mains hum
// (50 or 60 Hz and its harmonics) and other tonal noise such as whine.

import { fft } from './fft';
import type { Samples } from './pitch';

export const NOISE_FFT = 32768; // ~0,68 s at 48 kHz, 1,5 Hz bins: 50 and 60 Hz stay well apart
const AVERAGE = 4; // spectra averaged per report
const HUM_HARMONICS = 8;

export interface HumLine {
  /** Harmonic number of the mains frequency. */
  k: number;
  freq: number;
  /** Level, dB relative to full scale (same scale as the level meter). */
  db: number;
  /** How far it stands above the noise around it, dB. */
  overDb: number;
}

export interface Hum {
  mains: 50 | 60;
  lines: HumLine[];
  /** All hum lines together, dB. */
  totalDb: number;
  /** Mostly odd harmonics (150, 250 Hz…): buzz from dimmers, transformers or a ground loop. */
  buzzy: boolean;
}

export interface NoiseReport {
  /** Log-spaced display bands from 20 Hz up, dB per band. */
  bands: { freq: number; db: number }[];
  /** Broadband noise level, dB (RMS of the quiet input). */
  totalDb: number;
  hum: Hum | null;
  /** Other tonal peaks (whine, interference), loudest first. */
  tones: { freq: number; db: number; overDb: number }[];
  sampleRate: number;
}

let windowCache: { n: number; w: Float64Array; sumSq: number } | null = null;
function hann(n: number) {
  if (windowCache?.n === n) return windowCache;
  const w = new Float64Array(n);
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    sumSq += w[i] * w[i];
  }
  windowCache = { n, w, sumSq };
  return windowCache;
}

/** One-sided power spectrum, scaled so summing the bins of a tone gives its mean-square level. */
export function powerSpectrum(x: Samples): Float64Array {
  const n = x.length;
  const { w, sumSq } = hann(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  for (let i = 0; i < n; i++) re[i] = (x[i] - mean) * w[i];
  fft(re, im);
  const out = new Float64Array(n / 2);
  const scale = 2 / (n * sumSq);
  for (let k = 1; k < n / 2; k++) out[k] = (re[k] * re[k] + im[k] * im[k]) * scale;
  return out;
}

const db = (p: number) => 10 * Math.log10(p + 1e-20);

function median(values: number[]): number {
  const v = values.slice().sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : 0;
}

/** Power of a tone near `freq`: peak bin ±2 bins within ±1,5 Hz. Also the local noise per bin around it. */
function toneAt(p: Float64Array, binHz: number, freq: number) {
  const c = Math.round(freq / binHz);
  const reach = Math.max(1, Math.round(1.5 / binHz));
  let peak = c;
  for (let k = c - reach; k <= c + reach; k++) if (p[k] > p[peak]) peak = k;
  let power = 0;
  for (let k = peak - 2; k <= peak + 2; k++) power += p[k] ?? 0;
  const around: number[] = [];
  const near = Math.round(4 / binHz);
  const far = Math.round(20 / binHz);
  for (let k = c - far; k <= c + far; k++) if (Math.abs(k - c) > near && k > 0 && k < p.length) around.push(p[k]);
  const local = median(around) * 5; // same 5-bin width as the tone sum
  return { freq: peak * binHz, power, overDb: db(power) - db(local) };
}

export function analyzeNoise(p: Float64Array, sampleRate: number): NoiseReport {
  const n = p.length * 2;
  const binHz = sampleRate / n;
  let total = 0;
  for (let k = 1; k < p.length; k++) total += p[k];

  // Mains hum: whichever of 50 or 60 Hz has the stronger series of harmonics.
  let hum: Hum | null = null;
  for (const mains of [50, 60] as const) {
    const lines: HumLine[] = [];
    let score = 0;
    for (let k = 1; k <= HUM_HARMONICS; k++) {
      const t = toneAt(p, binHz, k * mains);
      if (t.overDb >= 10) {
        lines.push({ k, freq: t.freq, db: db(t.power), overDb: t.overDb });
        score += t.overDb;
      }
    }
    if (lines.length && (!hum || score > hum.lines.reduce((s, l) => s + l.overDb, 0))) {
      const power = lines.reduce((s, l) => s + 10 ** (l.db / 10), 0);
      const odd = lines.filter((l) => l.k % 2 === 1 && l.k > 1).reduce((s, l) => s + 10 ** (l.db / 10), 0);
      hum = { mains, lines, totalDb: db(power), buzzy: odd > 0.5 * power };
    }
  }

  // Other tonal peaks above 20 Hz, away from the hum lines.
  const tones: NoiseReport['tones'] = [];
  const near = (f: number) => hum?.lines.some((l) => Math.abs(l.freq - f) < 4) || [50, 60].some((m) => Math.abs((f / m) - Math.round(f / m)) * m < 2 && f < m * HUM_HARMONICS + 5);
  const step = Math.max(1, Math.round(10 / binHz));
  for (let k = Math.round(20 / binHz); k < p.length - 2; k += step) {
    let peak = k;
    for (let j = k; j < Math.min(p.length - 2, k + step); j++) if (p[j] > p[peak]) peak = j;
    if (p[peak] < p[peak - 1] || p[peak] < p[peak + 1]) continue;
    const t = toneAt(p, binHz, peak * binHz);
    if (t.overDb >= 20 && !near(t.freq) && !tones.some((x) => Math.abs(x.freq - t.freq) < 10)) tones.push({ freq: t.freq, db: db(t.power), overDb: t.overDb });
  }
  tones.sort((a, b) => b.db - a.db);

  // Display bands, 1/6 octave from 20 Hz to Nyquist; dB per band (mean bin power).
  const bands: NoiseReport['bands'] = [];
  for (let f = 20; f < sampleRate / 2; f *= 2 ** (1 / 6)) {
    const lo = Math.max(1, Math.floor(f / binHz));
    const hi = Math.min(p.length - 1, Math.max(lo, Math.floor((f * 2 ** (1 / 6)) / binHz)));
    let s = 0;
    let max = 0;
    for (let k = lo; k <= hi; k++) {
      s += p[k];
      max = Math.max(max, p[k]);
    }
    // Show tonal peaks at their own height so hum lines are visible.
    bands.push({ freq: f * 2 ** (1 / 12), db: db(Math.max(s / (hi - lo + 1), max / 5)) });
  }

  return { bands, totalDb: db(total), hum, tones: tones.slice(0, 3), sampleRate };
}

/**
 * Collects quiet input (no key ringing) and reports every few spectra.
 * A strike resets the partial block so a note never leaks into the noise.
 */
export class NoiseMeter {
  private buf = new Float32Array(NOISE_FFT);
  private fill = 0;
  private acc: Float64Array | null = null;
  private count = 0;

  constructor(private readonly sampleRate: number) {}

  push(hop: Samples, quiet: boolean): NoiseReport | null {
    if (!quiet) {
      this.fill = 0;
      return null;
    }
    const take = Math.min(hop.length, NOISE_FFT - this.fill);
    this.buf.set(hop.subarray(0, take), this.fill);
    this.fill += take;
    if (this.fill < NOISE_FFT) return null;
    this.fill = 0;
    const p = powerSpectrum(this.buf);
    if (!this.acc) this.acc = new Float64Array(p.length);
    for (let k = 0; k < p.length; k++) this.acc[k] += p[k];
    this.count++;
    // First report after one block, then a running average of AVERAGE blocks.
    const avg = new Float64Array(p.length);
    for (let k = 0; k < p.length; k++) avg[k] = this.acc[k] / this.count;
    if (this.count >= AVERAGE) {
      this.acc = avg.map((v) => v * (AVERAGE - 1));
      this.count = AVERAGE - 1;
    }
    return analyzeNoise(avg, this.sampleRate);
  }
}

export type SnrVerdict = 'good' | 'ok' | 'noisy';

/** Plain verdict on signal to noise (strike peak over the quiet floor). */
export function snrVerdict(snrDb: number): SnrVerdict {
  return snrDb >= 60 ? 'good' : snrDb >= 40 ? 'ok' : 'noisy';
}
