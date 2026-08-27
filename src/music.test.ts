import { describe, expect, it } from 'vitest';
import {
  INTERVAL_PRESETS,
  INTERVALS,
  makeQuestion,
  PLAYED_MODES,
  resolvePlayMode,
  toFrequency,
  toMidi,
  toNoteName,
} from './music';

describe('tuning', () => {
  it('anchors A4 at 440 Hz', () => {
    expect(toFrequency(toMidi('A', 4))).toBe(440);
  });

  it('doubles frequency every octave', () => {
    expect(toFrequency(toMidi('A', 5))).toBeCloseTo(880);
    expect(toFrequency(toMidi('A', 3))).toBeCloseTo(220);
  });

  it('splits the octave into 12 equal semitones', () => {
    const c4 = toMidi('C', 4);
    expect(toFrequency(c4 + 1) / toFrequency(c4)).toBeCloseTo(2 ** (1 / 12));
  });

  it('names notes back from midi numbers', () => {
    expect(toNoteName(toMidi('A', 4))).toBe('A4');
    expect(toNoteName(toMidi('C', 3))).toBe('C3');
    expect(toNoteName(toMidi('F#', 2))).toBe('F#2');
  });
});

describe('intervals', () => {
  it('covers unison through the octave with no gaps', () => {
    expect(INTERVALS.map((interval) => interval.semitones)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
  });
});

describe('interval presets', () => {
  const bySemitones = (name: string) =>
    INTERVAL_PRESETS.find((preset) => preset.name === name)?.semitones;

  it('matches the major scale degrees', () => {
    expect(bySemitones('Major')).toEqual([0, 2, 4, 5, 7, 9, 11, 12]);
  });

  it('matches the natural minor scale degrees', () => {
    expect(bySemitones('Minor')).toEqual([0, 2, 3, 5, 7, 8, 10, 12]);
  });

  it('drops the 4th and 7th from major pentatonic', () => {
    expect(bySemitones('Major Pentatonic')).toEqual([0, 2, 4, 7, 9, 12]);
  });

  it('drops the 2nd and 6th from minor pentatonic', () => {
    expect(bySemitones('Minor Pentatonic')).toEqual([0, 3, 5, 7, 10, 12]);
  });

  it('brackets every preset with unison and octave', () => {
    INTERVAL_PRESETS.forEach((preset) => {
      expect(preset.semitones).toContain(0);
      expect(preset.semitones).toContain(12);
    });
  });

  it('only references intervals the trainer can offer', () => {
    const known = new Set(INTERVALS.map((interval) => interval.semitones));
    INTERVAL_PRESETS.forEach((preset) => {
      preset.semitones.forEach((semitones) => expect(known).toContain(semitones));
    });
  });

  it('lists each preset ascending with no duplicates', () => {
    INTERVAL_PRESETS.forEach((preset) => {
      expect(preset.semitones).toEqual([...new Set(preset.semitones)].sort((a, b) => a - b));
    });
  });
});

describe('resolvePlayMode', () => {
  it('passes concrete modes through unchanged', () => {
    PLAYED_MODES.forEach((mode) => expect(resolvePlayMode(mode)).toBe(mode));
  });

  it('resolves random to a concrete mode', () => {
    Array.from({ length: 50 }).forEach(() => {
      expect(PLAYED_MODES).toContain(resolvePlayMode('random'));
    });
  });
});

describe('makeQuestion', () => {
  const lowestMidi = toMidi('A', 4);

  it('only picks enabled intervals', () => {
    const allowed = [3, 7];
    Array.from({ length: 50 }).forEach(() => {
      const question = makeQuestion(allowed, 'up', { lowestMidi, octaves: 2 });
      expect(allowed).toContain(question.semitones);
    });
  });

  it('keeps both notes inside the range', () => {
    const octaves = 2;
    const highestMidi = lowestMidi + octaves * 12;
    Array.from({ length: 200 }).forEach(() => {
      const question = makeQuestion(
        INTERVALS.map((interval) => interval.semitones),
        'random',
        { lowestMidi, octaves },
      );
      expect(question.rootMidi).toBeGreaterThanOrEqual(lowestMidi);
      expect(question.rootMidi + question.semitones).toBeLessThanOrEqual(highestMidi);
    });
  });

  it('pins the root when the interval fills the whole range', () => {
    const question = makeQuestion([12], 'up', { lowestMidi, octaves: 1 });
    expect(question.rootMidi).toBe(lowestMidi);
  });
});
