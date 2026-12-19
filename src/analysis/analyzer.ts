import { cents, midiName } from './notes';
import { nearestKey, stretchCents, targetFreq, type Stretch } from './stretch';
import { fitPickup, harmonicFrames, type PickupFit } from './pickup';
import { mpm, refineF0, type Samples } from './pitch';
import { NoiseMeter, type NoiseReport } from './noise';

export interface AnalyzerOptions {
  a4: number;
  /** Key to measure against. When null the nearest key is detected. */
  lockMidi: number | null;
  /** Stretched octaves for an acoustic piano. Also widens the key range to 88 and reads the partials of a stiff string. */
  stretch?: Stretch;
}

/** Search limits and partial model for the instrument. */
function pitchMode(stretch: Stretch | undefined) {
  const piano = !!stretch && stretch !== 'none';
  return {
    piano,
    minFreq: piano ? 25 : 35,
    maxFreq: piano ? 4500 : 3000,
    /** A piano string rings for many seconds while the pin is turned: keep reading until it fades. */
    maxCaptureS: piano ? MAX_SUSTAIN_S : MAX_CAPTURE_S,
    /** Pianos are often heard through a microphone, over room noise, and struck softly by a tuner. */
    onsetOverFloorDb: piano ? 12 : ONSET_OVER_FLOOR_DB,
  };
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
  /** Cents the target sits off equal temperament (0 without stretch). */
  stretchCents: number;
  /** Inharmonicity of the string, when measured (piano only). */
  inharmonicity: number;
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

/** Provisional reading while a note is still ringing. The StrikeResult replaces it. */
export interface LiveReading {
  midi: number;
  name: string;
  f0: number;
  cents: number;
  /** Seconds since the strike. */
  t: number;
}

export interface AnalyzerEvents {
  levels: LevelEvent[];
  strikes: StrikeResult[];
  live: LiveReading[];
  noise: NoiseReport[];
}

const HOP = 512;
/** The attack of a tine reads sharp; pitch is measured after this. */
export const SETTLE_S = 0.15;
const MAX_CAPTURE_S = 1.6;
/** Piano: longest a single strike is followed. */
const MAX_SUSTAIN_S = 30;
/** Piano: a re-strike of a string that still rings shows as this rise over the last RESTRIKE_LOOKBACK hops. */
const RESTRIKE_RISE_DB = 4;
const RESTRIKE_LOOKBACK = 6;
const MIN_CAPTURE_S = 0.35;
const ONSET_OVER_FLOOR_DB = 20;
const ONSET_JUMP_DB = 6;
const END_OVER_FLOOR_DB = 8;
/** Below this a block is digital silence, not noise. */
const SILENCE_DB = -120;
/** First live reading this long after the strike (settle time plus a short window). */
const LIVE_FIRST_S = SETTLE_S + 0.09;
/** Then one live reading every this many hops (about 60 ms at 48 kHz). */
const LIVE_EVERY_HOPS = 6;
/** Live readings use at most this much of the settled tone. */
const LIVE_WINDOW_S = 0.5;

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
  /** Hops dropped from the front of a long piano capture: the buffer keeps only the latest MAX_CAPTURE_S. */
  private trimmedHops = 0;
  /** Key of the live readings so far in this capture, to keep reading when the tone gets less clear. */
  private captureMidi: number | null = null;
  private recentDb: number[] = [];
  /** Capture hop of the last StrikeResult sent for a long piano note (0: none yet). */
  private reportedAtHop = 0;

  private noise: NoiseMeter;

  constructor(private readonly sampleRate: number, private options: AnalyzerOptions) {
    this.noise = new NoiseMeter(sampleRate);
  }

  setOptions(options: Partial<AnalyzerOptions>): void {
    // The guided walk moved on (or the lock changed) while a piano string still rings:
    // that string is no longer the key being tuned, so stop following it.
    if (this.capturing && pitchMode(this.options.stretch).piano && 'lockMidi' in options && options.lockMidi !== this.options.lockMidi) this.abandon();
    this.options = { ...this.options, ...options };
  }

  get noiseFloorDb(): number {
    return this.floorDb;
  }

  push(block: Samples): AnalyzerEvents {
    const events: AnalyzerEvents = { levels: [], strikes: [], live: [], noise: [] };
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
    // Exact digital silence (an input still starting up, a muted device) is
    // not the noise floor: leave the floor where it is.
    const silent = db < SILENCE_DB;
    if (Number.isNaN(this.floorDb) && !silent) this.floorDb = db;
    const sr = this.sampleRate;
    const mode = pitchMode(this.options.stretch);
    let onset = db > this.floorDb + mode.onsetOverFloorDb && db > this.prevDb + ONSET_JUMP_DB;
    // A piano string struck again while it still rings rises less, and over a few milliseconds
    // that can straddle two hops: compare with the quietest of the last few hops.
    if (mode.piano && !onset && this.recentDb.length) onset = db > this.floorDb + mode.onsetOverFloorDb && db > Math.min(...this.recentDb) + RESTRIKE_RISE_DB && db > this.prevDb + 1;

    if (this.capturing) {
      const elapsed = ((this.captureHops + this.trimmedHops) * HOP) / sr;
      const restrike = onset && elapsed > 0.2;
      const faded = elapsed > 0.3 && db < this.floorDb + END_OVER_FLOOR_DB;
      if (restrike || faded || elapsed >= mode.maxCaptureS) {
        this.finish(events);
      } else {
        this.capture.push(h);
        this.captureHops++;
        // Long piano notes: keep only the latest stretch of tone, enough for the final reading.
        const keep = Math.ceil((MAX_CAPTURE_S * sr) / HOP) + 1;
        if (this.captureHops > keep) {
          this.capture.shift();
          this.captureHops--;
          this.trimmedHops++;
        }
        this.maybeLive(events);
        // A piano note can ring for half a minute while the pin is turned: send a full
        // reading every MAX_CAPTURE_S, so the map and the guided walk keep up.
        const hops = this.captureHops + this.trimmedHops;
        if (mode.piano && ((hops - this.reportedAtHop) * HOP) / sr >= MAX_CAPTURE_S) this.report(events);
      }
    }
    if (!this.capturing) {
      if (onset) {
        this.capturing = true;
        this.capture = this.lastHop ? [this.lastHop, h] : [h];
        this.captureHops = 1;
        this.trimmedHops = 0;
        this.reportedAtHop = 0;
        this.captureMidi = null;
      } else {
        // Follow the noise floor: quickly down, slowly up (about 2 dB per second).
        if (!silent && !Number.isNaN(this.floorDb)) this.floorDb = db < this.floorDb ? 0.7 * this.floorDb + 0.3 * db : this.floorDb + (0.02 * HOP) / 512;
      }
    }
    events.levels.push({ db, floorDb: this.floorDb, capturing: this.capturing });
    // Noise is measured only while nothing rings: no capture, and near the floor.
    const report = this.noise.push(h, !silent && !this.capturing && !onset && db < this.floorDb + 6);
    if (report) events.noise.push(report);
    this.prevDb = db;
    this.lastHop = h;
    this.recentDb.push(db);
    if (this.recentDb.length > RESTRIKE_LOOKBACK) this.recentDb.shift();
  }

  private nextLiveHop = 0;

  private maybeLive(events: AnalyzerEvents): void {
    const sr = this.sampleRate;
    const firstHop = Math.ceil((LIVE_FIRST_S * sr) / HOP) + 1;
    const hops = this.captureHops + this.trimmedHops;
    if (hops < firstHop) {
      this.nextLiveHop = firstHop;
      return;
    }
    if (hops < this.nextLiveHop) return;
    this.nextLiveHop = hops + LIVE_EVERY_HOPS;
    // Once the attack has been trimmed off a long capture, the whole buffer is settled tone.
    const onset = this.trimmedHops ? -Math.round(SETTLE_S * sr) : HOP;
    const r = liveReading(this.joinCapture(), onset, sr, this.options, this.captureMidi);
    if (r) {
      r.t = ((hops - 1) * HOP) / sr;
      this.captureMidi = r.midi;
      events.live.push(r);
    }
  }

  private joinCapture(): Float32Array {
    const total = this.capture.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(total);
    let o = 0;
    for (const c of this.capture) {
      samples.set(c, o);
      o += c.length;
    }
    return samples;
  }

  /** Reading of the capture so far: the whole strike, or for a long piano note its latest tone. */
  private report(events: AnalyzerEvents): void {
    const samples = this.joinCapture();
    // One hop from before the onset; a trimmed piano capture is the latest tone only, all settled.
    const preRoll = this.trimmedHops > 0 ? -Math.round(SETTLE_S * this.sampleRate) : HOP;
    const result = analyzeStrike(samples, preRoll, this.sampleRate, this.options, this.floorDb);
    if (result) events.strikes.push(result);
    this.reportedAtHop = this.captureHops + this.trimmedHops;
  }

  private finish(events: AnalyzerEvents): void {
    // A piano note already reported recently needs no second reading of the same tone.
    const sinceReport = ((this.captureHops + this.trimmedHops - this.reportedAtHop) * HOP) / this.sampleRate;
    if (this.reportedAtHop === 0 || sinceReport >= 0.5) this.report(events);
    this.abandon();
  }

  private abandon(): void {
    this.capturing = false;
    this.capture = [];
    this.captureHops = 0;
    this.trimmedHops = 0;
    this.reportedAtHop = 0;
    this.captureMidi = null;
  }
}

