// Voicing across dynamics. A louder strike makes the tine swing wider on the
// pickup curve, so every key gets brighter from p to ff. How much brighter
// depends on where the tine rests (its offset): near the centre it turns
// hollow and barks early, far out it hardly changes. Matching offsets makes
// keys match at every dynamic, not only at the one you happened to play.

import { modelHarmonics } from './pickup';
import { DYNAMICS, type Dynamic } from './zones';

export interface DynReading {
  /** H2 − H1, dB. */
  h2: number;
  /** H3 − H1, dB. */
  h3: number;
  /** Peak level of the strike, dBFS. Sets the dynamic. */
  peakDb?: number;
  /** Fitted swing right after the strike, curve widths. Missing when the pickup fit was weak. */
  swing?: number;
  /** Swing in the middle of the window H2 − H1 was measured over (the tone decays). */
  at?: number;
}

/**
 * The swing that matches a measured H2 − H1: the tone is measured from 0,15 s
 * to at most 1,35 s after the strike, while the swing decays as e^(−t/τ).
 */
export function measuredSwing(swing: number, tau: number, durationS: number, settleS = 0.15): number {
  const mid = settleS + Math.min(1.2, Math.max(0, durationS - settleS)) / 2;
  return swing * Math.exp(-mid / tau);
}

export type KeyDynamics = Partial<Record<Dynamic, DynReading>>;

/** H2 − H1 and H3 − H1 the model predicts for a tine at this offset and swing. */
export function modelVoicing(offset: number, swing: number): { h2: number; h3: number } {
  const h = modelHarmonics(offset, swing, 3);
  return { h2: h[1] - h[0], h3: h[2] - h[0] };
}

/** Model curve of H2 − H1 against swing, for drawing. */
export function voicingCurve(offset: number, from = 0.1, to = 2.4, steps = 48): { swing: number; h2: number }[] {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const swing = from + ((to - from) * i) / steps;
    out.push({ swing, h2: modelVoicing(offset, swing).h2 });
  }
  return out;
}

/** The first dynamic not captured yet for a key, in the order p, f, ff. */
export function nextDynamic(d: KeyDynamics | undefined): Dynamic | null {
  return DYNAMICS.find((k) => !d?.[k]) ?? null;
}

/** How much brighter the key gets from p to ff (H2 − H1 at ff minus at p), dB. */
export function growth(d: KeyDynamics | undefined): number | undefined {
  return d?.p && d?.ff ? d.ff.h2 - d.p.h2 : undefined;
}

/**
 * Mean difference between a key's measured H2 − H1 and what the target offset
 * would give at the same swings. Positive: brighter than the target.
 */
export function vsTarget(d: KeyDynamics | undefined, targetOffset: number): number | undefined {
  const pts = DYNAMICS.map((k) => d?.[k]).filter((x): x is DynReading & { at: number } => !!x && x.at !== undefined);
  if (!pts.length) return undefined;
  return pts.reduce((sum, r) => sum + (r.h2 - modelVoicing(targetOffset, r.at).h2), 0) / pts.length;
}

/**
 * How a key's p-to-ff growth compares with its neighbours' (median of up to 3
 * measured keys each side). Positive: turns bright faster than its neighbours.
 */
export function growthVsNeighbours(all: Record<number, KeyDynamics>, midi: number, reach = 3): number | undefined {
  const g = growth(all[midi]);
  if (g === undefined) return undefined;
  const around: number[] = [];
  for (let m = midi - reach; m <= midi + reach; m++) {
    if (m === midi) continue;
    const v = growth(all[m]);
    if (v !== undefined) around.push(v);
  }
  if (around.length < 2) return undefined;
  around.sort((a, b) => a - b);
  const mid = around.length >> 1;
  const median = around.length % 2 ? around[mid] : (around[mid - 1] + around[mid]) / 2;
  return g - median;
}
