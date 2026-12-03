// Settings and readings kept on this device. Version 1 uses localStorage;
// sessions and history move to IndexedDB in a later milestone.
import type { InputChannel } from './audio/engine';
import { MARK_I_73 } from './analysis/notes';

export interface Settings {
  a4: number;
  deviceId: string | null;
  channel: InputChannel;
  tolerance: 1 | 3 | 5;
  walk: boolean;
  keepAwake: boolean;
  instrumentName: string;
}

export interface Readings {
  /** Latest cents offset per key (MIDI number). */
  cents: Record<number, number>;
  /** Latest H2 − H1 in dB per key. */
  voicing: Record<number, number>;
  /** Voicing reference captured by the player. */
  reference: { midi: number; h2: number } | null;
}

export const DEFAULT_SETTINGS: Settings = {
  a4: 440,
  deviceId: null,
  channel: 'mix',
  tolerance: 1,
  walk: false,
  keepAwake: true,
  instrumentName: 'My Mark I',
};

export const KEY_RANGE = MARK_I_73;

const SETTINGS_KEY = 'timbra.settings.v1';
const READINGS_KEY = 'timbra.readings.v1';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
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
export const loadReadings = () => load<Readings>(READINGS_KEY, { cents: {}, voicing: {}, reference: null });
export const saveReadings = (r: Readings) => save(READINGS_KEY, r);
