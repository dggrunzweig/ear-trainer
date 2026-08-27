import clsx from 'clsx';
import { useCallback, useState } from 'react';
import { playInterval, stopAudio } from './audio';
import {
  INTERVAL_PRESETS,
  INTERVALS,
  PITCH_CLASSES,
  PLAY_MODES,
  makeQuestion,
  toMidi,
  toNoteName,
  type IntervalPreset,
  type PitchClass,
  type PlayMode,
  type Question,
} from './music';

const DEFAULT_REPEATS = 2;
const OCTAVE_CHOICES = [1, 2, 3, 4, 5, 6];
const RANGE_CHOICES = [1, 2, 3, 4];

const MODE_LABELS: Record<PlayMode, string> = {
  up: 'Up',
  down: 'Down',
  together: 'Together',
  random: 'Random',
};

const MODE_HINTS: Record<PlayMode, string> = {
  up: 'Lower note first',
  down: 'Higher note first',
  together: 'Both at once',
  random: 'Randomised each time',
};

const App = () => {
  const [enabled, setEnabled] = useState<ReadonlySet<number>>(
    () => new Set(INTERVALS.map((interval) => interval.semitones)),
  );
  const [mode, setMode] = useState<PlayMode>('up');
  const [startPitchClass, setStartPitchClass] = useState<PitchClass>('C');
  const [startOctave, setStartOctave] = useState(3);
  const [rangeOctaves, setRangeOctaves] = useState(2);

  const [question, setQuestion] = useState<Question | null>(null);
  const [wrongGuesses, setWrongGuesses] = useState<ReadonlySet<number>>(new Set());
  const [isSolved, setIsSolved] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const enabledIntervals = INTERVALS.filter((interval) =>
    enabled.has(interval.semitones),
  );
  const lowestMidi = toMidi(startPitchClass, startOctave);
  const highestMidi = lowestMidi + rangeOctaves * 12;

  const play = useCallback(async (target: Question, repeats: number) => {
    setIsPlaying(true);
    await playInterval({
      rootMidi: target.rootMidi,
      semitones: target.semitones,
      mode: target.playedMode,
      repeats,
    });
    setIsPlaying(false);
  }, []);

  const nextQuestion = useCallback(async () => {
    const next = makeQuestion(
      enabledIntervals.map((interval) => interval.semitones),
      mode,
      { lowestMidi, octaves: rangeOctaves },
    );
    setQuestion(next);
    setWrongGuesses(new Set());
    setIsSolved(false);
    await play(next, DEFAULT_REPEATS);
  }, [enabledIntervals, lowestMidi, mode, play, rangeOctaves]);

  const guess = (semitones: number) => {
    if (!question || isSolved) return;
    if (semitones === question.semitones) {
      setIsSolved(true);
      return;
    }
    setWrongGuesses((previous) => new Set(previous).add(semitones));
  };

  /** Clears the current question so a change can never strand an unanswerable one. */
  const resetQuestion = () => {
    stopAudio();
    setIsPlaying(false);
    setQuestion(null);
  };

  const toggleInterval = (semitones: number) => {
    resetQuestion();
    setEnabled((previous) => {
      const next = new Set(previous);
      if (next.has(semitones)) next.delete(semitones);
      else next.add(semitones);
      return next;
    });
  };

  const selectIntervals = (semitones: readonly number[]) => {
    resetQuestion();
    setEnabled(new Set(semitones));
  };

  const isPresetActive = (preset: IntervalPreset) =>
    enabled.size === preset.semitones.length &&
    preset.semitones.every((semitones) => enabled.has(semitones));

  const answer = question
    ? INTERVALS[question.semitones]
    : null;

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">Interval Ear Trainer</h1>
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-medium uppercase tracking-wide text-slate-400">
              Intervals
            </h2>
            <div className="flex gap-3 text-xs text-slate-400">
              <button
                type="button"
                className="hover:text-slate-100"
                onClick={() =>
                  selectIntervals(INTERVALS.map((interval) => interval.semitones))
                }
              >
                Select all
              </button>
              <button
                type="button"
                className="hover:text-slate-100"
                onClick={() => selectIntervals([])}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-wide text-slate-500">
              Presets
            </span>
            {INTERVAL_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => selectIntervals(preset.semitones)}
                className={clsx(
                  'rounded-full border px-3 py-1 text-xs transition',
                  isPresetActive(preset)
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200',
                )}
              >
                {preset.name}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {INTERVALS.map((interval) => (
              <button
                key={interval.semitones}
                type="button"
                onClick={() => toggleInterval(interval.semitones)}
                className={clsx(
                  'rounded-lg border px-3 py-2 text-left text-sm transition',
                  enabled.has(interval.semitones)
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-900 text-slate-500 hover:border-slate-700',
                )}
              >
                <span className="block font-medium">{interval.short}</span>
                <span className="block text-xs opacity-70">{interval.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-medium uppercase tracking-wide text-slate-400">
              Play mode
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {PLAY_MODES.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  onClick={() => setMode(candidate)}
                  className={clsx(
                    'rounded-lg border px-3 py-2 text-left text-sm transition',
                    mode === candidate
                      ? 'border-sky-500/70 bg-sky-500/15 text-sky-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700',
                  )}
                >
                  <span className="block font-medium">{MODE_LABELS[candidate]}</span>
                  <span className="block text-xs opacity-70">{MODE_HINTS[candidate]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-medium uppercase tracking-wide text-slate-400">
              Range
            </h2>
            <div className="mt-3 flex flex-col gap-3 text-sm">
              <label className="flex items-center justify-between gap-3">
                <span className="text-slate-400">Starting note</span>
                <span className="flex gap-2">
                  <select
                    value={startPitchClass}
                    onChange={(event) =>
                      setStartPitchClass(event.target.value as PitchClass)
                    }
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1"
                  >
                    {PITCH_CLASSES.map((pitchClass) => (
                      <option key={pitchClass} value={pitchClass}>
                        {pitchClass}
                      </option>
                    ))}
                  </select>
                  <select
                    value={startOctave}
                    onChange={(event) => setStartOctave(Number(event.target.value))}
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1"
                  >
                    {OCTAVE_CHOICES.map((octave) => (
                      <option key={octave} value={octave}>
                        {octave}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-slate-400">Octaves</span>
                <select
                  value={rangeOctaves}
                  onChange={(event) => setRangeOctaves(Number(event.target.value))}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1"
                >
                  {RANGE_CHOICES.map((octaves) => (
                    <option key={octaves} value={octaves}>
                      {octaves}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-slate-500">
                Notes are drawn from {toNoteName(lowestMidi)} to {toNoteName(highestMidi)}.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={enabledIntervals.length === 0 || (question !== null && !isSolved)}
              onClick={nextQuestion}
              className="rounded-lg bg-emerald-500 px-5 py-2.5 font-medium text-emerald-950 transition enabled:hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              {question === null ? 'Start' : 'Next interval'}
            </button>
            <button
              type="button"
              disabled={question === null || isPlaying}
              onClick={() => question && play(question, 1)}
              className="rounded-lg border border-slate-700 px-5 py-2.5 font-medium text-slate-200 transition enabled:hover:border-slate-500 disabled:cursor-not-allowed disabled:text-slate-600"
            >
              Hear it again
            </button>
          </div>

          {enabledIntervals.length === 0 && (
            <p className="mt-4 text-sm text-amber-300">
              Enable at least one interval to start.
            </p>
          )}

          {question && (
            <div className="mt-6">
              <p className="text-sm text-slate-400">
                Which interval was that?
                {mode === 'random' && (
                  <span className="ml-2 text-slate-500">
                    (played {question.playedMode})
                  </span>
                )}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {enabledIntervals.map((interval) => {
                  const isAnswer = isSolved && interval.semitones === question.semitones;
                  const isWrong = wrongGuesses.has(interval.semitones);
                  return (
                    <button
                      key={interval.semitones}
                      type="button"
                      disabled={isSolved || isWrong}
                      onClick={() => guess(interval.semitones)}
                      className={clsx(
                        'rounded-lg border px-3 py-2 text-left text-sm transition',
                        isAnswer && 'border-emerald-400 bg-emerald-500/25 text-emerald-100',
                        isWrong && 'border-rose-500/60 bg-rose-500/10 text-rose-300/60',
                        !isAnswer &&
                          !isWrong &&
                          'border-slate-800 bg-slate-900 text-slate-200 enabled:hover:border-slate-600 disabled:text-slate-600',
                      )}
                    >
                      <span className="block font-medium">{interval.short}</span>
                      <span className="block text-xs opacity-70">{interval.name}</span>
                    </button>
                  );
                })}
              </div>

              {isSolved && answer && (
                <p className="mt-4 text-sm text-emerald-300">
                  Correct — {answer.name} ({toNoteName(question.rootMidi)} to{' '}
                  {toNoteName(question.rootMidi + question.semitones)}).
                </p>
              )}
              {!isSolved && wrongGuesses.size > 0 && (
                <p className="mt-4 text-sm text-rose-300">Not quite — try again.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default App;