/**
 * Quick pitch of a note that is still ringing: the settled tone so far, at most
 * the last LIVE_WINDOW_S. Less precise than analyzeStrike, but within a few
 * tenths of a second of the strike.
 */
export function liveReading(samples: Samples, onset: number, sampleRate: number, options: AnalyzerOptions, hintMidi: number | null = null): LiveReading | null {
  const sr = sampleRate;
  const settleStart = onset + Math.round(SETTLE_S * sr);
  const start = Math.max(settleStart, samples.length - Math.round(LIVE_WINDOW_S * sr));
  const x = samples.subarray(start);
  if (x.length < 2048) return null;
  const { a4, lockMidi, stretch } = options;
  const mode = pitchMode(stretch);
  let coarse: number;
  if (lockMidi != null) coarse = targetFreq(lockMidi, a4, stretch);
  else {
    const p = mpm(x.subarray(Math.max(0, x.length - 8192)), sr, mode.minFreq, mode.maxFreq);
    if (p && p.clarity >= 0.6) coarse = p.freq;
    // Beating unisons and a fading piano tone blur the period: stay on the key this strike already showed.
    else if (mode.piano && hintMidi != null) coarse = targetFreq(hintMidi, a4, stretch);
    else return null;
  }
  const refined = refineF0(x, sr, coarse, mode.piano ? 6 : 4, lockMidi != null ? 0.06 : 0.04, mode.piano);
  if (!Number.isFinite(refined.f0)) return null;
  const midi = lockMidi ?? nearestKey(refined.f0, a4, stretch);
  return { midi, name: midiName(midi), f0: refined.f0, cents: cents(refined.f0, targetFreq(midi, a4, stretch)), t: (samples.length - onset) / sr };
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

  const { a4, lockMidi, stretch } = options;
  const mode = pitchMode(stretch);
  let coarse: number;
  if (lockMidi != null) {
    coarse = targetFreq(lockMidi, a4, stretch);
  } else {
    const p = mpm(settled.subarray(0, Math.min(settled.length, 8192)), sr, mode.minFreq, mode.maxFreq);
    if (!p || p.clarity < 0.5) return null;
    coarse = p.freq;
  }
  const refined = refineF0(settled, sr, coarse, 8, lockMidi != null ? 0.06 : 0.04, mode.piano);
  const midi = lockMidi ?? nearestKey(refined.f0, a4, stretch);
  const targetHz = targetFreq(midi, a4, stretch);

  const trace: TracePoint[] = [];
  const win = refined.f0 < 45 ? 8192 : refined.f0 < 80 ? 4096 : 2048;
  const step = 1024;
  for (let start = Math.max(0, onset); start + win <= samples.length; start += step) {
    const p = mpm(samples.subarray(start, start + win), sr, Math.max(20, targetHz / 2.5), Math.min(mode.maxFreq + 1000, targetHz * 2.5));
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
    stretchCents: stretchCents(midi, stretch ?? 'none'),
    inharmonicity: refined.inharmonicity,
    cents: cents(refined.f0, targetHz),
    locked: lockMidi != null,
    trace,
    harmonicsDb: refined.harmonicsDb,
    peakDb: peakDb(samples.subarray(Math.max(0, onset))),
    noiseFloorDb,
    durationS: (samples.length - onset) / sr,
    // The pickup curve is a Rhodes tine model; a piano string has none.
    pickup: mode.piano ? null : fitPickup(harmonicFrames(samples, onset, sr, refined.f0)),
  };
}
