// Settings and readings kept on this device. Version 1 uses localStorage;
// sessions and history move to IndexedDB in a later milestone.
import type { InputChannel } from './audio/engine';
import type { Instrument, PianoSize } from './analysis/stretch';
import type { ZoneId } from './analysis/zones';

export interface Settings {
  a4: number;
  deviceId: string | null;
  channel: InputChannel;
  tolerance: 1 | 3 | 5;
  walk: boolean;
  keepAwake: boolean;
  instrumentName: string;
  /** Rhodes: plain equal temperament. Piano: 88 keys and stretched octaves. */
  instrument: Instrument;
  /** How much stretch a piano gets: an upright needs more than a grand. */
  pianoSize: PianoSize;
  /** What the pickup offset is matched against: the reference key or a voicing zone. */
  voicingTarget: 'reference' | ZoneId;
}

export interface Readings {
  /** Latest cents offset per key (MIDI number). */
  cents: Record<number, number>;
  /** Latest H2 − H1 in dB per key. */
  voicing: Record<number, number>;
  /** Last few pickup-offset estimates per key, in curve widths (newest last). */
  pickup: Record<number, number[]>;
  /** Voicing reference captured by the player. */
  reference: { midi: number; h2: number; offset?: number } | null;
}

/** How many strikes per key the pickup estimate averages. */
export const PICKUP_STRIKES = 3;

export function pickupStats(list: number[] | undefined): { mean: number; spread: number; n: number } | null {
  if (!list || list.length === 0) return null;
  const mean = list.reduce((a, b) => a + b, 0) / list.length;
  const spread = list.length > 1 ? Math.max(...list) - Math.min(...list) : 0;
  return { mean, spread, n: list.length };
}

export const DEFAULT_SETTINGS: Settings = {
  a4: 440,
  deviceId: null,
  channel: 'mix',
  tolerance: 1,
  walk: false,
  keepAwake: true,
  instrumentName: 'My Mark I',
  instrument: 'rhodes',
  pianoSize: 'upright',
  voicingTarget: 'reference',
};

export const EMPTY_READINGS: Readings = { cents: {}, voicing: {}, pickup: {}, reference: null };

/** Fields from the removed p/f/ff dynamics feature, dropped from saved data on load. */
const RETIRED = ['dynamicCal', 'dynamics', 'recentPeaks', 'strength'];

const SETTINGS_KEY = 'timbra.settings.v1';
/** Each instrument keeps its own readings, so a piano never overwrites the Rhodes map. */
const READINGS_KEY: Record<Instrument, string> = { rhodes: 'timbra.readings.v1', piano: 'timbra.readings.piano.v1' };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const saved = JSON.parse(raw);
    for (const k of RETIRED) delete saved[k];
    if (saved.reference) delete saved.reference.strength;
    return { ...fallback, ...saved };
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or storage full: keep working without saving.
  }
}

export const loadSettings = () => load<Settings>(SETTINGS_KEY, DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => save(SETTINGS_KEY, s);
export const loadReadings = (instrument: Instrument) => load<Readings>(READINGS_KEY[instrument], EMPTY_READINGS);
export const saveReadings = (instrument: Instrument, r: Readings) => save(READINGS_KEY[instrument], r);
