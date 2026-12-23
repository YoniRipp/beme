import { describe, it, expect } from 'vitest';
import type { Exercise, Workout } from '@/types/workout';
import { oneMoreRep, weightsSource, earnedRaise, fillWeightsFromLast, newestByTitle, nextInRotation } from './rotation';

const w = (title: string, ymd: string, completed: boolean, exercises: Exercise[] = []): Workout =>
  ({
    id: `${title}-${ymd}`,
    date: new Date(`${ymd}T12:00:00`),
    title,
    type: 'strength',
    durationMinutes: 60,
    exercises,
    completed,
  }) as Workout;

const next = (ws: Workout[]) => nextInRotation(newestByTitle(ws)).title;
const ex = (over: Partial<Exercise> & { name: string; sets: number }): Exercise =>
  ({ reps: 5, ...over }) as Exercise;

describe('nextInRotation', () => {
  it('starts with Push A on empty history', () => {
    expect(next([])).toBe('Push A');
  });
  it('wraps after Legs B', () => {
    expect(next([w('Legs B', '2026-12-17', true)])).toBe('Push A');
  });
  it('continues after the ticked day', () => {
    expect(next([w('Pull A', '2026-12-11', true)])).toBe('Legs A');
  });
  it('moves on as soon as a day is saved, ticked or not', () => {
    expect(next([w('Push A', '2026-12-11', false)])).toBe('Pull A');
    expect(next([w('Pull A', '2026-12-11', true), w('Legs A', '2026-12-12', false)])).toBe('Push B');
  });
  it('goes back to a day when its workout is deleted', () => {
    const pushA = w('Push A', '2026-12-11', false);
    const pullA = w('Pull A', '2026-12-12', false);
    expect(next([pushA, pullA])).toBe('Legs A');
    expect(next([pushA])).toBe('Pull A');
    expect(next([])).toBe('Push A');
  });
  it('uses date order, not array order', () => {
    expect(next([w('Pull A', '2026-12-11', true), w('Push B', '2026-12-10', true)])).toBe('Legs A');
  });
  it('matches titles trimmed and case-insensitive', () => {
    expect(next([w('  push a ', '2026-12-11', true)])).toBe('Pull A');
  });
  it('ignores non-split titles', () => {
    expect(next([w('Pull A', '2026-12-11', true), w('Upper Body', '2026-12-12', true)])).toBe('Legs A');
  });
  it('ignores renamed workouts', () => {
    expect(
      next([w('Pull A', '2026-12-11', true), w('Push A - short version', '2026-12-12', true)]),
    ).toBe('Legs A');
  });
});

describe('nextInRotation, one full cycle', () => {
  it('offers each day once, in order, and wraps', () => {
    const history: Workout[] = [];
    const offered: string[] = [];
    for (let day = 1; day <= 7; day++) {
      const title = next(history);
      offered.push(title);
      history.push(w(title, `2026-12-0${day}`, true));
    }
    expect(offered).toEqual(['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B', 'Push A']);
  });
  it('does not move with time: weeks later it is still the same day', () => {
    expect(next([w('Push A', '2026-01-02', true)])).toBe('Pull A');
  });
  // Dates carry no time of day, so two days done on one date tie.
  it('goes past both days ticked on the same date', () => {
    expect(next([w('Push A', '2026-12-11', true), w('Pull A', '2026-12-11', true)])).toBe('Legs A');
    expect(next([w('Pull A', '2026-12-11', true), w('Push A', '2026-12-11', true)])).toBe('Legs A');
  });
  it('goes past both days on the same date across the wrap', () => {
    expect(next([w('Legs B', '2026-12-11', true), w('Push A', '2026-12-11', true)])).toBe('Pull A');
  });
});

describe('newestByTitle', () => {
  it('keeps the newest workout per title, whatever the array order', () => {
    const newer = w('Push A', '2026-12-18', true);
    const map = newestByTitle([newer, w('Push A', '2026-12-10', true), w('Pull A', '2026-12-11', true)]);
    expect(map.get('push a')).toBe(newer);
    expect(map.get('pull a')?.title).toBe('Pull A');
    expect(map.size).toBe(2);
  });
  it('counts a saved workout that was never ticked', () => {
    const saved = w('Push A', '2026-12-18', false);
    expect(newestByTitle([saved, w('Push A', '2026-12-10', true)]).get('push a')).toBe(saved);
  });
  it('keys by the trimmed, lower-cased title', () => {
    const a = w('  Push A ', '2026-12-10', true);
    const map = newestByTitle([a, w('PUSH A', '2026-12-09', true)]);
    expect(map.get('push a')).toBe(a);
    expect(map.size).toBe(1);
  });
  it('keeps the first workout on a date tie', () => {
    const first = w('Push A', '2026-12-10', true);
    const second = { ...first, id: 'other' } as Workout;
    expect(newestByTitle([first, second]).get('push a')).toBe(first);
  });
});

