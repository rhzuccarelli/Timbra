// Voicing zones on the pickup curve. These are Timbra's own approximate
// presets, worked out from the phi(u) = 1/(1+u²) model, not factory values:
// with a soft strike the 2nd harmonic is strongest near the centre, almost
// vanishes at the curve's inflection (u ≈ 0,58, where the fundamental is
// loudest) and comes back, weaker, further out.

export type ZoneId = 'hollow' | 'bell' | 'round' | 'warm' | 'mellow';

export interface Zone {
  id: ZoneId;
  index: number;
  name: string;
  /** Range of the tine's rest offset, in curve widths. */
  from: number;
  to: number;
  sound: string;
}

export const ZONES: Zone[] = [
  { id: 'hollow', index: 1, name: 'Hollow', from: 0, to: 0.25, sound: 'Tine almost on centre. Strong 2nd harmonic, little fundamental: thin and nasal.' },
  { id: 'bell', index: 2, name: 'Bell', from: 0.25, to: 0.5, sound: 'Strong 2nd harmonic over a clear fundamental: glassy, bell-like, barks early.' },
  { id: 'round', index: 3, name: 'Round', from: 0.5, to: 0.85, sound: 'Around the steepest part of the curve. Loudest fundamental, cleanest when soft, barks when hard.' },
  { id: 'warm', index: 4, name: 'Warm', from: 0.85, to: 1.4, sound: 'Lower output, soft 2nd harmonic: warm, needs a hard strike to bark.' },
  { id: 'mellow', index: 5, name: 'Mellow', from: 1.4, to: 2.5, sound: 'Far off centre. Quiet and clean, changes little with touch.' },
];

export function zoneOf(offset: number): Zone {
  return ZONES.find((z) => offset < z.to) ?? ZONES[ZONES.length - 1];
}

export function zoneById(id: string): Zone | undefined {
  return ZONES.find((z) => z.id === id);
}

/**
 * How far the offset is from a zone, in curve widths: 0 inside it, negative
 * when the tine is too close to the centre, positive when too far from it.
 */
export function distanceToZone(offset: number, zone: Zone): number {
  if (offset < zone.from) return offset - zone.from;
  if (offset > zone.to) return offset - zone.to;
  return 0;
}

/** Playing dynamic: piano, forte, fortissimo. */
export type Dynamic = 'p' | 'f' | 'ff';
export const DYNAMICS: Dynamic[] = ['p', 'f', 'ff'];
/** Swing (curve widths) where f and ff begin. Approximate; the tine's swing grows with hammer speed. */
export const DYNAMIC_EDGES = { f: 0.5, ff: 1.2 };

/** Dynamic of a strike from the fitted swing (curve widths). */
export function dynamicOf(swing: number): Dynamic {
  return swing < DYNAMIC_EDGES.f ? 'p' : swing < DYNAMIC_EDGES.ff ? 'f' : 'ff';
}

/** Offset in the middle of a zone, used as the target position. */
export function zoneCentre(zone: Zone): number {
  return (zone.from + zone.to) / 2;
}

/** The tine crosses the pickup centre (the source of bark) when its swing exceeds its offset. */
export function barks(offset: number, swing: number): boolean {
  return swing > offset;
}
