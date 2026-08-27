import { toFrequency, type PlayedMode } from './music';

const NOTE_SECONDS = 0.65;
const NOTE_GAP_SECONDS = 0.05;
const REPEAT_GAP_SECONDS = 0.35;
const ATTACK_SECONDS = 0.012;
const RELEASE_SECONDS = 0.09;
const VOICE_GAIN = 0.22;

/**
 * Lowpass corner, expressed as octaves above whichever note is sounding.
 *
 * Tracking the fundamental keeps timbre even across the range instead of
 * letting high notes turn brighter as more of their harmonics clear a fixed
 * corner. The ceiling only guards the top of the range; at this many octaves
 * it does not engage until well above any note the trainer plays.
 */
const FILTER_OCTAVES = 2;
const FILTER_MAX_HZ = 16000;

/**
 * Filter order: one pole rolls off 6 dB/octave, two poles 12 dB/octave.
 *
 * Two poles needs a Q; 0.6 sits below Butterworth so the response droops into
 * the corner with no resonant peak, which costs it about a third of an octave
 * of flat response that the one-pole keeps.
 */
const FILTER_POLES: 1 | 2 = 1;
const FILTER_Q = 0.6;

const REVERB_SECONDS = 1.2;
const REVERB_DECAY = 2.6;
const REVERB_PREDELAY_SECONDS = 0.012;
const REVERB_WET = 0.3;
const REVERB_DRY = 0.85;

/** Spectral tilt of the reverb tail: pink falls 3 dB/octave, brown 6 dB/octave. */
type NoiseColor = 'pink' | 'brown';
const REVERB_NOISE: NoiseColor = 'pink';

/**
 * Target RMS the impulse response is scaled to.
 *
 * Colouring noise costs level — pink lands around a third of white's RMS — so
 * without normalising, changing REVERB_NOISE would silently rebalance the wet
 * signal and REVERB_WET would need retuning alongside it.
 */
const REVERB_RMS = 0.2;

type Voice = {
  oscillator: OscillatorNode;
  gain: GainNode;
};

let context: AudioContext | null = null;
let busInput: GainNode | null = null;
let voices: Voice[] = [];

/**
 * Builds a pink noise generator using Paul Kellett's refined filter.
 *
 * Six one-pole sections approximate a -3 dB/octave tilt to within ±0.05 dB
 * across the audible band, which is far cheaper than an FFT-based synthesis
 * and accurate enough that the residual ripple is inaudible in a reverb tail.
 */
const makePinkNoise = (): (() => number) => {
  const state = [0, 0, 0, 0, 0, 0, 0];
  return () => {
    const white = Math.random() * 2 - 1;
    state[0] = 0.99886 * state[0] + white * 0.0555179;
    state[1] = 0.99332 * state[1] + white * 0.0750759;
    state[2] = 0.969 * state[2] + white * 0.153852;
    state[3] = 0.8665 * state[3] + white * 0.3104856;
    state[4] = 0.55 * state[4] + white * 0.5329522;
    state[5] = -0.7616 * state[5] - white * 0.016898;
    const pink =
      state[0] + state[1] + state[2] + state[3] + state[4] + state[5] + state[6] + white * 0.5362;
    state[6] = white * 0.115926;
    return pink * 0.11;
  };
};

/**
 * Builds a brown noise generator by leaky integration of white noise.
 *
 * The 1/1.02 leak bleeds off the DC that plain integration would accumulate
 * over a random walk, which would otherwise offset the tail and waste headroom.
 */
const makeBrownNoise = (): (() => number) => {
  let last = 0;
  return () => {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    return last * 3.5;
  };
};

const makeNoiseGenerator = (color: NoiseColor): (() => number) =>
  color === 'pink' ? makePinkNoise() : makeBrownNoise();

/** Scales every channel by one shared factor, so stereo balance survives. */
const normalizeToRms = (buffer: AudioBuffer, targetRms: number): void => {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_unused, index) =>
    buffer.getChannelData(index),
  );
  const totalSquares = channels.reduce(
    (total, samples) => total + samples.reduce((sum, value) => sum + value * value, 0),
    0,
  );
  const rms = Math.sqrt(totalSquares / (channels.length * buffer.length));
  if (rms === 0) return;

  const scale = targetRms / rms;
  channels.forEach((samples) => {
    samples.forEach((value, index) => {
      samples[index] = value * scale;
    });
  });
};

