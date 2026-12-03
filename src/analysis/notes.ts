// Key names and frequencies. MIDI note numbers are used internally.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** Rhodes Mark I 73: E1 (MIDI 28) to E7 (MIDI 100). */
export const MARK_I_73 = { lowest: 28, highest: 100 } as const;

export function midiName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function cents(freq: number, reference: number): number {
  return 1200 * Math.log2(freq / reference);
}
