export type Interval = {
  semitones: number;
  name: string;
  short: string;
};

/** Every interval from unison through the octave, indexed by semitone count. */
export const INTERVALS: readonly Interval[] = [
  { semitones: 0, name: 'Unison', short: 'P1' },
  { semitones: 1, name: 'Minor 2nd', short: 'm2' },
  { semitones: 2, name: 'Major 2nd', short: 'M2' },
  { semitones: 3, name: 'Minor 3rd', short: 'm3' },
  { semitones: 4, name: 'Major 3rd', short: 'M3' },
  { semitones: 5, name: 'Perfect 4th', short: 'P4' },
  { semitones: 6, name: 'Tritone', short: 'TT' },
  { semitones: 7, name: 'Perfect 5th', short: 'P5' },
  { semitones: 8, name: 'Minor 6th', short: 'm6' },
  { semitones: 9, name: 'Major 6th', short: 'M6' },
  { semitones: 10, name: 'Minor 7th', short: 'm7' },
  { semitones: 11, name: 'Major 7th', short: 'M7' },
  { semitones: 12, name: 'Octave', short: 'P8' },
];

export type IntervalPreset = {
  name: string;
  semitones: readonly number[];
};

/**
 * Scale-derived interval sets, measured up from the tonic.
 *
 * Each set is bounded by the tonic at both ends: unison below, octave above.
 */
export const INTERVAL_PRESETS: readonly IntervalPreset[] = [
  { name: 'Major', semitones: [0, 2, 4, 5, 7, 9, 11, 12] },
  { name: 'Minor', semitones: [0, 2, 3, 5, 7, 8, 10, 12] },
  { name: 'Major Pentatonic', semitones: [0, 2, 4, 7, 9, 12] },
  { name: 'Minor Pentatonic', semitones: [0, 3, 5, 7, 10, 12] },
];

export const PITCH_CLASSES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export type PitchClass = (typeof PITCH_CLASSES)[number];

/** MIDI note 69 is A4, which A440 tuning fixes at 440 Hz. */
const A4_MIDI = 69;
const A4_HZ = 440;

export const toFrequency = (midi: number): number =>
  A4_HZ * 2 ** ((midi - A4_MIDI) / 12);

/** MIDI 0 is C-1, so octave `n` starts at 12 * (n + 1). */
export const toMidi = (pitchClass: PitchClass, octave: number): number =>
  PITCH_CLASSES.indexOf(pitchClass) + 12 * (octave + 1);

export const toNoteName = (midi: number): string =>
  `${PITCH_CLASSES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export const PLAY_MODES = ['up', 'down', 'together', 'random'] as const;
export type PlayMode = (typeof PLAY_MODES)[number];

/** The three ways an interval can actually be sounded; `random` resolves to one of these. */
export type PlayedMode = Exclude<PlayMode, 'random'>;

export const PLAYED_MODES: readonly PlayedMode[] = ['up', 'down', 'together'];

const pickRandom = <T,>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)];

export const resolvePlayMode = (mode: PlayMode): PlayedMode =>
  mode === 'random' ? pickRandom(PLAYED_MODES) : mode;

export type Question = {
  rootMidi: number;
  semitones: number;
  playedMode: PlayedMode;
};

export type QuestionRange = {
  lowestMidi: number;
  octaves: number;
};

/**
 * Picks a random root such that both notes of the interval fit inside the range.
 *
 * A wide interval in a narrow range can leave only one legal root (an octave in
 * a one-octave range), which is intentional — the alternative is sounding notes
 * outside the range the user asked for.
 */
export const makeQuestion = (
  enabledSemitones: readonly number[],
  mode: PlayMode,
  range: QuestionRange,
): Question => {
  const semitones = pickRandom(enabledSemitones);
  const highestRoot = range.lowestMidi + range.octaves * 12 - semitones;
  const rootSpan = Math.max(0, highestRoot - range.lowestMidi);
  return {
    rootMidi: range.lowestMidi + Math.round(Math.random() * rootSpan),
    semitones,
    playedMode: resolvePlayMode(mode),
  };
};