/**
 * Renders an impulse response as exponentially decaying stereo noise.
 *
 * Synthesising the tail avoids shipping (and licensing) a sampled IR; for a
 * smooth diffuse decay with no early reflections it is indistinguishable from
 * one. Each channel gets its own generator so the tail spreads across the
 * stereo field instead of collapsing to the centre, and so the filter state
 * of one channel never carries into the other.
 */
const renderImpulseResponse = (ctx: AudioContext): AudioBuffer => {
  const length = Math.floor(ctx.sampleRate * REVERB_SECONDS);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  Array.from({ length: buffer.numberOfChannels }).forEach((_unused, channelIndex) => {
    const samples = buffer.getChannelData(channelIndex);
    const nextSample = makeNoiseGenerator(REVERB_NOISE);
    samples.forEach((_unusedSample, sampleIndex) => {
      const remaining = 1 - sampleIndex / length;
      samples[sampleIndex] = nextSample() * remaining ** REVERB_DECAY;
    });
  });
  normalizeToRms(buffer, REVERB_RMS);
  return buffer;
};

/**
 * Builds a one-pole lowpass by bilinear transform of `1 / (1 + s/wc)`.
 *
 * Web Audio has no first-order filter type — every BiquadFilterNode mode is
 * second-order — so the coefficients go to an IIRFilterNode directly. Tan
 * prewarping puts the -3 dB point exactly on the corner rather than near it.
 * These coefficients are fixed once set, which is fine because each note gets
 * its own filter and never sweeps it.
 */
const createOnePoleLowpass = (ctx: AudioContext, cutoffHz: number): IIRFilterNode => {
  const k = Math.tan((Math.PI * cutoffHz) / ctx.sampleRate);
  const norm = 1 / (1 + k);
  return ctx.createIIRFilter([k * norm, k * norm], [1, (k - 1) * norm]);
};

const createToneFilter = (ctx: AudioContext, cutoffHz: number): AudioNode => {
  if (FILTER_POLES === 1) return createOnePoleLowpass(ctx, cutoffHz);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoffHz;
  filter.Q.value = FILTER_Q;
  return filter;
};

/**
 * Returns the node every voice connects to, building the dry/wet bus on first use.
 *
 * The convolver is shared across notes — one reverb for the whole app rather
 * than one per voice, which would multiply CPU cost by the number of notes.
 */
const getBusInput = (ctx: AudioContext): GainNode => {
  if (busInput) return busInput;

  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const predelay = ctx.createDelay(1);
  const convolver = ctx.createConvolver();

  dry.gain.value = REVERB_DRY;
  wet.gain.value = REVERB_WET;
  predelay.delayTime.value = REVERB_PREDELAY_SECONDS;
  convolver.buffer = renderImpulseResponse(ctx);

  input.connect(dry).connect(ctx.destination);
  input.connect(predelay).connect(convolver).connect(wet).connect(ctx.destination);

  busInput = input;
  return input;
};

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

/**
 * Silences anything currently sounding so a replay never overlaps the previous one.
 *
 * Only the voices are cut; the reverb tail is left to ring out, since chopping
 * it would be more audible than letting it decay under the next note.
 */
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
  const filter = createToneFilter(
    ctx,
    Math.min(toFrequency(midi) * 2 ** FILTER_OCTAVES, FILTER_MAX_HZ),
  );

  oscillator.type = 'sawtooth';
  oscillator.frequency.value = toFrequency(midi);

  const endAt = startAt + NOTE_SECONDS;
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(VOICE_GAIN, startAt + ATTACK_SECONDS);
  gain.gain.setValueAtTime(VOICE_GAIN, endAt - RELEASE_SECONDS);
  gain.gain.linearRampToValueAtTime(0, endAt);

  oscillator.connect(filter).connect(gain).connect(getBusInput(ctx));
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