describe('fillWeightsFromLast', () => {
  const bench = (over: Partial<Exercise> = {}) => ex({ name: 'Bench Press', sets: 3, ...over });
  const last = (...exs: Exercise[]) => w('Push A', '2026-12-10', true, exs);

  it('copies per-set weights', () => {
    const [r] = fillWeightsFromLast([bench()], last(bench({ weightPerSet: [80, 82.5, 85] })));
    expect(r.weightPerSet).toEqual([80, 82.5, 85]);
    expect(r.weight).toBe(80);
  });
  it('repeats the last weight for extra sets', () => {
    const [r] = fillWeightsFromLast([bench()], last(bench({ sets: 2, weightPerSet: [80, 85] })));
    expect(r.weightPerSet).toEqual([80, 85, 85]);
  });
  it('falls back to the single weight', () => {
    const [r] = fillWeightsFromLast([bench()], last(bench({ weight: 60 })));
    expect(r.weightPerSet).toEqual([60, 60, 60]);
  });
  it('matches names case-insensitively', () => {
    const [r] = fillWeightsFromLast([bench()], last(bench({ name: 'bench press', weight: 60 })));
    expect(r.weightPerSet).toEqual([60, 60, 60]);
  });
  it('leaves exercises not in last unchanged', () => {
    const [r] = fillWeightsFromLast([bench()], last(ex({ name: 'Squat', sets: 3, weight: 100 })));
    expect(r.weightPerSet).toBeUndefined();
  });
  it('returns an equal copy when last is undefined', () => {
    const input = [bench()];
    expect(fillWeightsFromLast(input, undefined)).toEqual(input);
  });
  it('keeps an exercise that already has a weight', () => {
    const input = [bench({ weight: 50 })];
    expect(fillWeightsFromLast(input, last(bench({ weight: 60 })))).toEqual(input);
  });
  it('does not fill bodyweight exercises with 0', () => {
    const pushUp = ex({ name: 'Push-up', sets: 2 });
    const [r] = fillWeightsFromLast(
      [pushUp],
      last(ex({ name: 'Push-up', sets: 2, weightPerSet: [undefined, undefined] })),
    );
    expect(r).toEqual(pushUp);
    expect(r.weight).toBeUndefined();
    expect(r.weightPerSet).toBeUndefined();
  });
  it('uses the first occurrence of a duplicated exercise', () => {
    const [r] = fillWeightsFromLast(
      [bench()],
      last(bench({ weightPerSet: [80, 80, 80] }), bench({ weightPerSet: [100, 100, 100] })),
    );
    expect(r.weightPerSet).toEqual([80, 80, 80]);
  });
  it('does not mutate its inputs', () => {
    const input = [bench()];
    const snapshot = JSON.parse(JSON.stringify(input));
    const l = last(bench({ weight: 60 }));
    fillWeightsFromLast(input, l);
    expect(input).toEqual(snapshot);
    expect(input[0].weightPerSet).toBeUndefined();
  });
});

describe('earnedRaise', () => {
  const target = ex({ name: 'Bench Press', sets: 3, reps: 5 });
  const after = (over: Partial<Exercise>) =>
    earnedRaise(target, w('Push A', '2026-12-10', true, [ex({ name: 'bench press ', sets: 3, weight: 80, ...over })]));

  it('is earned when every set reached the program reps', () => {
    expect(after({ repsPerSet: [5, 6, 5] })).toBe(true);
    expect(after({ completedPerSet: [true, true, true] })).toBe(true);
  });
  it('is not earned when one set fell short', () => {
    expect(after({ repsPerSet: [5, 5, 4] })).toBe(false);
  });
  it('is not earned when a set was skipped or left unticked', () => {
    expect(after({ sets: 2 })).toBe(false);
    expect(after({ completedPerSet: [true, true, false] })).toBe(false);
  });
  it('trusts the reps when the whole workout was ticked without ticking sets', () => {
    expect(after({ completedPerSet: [false, false, false] })).toBe(true);
  });
  it('is not earned without a weight on every set, or without a last time', () => {
    expect(after({ weight: undefined })).toBe(false);
    expect(after({ weight: 0 })).toBe(false);
    expect(after({ weightPerSet: [80, 80, undefined] })).toBe(false);
    expect(earnedRaise(target, undefined)).toBe(false);
  });
});

describe('weightsSource', () => {
  const bench = (weight?: number) => [ex({ name: 'Bench Press', sets: 3, weight })];

  it('takes the newest saved workout of that day that has weights, ticked or not', () => {
    const ticked = w('Push A', '2026-12-01', true, bench(80));
    const saved = w('Push A', '2026-12-10', false, bench(82.5));
    expect(weightsSource([ticked, saved], 'push a')).toBe(saved);
    expect(weightsSource([saved, w('Push A', '2026-12-12', true, bench())], 'Push A')).toBe(saved);
    expect(weightsSource([w('Pull A', '2026-12-01', true, bench(80))], 'Push A')).toBeUndefined();
  });
});

describe('oneMoreRep', () => {
  it('counts from the higher of the program and last time, and repeats the last set', () => {
    expect(oneMoreRep([5, 5, 5], [6, 4])).toEqual([2, 1, 1]);
  });
});
