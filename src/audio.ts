import { toFrequency, type PlayedMode } from './music';

const NOTE_SECONDS = 0.65;
const NOTE_GAP_SECONDS = 0.05;
const REPEAT_GAP_SECONDS = 0.35;
const ATTACK_SECONDS = 0.012;
const RELEASE_SECONDS = 0.09;
const VOICE_GAIN = 0.22;

type Voice = {
  oscillator: OscillatorNode;
  gain: GainNode;
};

let context: AudioContext | null = null;
let voices: Voice[] = [];

/**
 * Returns the shared AudioContext, creating it on first call.
 *
 * Browsers only allow an AudioContext to start from a user gesture, so this
 * must be reached from a click handler rather than at module load.
 */
const getContext = (): AudioContext => {
  context ??= new AudioContext();
  return context;
};

export const resumeAudio = async (): Promise<void> => {
  const ctx = getContext();
  if (ctx.state === 'suspended') await ctx.resume();
};

/** Silences anything currently sounding so a replay never overlaps the previous one. */
export const stopAudio = (): void => {
  const ctx = context;
  if (!ctx) return;
  voices.forEach(({ oscillator, gain }) => {
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.02);
    oscillator.stop(ctx.currentTime + 0.03);
  });
  voices = [];
};

const scheduleNote = (ctx: AudioContext, midi: number, startAt: number): void => {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  oscillator.type = 'sawtooth';
  oscillator.frequency.value = toFrequency(midi);

  // A raw saw is harsh on high notes; track the fundamental so timbre stays
  // even across the range instead of getting brighter as pitch rises.
  filter.type = 'lowpass';
  filter.frequency.value = Math.min(toFrequency(midi) * 16, 16000);
  filter.Q.value = 0.6;

  const endAt = startAt + NOTE_SECONDS;
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(VOICE_GAIN, startAt + ATTACK_SECONDS);
  gain.gain.setValueAtTime(VOICE_GAIN, endAt - RELEASE_SECONDS);
  gain.gain.linearRampToValueAtTime(0, endAt);

  oscillator.connect(filter).connect(gain).connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(endAt + 0.01);

  const voice = { oscillator, gain };
  voices.push(voice);
  oscillator.onended = () => {
    voices = voices.filter((candidate) => candidate !== voice);
  };
};

const sequenceSeconds = (mode: PlayedMode): number =>
  mode === 'together'
    ? NOTE_SECONDS
    : NOTE_SECONDS * 2 + NOTE_GAP_SECONDS;

const scheduleInterval = (
  ctx: AudioContext,
  rootMidi: number,
  semitones: number,
  mode: PlayedMode,
  startAt: number,
): void => {
  const lowMidi = rootMidi;
  const highMidi = rootMidi + semitones;

  if (mode === 'together') {
    scheduleNote(ctx, lowMidi, startAt);
    if (semitones > 0) scheduleNote(ctx, highMidi, startAt);
    return;
  }

  const [first, second] = mode === 'up' ? [lowMidi, highMidi] : [highMidi, lowMidi];
  scheduleNote(ctx, first, startAt);
  scheduleNote(ctx, second, startAt + NOTE_SECONDS + NOTE_GAP_SECONDS);
};

export type PlayIntervalOptions = {
  rootMidi: number;
  semitones: number;
  mode: PlayedMode;
  repeats: number;
};

/** Plays the interval `repeats` times and resolves once the last note has decayed. */
export const playInterval = async ({
  rootMidi,
  semitones,
  mode,
  repeats,
}: PlayIntervalOptions): Promise<void> => {
  await resumeAudio();
  stopAudio();

  const ctx = getContext();
  const startAt = ctx.currentTime + 0.06;
  const strideSeconds = sequenceSeconds(mode) + REPEAT_GAP_SECONDS;

  Array.from({ length: repeats }).forEach((_unused, index) => {
    scheduleInterval(ctx, rootMidi, semitones, mode, startAt + index * strideSeconds);
  });

  const totalSeconds = strideSeconds * repeats - REPEAT_GAP_SECONDS;
  await new Promise<void>((resolve) => {
    setTimeout(resolve, (startAt - ctx.currentTime + totalSeconds) * 1000);
  });
};
