// Estimate where the tine sits on the pickup's magnetic curve.
//
// Model (the usual one for Rhodes pickups, and the one in the Rhodes action lab):
// the flux through the coil falls off with the tine tip's distance u from the
// pickup centre as  phi(u) = 1 / (1 + u²),  u measured in "curve widths" w.
// The tine swings as  u(t) = offset + a(t)·sin(ωt),  with a(t) = a0·e^(−t/τ),
// and the coil voltage is dphi/dt. Because the curve is not a straight line,
// the output has harmonics, and how they change as the swing decays tells us
// both the offset and the swing. Everything is relative to w, so no calibration
// in millimetres is needed for the shape.
//
// The fit is a grid search over (offset, a0, τ) against H1..H3 measured frame
// by frame through the decay, with a free overall gain.

import type { Samples } from './pitch';

export interface HarmonicFrame {
  /** Seconds after the strike, at the frame centre. */
  t: number;
  /** H1..H3 levels in dB (absolute, arbitrary reference). */
  db: number[];
}

export interface PickupFit {
  /** Rest position of the tine tip from the pickup centre, in curve widths. Sign cannot be told from sound. */
  offset: number;
  /** Swing (peak) right after the strike, in curve widths. */
  swing: number;
  /** Swing at the end of the measured decay, in curve widths. */
  swingEnd: number;
  /** Amplitude decay time constant of the tine, seconds. */
  tau: number;
  /** Fit error, dB RMS over all frames and harmonics. */
  errorDb: number;
  frames: number;
  /** True when the fit is good enough to show without a warning. */
  confident: boolean;
}

export const HARMONICS = 3;

/** Flux through the coil for tine position u (in curve widths). */
export function flux(u: number): number {
  return 1 / (1 + u * u);
}

// ---------- model table: harmonic levels of dphi/dt for (offset, swing) ----------

const OFFSETS = 101; // 0 .. 2.5
const OFFSET_MAX = 2.5;
const SWINGS = 160; // log-spaced 0.01 .. 6
const SWING_MIN = 0.01;
const SWING_MAX = 6;
const LOG_MIN = Math.log(SWING_MIN);
const LOG_STEP = (Math.log(SWING_MAX) - LOG_MIN) / (SWINGS - 1);
const FLOOR_DB = -140;

let table: Float32Array | null = null; // [offsetIdx][swingIdx][k]

/** Harmonic amplitudes (k = 1..n) of d/dθ phi(offset + swing·sin θ), in dB. */
export function modelHarmonics(offset: number, swing: number, n = HARMONICS): number[] {
  const N = 128;
  const out: number[] = [];
  const vals = new Float64Array(N);
  for (let i = 0; i < N; i++) vals[i] = flux(offset + swing * Math.sin((2 * Math.PI * i) / N));
  for (let k = 1; k <= n; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * k * i) / N;
      re += vals[i] * Math.cos(a);
      im -= vals[i] * Math.sin(a);
    }
    // Differentiation multiplies harmonic k by k (ω is part of the free gain).
    const amp = (k * 2 * Math.hypot(re, im)) / N;
    out.push(Math.max(FLOOR_DB, 20 * Math.log10(amp + 1e-30)));
  }
  return out;
}

function getTable(): Float32Array {
  if (table) return table;
  table = new Float32Array(OFFSETS * SWINGS * HARMONICS);
  for (let o = 0; o < OFFSETS; o++) {
    const offset = (o / (OFFSETS - 1)) * OFFSET_MAX;
    for (let s = 0; s < SWINGS; s++) {
      const swing = Math.exp(LOG_MIN + s * LOG_STEP);
      const h = modelHarmonics(offset, swing);
      for (let k = 0; k < HARMONICS; k++) table[(o * SWINGS + s) * HARMONICS + k] = h[k];
    }
  }
  return table;
}

/** Model level in dB for offset index o, log-swing position (fractional index), harmonic k (0-based). */
function lookup(t: Float32Array, o: number, sPos: number, k: number): number {
  if (sPos <= 0) {
    // Below the table the harmonics scale as swing^k: extrapolate.
    return t[(o * SWINGS) * HARMONICS + k] + 20 * (k + 1) * (sPos * LOG_STEP) / Math.LN10;
  }
  if (sPos >= SWINGS - 1) return t[(o * SWINGS + SWINGS - 1) * HARMONICS + k];
  const i = Math.floor(sPos);
  const f = sPos - i;
  const a = t[(o * SWINGS + i) * HARMONICS + k];
  const b = t[(o * SWINGS + i + 1) * HARMONICS + k];
  return a + (b - a) * f;
}

// ---------- measurement: harmonics frame by frame through the decay ----------

