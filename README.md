# Interval Ear Trainer

A browser ear-training drill for musical intervals. It synthesises a sawtooth
tone with the Web Audio API, plays a randomly chosen interval, and asks you to
name it before moving on.

## Features

- **All 13 intervals** from unison to octave, each individually toggleable. Only
  the enabled intervals are drawn as questions or offered as answers.
- **Play modes** — `up` (lower note first), `down` (higher note first),
  `together` (simultaneous), and `random` (one of the previous three, picked per
  question).
- **Range control** — pick a starting note (pitch class + octave) and a width in
  octaves. Roots are drawn so that *both* notes of the interval land inside the
  range.
- **Answer before advancing** — the next interval is locked until you identify
  the current one. Wrong guesses grey out.
- **Hear it again** — every question plays twice automatically, and the replay
  button sounds it once more.

Tuning is A440 twelve-tone equal temperament: `f = 440 · 2^((midi − 69) / 12)`.

## Getting started

Requires Node 22.12 or newer; `.nvmrc` pins the tested version.

```bash
nvm use
npm install
npm run dev
```

## Scripts

| Script            | Description                          |
| ----------------- | ------------------------------------ |
| `npm run dev`     | Vite dev server                      |
| `npm run build`   | Type-check and build to `dist/`      |
| `npm run preview` | Serve the production build           |
| `npm test`        | Run the unit tests once              |
| `npm run lint`    | Lint with oxlint                     |

## Stack

TypeScript, React 19, Vite 8, Tailwind CSS v4, Vitest.

## Layout

| Path             | Purpose                                                       |
| ---------------- | ------------------------------------------------------------- |
| `src/music.ts`   | Tuning, note naming, interval table, question generation       |
| `src/audio.ts`   | Web Audio scheduling — oscillators, envelopes, playback timing |
| `src/App.tsx`    | UI and quiz state                                              |

`music.ts` is pure and covered by `src/music.test.ts`; the audio and UI layers
are thin wrappers over it.

## Notes

Browsers require a user gesture before audio can start, so the first sound only
happens after you press **Start**.
