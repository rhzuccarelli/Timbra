import { cents, freqToMidi, midiName, midiToFreq } from './notes';
import { fitPickup, harmonicFrames, type PickupFit } from './pickup';
import { mpm, refineF0, type Samples } from './pitch';

export interface AnalyzerOptions {
  a4: number;
  /** Key to measure against. When null the nearest key is detected. */
  lockMidi: number | null;
}

export interface TracePoint {
  /** Seconds after the strike. */
  t: number;
  cents: number;
}

export interface StrikeResult {
  midi: number;
  name: string;
  f0: number;
  targetHz: number;
  cents: number;
  locked: boolean;
  trace: TracePoint[];
  /** Harmonic levels H1..H8 in dB relative to H1. */
  harmonicsDb: number[];
  peakDb: number;
  noiseFloorDb: number;
  durationS: number;
  /** Estimated position of the tine on the pickup curve. Null when the strike was too short or too quiet. */
  pickup: PickupFit | null;
}

export interface LevelEvent {
  db: number;
  floorDb: number;
  capturing: boolean;
}

export interface AnalyzerEvents {
  levels: LevelEvent[];
  strikes: StrikeResult[];
}

const HOP = 512;
/** The attack of a tine reads sharp; pitch is measured after this. */
export const SETTLE_S = 0.15;
const MAX_CAPTURE_S = 1.6;
const MIN_CAPTURE_S = 0.35;
const ONSET_OVER_FLOOR_DB = 20;
const ONSET_JUMP_DB = 6;
const END_OVER_FLOOR_DB = 8;

function rmsDb(x: Samples): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return 10 * Math.log10(s / x.length + 1e-14);
}

function peakDb(x: Samples): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return 20 * Math.log10(p + 1e-12);
}

/**
 * Streaming strike detector. Feed it audio blocks; it reports input levels and,
 * after each key strike has rung long enough, one StrikeResult.
 */
export class Analyzer {
  private hop = new Float32Array(HOP);
  private hopFill = 0;
  private lastHop: Float32Array | null = null;
  private floorDb = NaN;
  private prevDb = -140;
  private capture: Float32Array[] = [];
  private captureHops = 0;
  private capturing = false;

  constructor(private readonly sampleRate: number, private options: AnalyzerOptions) {}

  setOptions(options: Partial<AnalyzerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  get noiseFloorDb(): number {
    return this.floorDb;
  }

  push(block: Samples): AnalyzerEvents {
    const events: AnalyzerEvents = { levels: [], strikes: [] };
    let i = 0;
    while (i < block.length) {
      const take = Math.min(HOP - this.hopFill, block.length - i);
      for (let k = 0; k < take; k++) this.hop[this.hopFill + k] = block[i + k];
      this.hopFill += take;
      i += take;
      if (this.hopFill === HOP) {
        this.processHop(this.hop.slice(), events);
        this.hopFill = 0;
      }
    }
    return events;
  }

  private processHop(h: Float32Array, events: AnalyzerEvents): void {
    const db = rmsDb(h);
    if (Number.isNaN(this.floorDb)) this.floorDb = db;
    const sr = this.sampleRate;
    const onset = db > this.floorDb + ONSET_OVER_FLOOR_DB && db > this.prevDb + ONSET_JUMP_DB;

    if (this.capturing) {
      const elapsed = (this.captureHops * HOP) / sr;
      const restrike = onset && elapsed > 0.2;
      const faded = elapsed > 0.3 && db < this.floorDb + END_OVER_FLOOR_DB;
      if (restrike || faded || elapsed >= MAX_CAPTURE_S) {
        this.finish(events);
      } else {
        this.capture.push(h);
        this.captureHops++;
      }
    }
    if (!this.capturing) {
      if (onset) {
        this.capturing = true;
        this.capture = this.lastHop ? [this.lastHop, h] : [h];
        this.captureHops = 1;
      } else {
        // Follow the noise floor: quickly down, slowly up (about 2 dB per second).
        this.floorDb = db < this.floorDb ? 0.7 * this.floorDb + 0.3 * db : this.floorDb + (0.02 * HOP) / 512;
      }
    }
    events.levels.push({ db, floorDb: this.floorDb, capturing: this.capturing });
    this.prevDb = db;
    this.lastHop = h;
  }

  private finish(events: AnalyzerEvents): void {
    this.capturing = false;
    const total = this.capture.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(total);
    let o = 0;
    for (const c of this.capture) {
      samples.set(c, o);
      o += c.length;
    }
    this.capture = [];
    this.captureHops = 0;
    const preRoll = HOP; // one hop from before the onset
    const result = analyzeStrike(samples, preRoll, this.sampleRate, this.options, this.floorDb);
    if (result) events.strikes.push(result);
  }
}

/**
 * Measure one captured strike. `onset` is the sample index where the strike began.
 * Exported separately so it can be tested on synthetic signals.
 */
export function analyzeStrike(
  samples: Samples,
  onset: number,
  sampleRate: number,
  options: AnalyzerOptions,
  noiseFloorDb = NaN,
): StrikeResult | null {
  const sr = sampleRate;
  if (samples.length - onset < MIN_CAPTURE_S * sr) return null;
  const settleStart = onset + Math.round(SETTLE_S * sr);
  const settleEnd = Math.min(samples.length, settleStart + Math.round(1.2 * sr));
  const settled = samples.subarray(settleStart, settleEnd);
  if (settled.length < 4096) return null;

  const { a4, lockMidi } = options;
  let coarse: number;
  if (lockMidi != null) {
    coarse = midiToFreq(lockMidi, a4);
  } else {
    const p = mpm(settled.subarray(0, Math.min(settled.length, 8192)), sr);
    if (!p || p.clarity < 0.5) return null;
    coarse = p.freq;
  }
  const refined = refineF0(settled, sr, coarse, 8, lockMidi != null ? 0.06 : 0.04);
  const midi = lockMidi ?? Math.round(freqToMidi(refined.f0, a4));
  const targetHz = midiToFreq(midi, a4);

  const trace: TracePoint[] = [];
  const win = refined.f0 < 80 ? 4096 : 2048;
  const step = 1024;
  for (let start = onset; start + win <= samples.length; start += step) {
    const p = mpm(samples.subarray(start, start + win), sr, Math.max(30, targetHz / 2.5), Math.min(4000, targetHz * 2.5));
    if (!p || p.clarity < 0.6) continue;
    let f = p.freq;
    // Fold octave slips onto the measured key.
    while (f > targetHz * 1.414) f /= 2;
    while (f < targetHz / 1.414) f *= 2;
    const c = Math.max(-60, Math.min(60, cents(f, targetHz)));
    trace.push({ t: (start + win / 2 - onset) / sr, cents: c });
  }

  return {
    midi,
    name: midiName(midi),
    f0: refined.f0,
    targetHz,
    cents: cents(refined.f0, targetHz),
    locked: lockMidi != null,
    trace,
    harmonicsDb: refined.harmonicsDb,
    peakDb: peakDb(samples.subarray(onset)),
    noiseFloorDb,
    durationS: (samples.length - onset) / sr,
    pickup: fitPickup(harmonicFrames(samples, onset, sr, refined.f0)),
  };
}