/**
 * Levels of H1..H3 at exact multiples of f0, in Hann-windowed frames from
 * `fromS` after the onset to the end of the capture.
 */
export function harmonicFrames(samples: Samples, onset: number, sampleRate: number, f0: number, fromS = 0.06): HarmonicFrame[] {
  const periods = 10;
  let win = 2048;
  while (win < (periods * sampleRate) / f0 && win < 8192) win *= 2;
  const hop = win / 2;
  const w = new Float64Array(win);
  let wsum = 0;
  for (let i = 0; i < win; i++) {
    w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
    wsum += w[i];
  }
  const frames: HarmonicFrame[] = [];
  for (let start = onset + Math.round(fromS * sampleRate); start + win <= samples.length; start += hop) {
    const db: number[] = [];
    for (let k = 1; k <= HARMONICS; k++) {
      const fk = k * f0;
      if (fk > sampleRate * 0.45) {
        db.push(NaN);
        continue;
      }
      const dphi = (2 * Math.PI * fk) / sampleRate;
      let re = 0;
      let im = 0;
      // Rotating phasor instead of cos/sin per sample.
      let c = 1;
      let s = 0;
      const cd = Math.cos(dphi);
      const sd = Math.sin(dphi);
      for (let i = 0; i < win; i++) {
        const v = samples[start + i] * w[i];
        re += v * c;
        im -= v * s;
        const nc = c * cd - s * sd;
        s = c * sd + s * cd;
        c = nc;
      }
      db.push(20 * Math.log10((2 * Math.hypot(re, im)) / wsum + 1e-20));
    }
    frames.push({ t: (start + win / 2 - onset) / sampleRate, db });
  }
  return frames;
}

// ---------- fit ----------

const TAUS = Array.from({ length: 18 }, (_, i) => 0.25 * Math.pow(1.22, i)); // 0.25 .. ~7.5 s

export function fitPickup(frames: HarmonicFrame[]): PickupFit | null {
  // Keep frames where the strongest harmonic is well clear of the noise.
  let peak = -Infinity;
  for (const f of frames) for (const v of f.db) if (Number.isFinite(v)) peak = Math.max(peak, v);
  const used = frames.filter((f) => Math.max(...f.db.filter(Number.isFinite)) > peak - 45);
  if (used.length < 4) return null;

  // Ignore a harmonic in a frame when it is lost in the noise (60 dB under the frame's strongest).
  const pts: { t: number; k: number; db: number }[] = [];
  for (const f of used) {
    const top = Math.max(...f.db.filter(Number.isFinite));
    f.db.forEach((v, k) => {
      if (Number.isFinite(v) && v > top - 60) pts.push({ t: f.t, k, db: v });
    });
  }
  const t = getTable();
  let best = { err: Infinity, o: 0, s0: 0, tau: 1 };
  const model = new Float64Array(pts.length);

  const evaluate = (o: number, s0Pos: number, tau: number) => {
    let mean = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const sPos = s0Pos - p.t / tau / LOG_STEP;
      model[i] = lookup(t, o, sPos, p.k);
      mean += p.db - model[i];
    }
    mean /= pts.length;
    let err = 0;
    for (let i = 0; i < pts.length; i++) {
      const r = pts[i].db - model[i] - mean;
      err += r * r;
    }
    return err;
  };

  // Coarse grid, then a finer pass around the best point.
  for (let o = 0; o < OFFSETS; o += 2) {
    for (let s = 0; s < SWINGS; s += 3) {
      for (const tau of TAUS) {
        const err = evaluate(o, s, tau);
        if (err < best.err) best = { err, o, s0: s, tau };
      }
    }
  }
  const coarse = best;
  for (let o = Math.max(0, coarse.o - 3); o <= Math.min(OFFSETS - 1, coarse.o + 3); o++) {
    for (let s = Math.max(0, coarse.s0 - 4); s <= Math.min(SWINGS - 1, coarse.s0 + 4); s += 0.5) {
      for (let tf = 0.8; tf <= 1.25; tf += 0.05) {
        const tau = coarse.tau * tf;
        const err = evaluate(o, s, tau);
        if (err < best.err) best = { err, o, s0: s, tau };
      }
    }
  }

  const offset = (best.o / (OFFSETS - 1)) * OFFSET_MAX;
  const swing = Math.exp(LOG_MIN + best.s0 * LOG_STEP);
  const tEnd = used[used.length - 1].t;
  const errorDb = Math.sqrt(best.err / pts.length);
  return {
    offset,
    swing,
    swingEnd: swing * Math.exp(-tEnd / best.tau),
    tau: best.tau,
    errorDb,
    frames: used.length,
    confident: errorDb < 1.5 && used.length >= 6,
  };
}
