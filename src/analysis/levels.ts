// Which dynamic (p, f or ff) a strike was played at, from its peak level.
//
// Peak level follows hammer speed directly, for every strike, whatever the
// pickup fit says. Absolute levels depend on the interface gain and the
// Rhodes volume, so the cutoffs come from the player's own p and ff: either
// a short calibration (play your p, then your ff) or, until then, the spread
// of the strikes played so far.

import type { Dynamic } from './zones';

/** Typical peak levels of the player's p and ff, dBFS. */
export interface DynamicCal {
  p: number;
  ff: number;
}

export interface DynamicEdges {
  /** Peaks at or above this are f. */
  f: number;
  /** Peaks at or above this are ff. */
  ff: number;
  source: 'calibrated' | 'auto' | 'default';
}

/** Used before there is any calibration or enough strikes. */
const DEFAULT_CAL: DynamicCal = { p: -36, ff: -12 };
const MIN_AUTO_STRIKES = 6;
const MIN_AUTO_SPREAD_DB = 10;

function percentile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** The player's p and ff estimated from recent strikes, or null when they don't cover a wide enough range yet. */
export function autoCal(peaks: number[]): DynamicCal | null {
  if (peaks.length < MIN_AUTO_STRIKES) return null;
  const s = peaks.slice().sort((a, b) => a - b);
  const p = percentile(s, 0.1);
  const ff = percentile(s, 0.9);
  return ff - p >= MIN_AUTO_SPREAD_DB ? { p, ff } : null;
}

/** Cutoffs halfway between p and f, and between f and ff (f sits midway between p and ff). */
export function dynamicEdges(cal: DynamicCal | null, recentPeaks: number[]): DynamicEdges {
  const auto = cal ? null : autoCal(recentPeaks);
  const use = cal ?? auto ?? DEFAULT_CAL;
  const range = use.ff - use.p;
  return { f: use.p + range / 4, ff: use.p + (3 * range) / 4, source: cal ? 'calibrated' : auto ? 'auto' : 'default' };
}

export function dynamicOfLevel(peakDb: number, edges: DynamicEdges): Dynamic {
  return peakDb >= edges.ff ? 'ff' : peakDb >= edges.f ? 'f' : 'p';
}
