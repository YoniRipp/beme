import { PPL_TEMPLATES, type StarterTemplate } from '@/lib/workoutTemplates';
import type { Exercise, Workout } from '@/types/workout';

/** Titles match trimmed and case-insensitive; this is the one place that says how. */
export const normalizeTitle = (s: string): string => s.trim().toLowerCase();

/**
 * The newest (by date) ticked workout per title, in one pass over the history. Keyed by the
 * normalised title. On a date tie the first one seen wins.
 */
export function newestTickedByTitle(workouts: Workout[]): Map<string, Workout> {
  const newest = new Map<string, Workout>();
  for (const wo of workouts) {
    if (wo.completed !== true) continue;
    const key = normalizeTitle(wo.title);
    const best = newest.get(key);
    if (!best || wo.date.getTime() > best.date.getTime()) newest.set(key, wo);
  }
  return newest;
}

/** The newest (by date) ticked workout with this title, or undefined. */
export function lastTickedByTitle(workouts: Workout[], title: string): Workout | undefined {
  return newestTickedByTitle(workouts).get(normalizeTitle(title));
}

/**
 * The one split day to do next: the day after the newest ticked one, or the first day when none
 * was ticked. Only ticking moves it, never the calendar. Dates carry no time, so when several
 * days share the newest date the cycle continues after the last of them.
 */
export function nextInRotation(newest: Map<string, Workout>): StarterTemplate {
  const times = PPL_TEMPLATES.map((t) => newest.get(normalizeTitle(t.title))?.date.getTime() ?? -Infinity);
  const latest = Math.max(...times);
  if (latest === -Infinity) return PPL_TEMPLATES[0];
  const following = (idx: number) => (idx + 1) % PPL_TEMPLATES.length;
  const lastDone = times.findIndex((time, idx) => time === latest && times[following(idx)] !== latest);
  // -1 only when all six share one date: a full cycle, so it starts over.
  return lastDone === -1 ? PPL_TEMPLATES[0] : PPL_TEMPLATES[following(lastDone)];
}

/** One weight per set: `weightPerSet` when it matches `sets`, else `weight` repeated (as getSetRows). */
function setWeights(ex: Exercise): Array<number | undefined> {
  return ex.weightPerSet && ex.weightPerSet.length === ex.sets
    ? ex.weightPerSet
    : Array.from({ length: ex.sets }, () => ex.weight);
}

/** Fill empty weights from the same-named exercise in `last`; everything else is returned unchanged. */
export function fillWeightsFromLast(exercises: Exercise[], last: Workout | undefined): Exercise[] {
  if (!last) return exercises.map((e) => ({ ...e }));
  const prevByName = new Map<string, Exercise>();
  for (const p of last.exercises) {
    const key = normalizeTitle(p.name);
    if (!prevByName.has(key)) prevByName.set(key, p);
  }
  return exercises.map((e) => {
    const hasOwn = e.weight !== undefined || (e.weightPerSet ?? []).some((v) => v !== undefined);
    const prev = prevByName.get(normalizeTitle(e.name));
    if (hasOwn || !prev) return { ...e };
    const prevWeights = setWeights(prev);
    const first = prevWeights.find((v) => v !== undefined);
    if (first === undefined) return { ...e };
    const weightPerSet = Array.from(
      { length: e.sets },
      (_, i) => prevWeights[Math.min(i, prevWeights.length - 1)],
    );
    return { ...e, weightPerSet, weight: first };
  });
}

/** What one tap on the raise button adds to every set. The same step as the set steppers. */
export const WEIGHT_STEP = 2.5;

/**
 * Did last time earn a heavier weight? True when every set the program asks for was logged with a
 * weight and at least the program's reps. Sets may be ticked one by one or not at all (the whole
 * workout can be ticked from its card), so a set left unticked counts against it only when
 * another set of the exercise was ticked.
 */
export function earnedRaise(target: Exercise, last: Workout | undefined): boolean {
  const prev = last?.exercises.find((p) => normalizeTitle(p.name) === normalizeTitle(target.name));
  if (!prev || prev.sets < target.sets) return false;
  const reps = prev.repsPerSet?.length === prev.sets ? prev.repsPerSet : Array.from({ length: prev.sets }, () => prev.reps);
  const ticks = prev.completedPerSet ?? [];
  const tickedOneByOne = ticks.some(Boolean);
  const weights = setWeights(prev);
  return Array.from({ length: target.sets }, (_, i) => i).every(
    (i) => (weights[i] ?? 0) > 0 && reps[i] >= target.reps && (!tickedOneByOne || ticks[i] === true),
  );
}

const hasWeights = (w: Workout): boolean => w.exercises.some((e) => setWeights(e).some((v) => (v ?? 0) > 0));

/**
 * The workout a day's weights are copied from: its newest ticked one, or, when no ticked one has
 * weights, its newest saved one that does. Weights typed in once never have to be typed again just
 * because the workout was not ticked.
 */
export function weightsSource(workouts: Workout[], title: string): Workout | undefined {
  const sameDay = workouts.filter((w) => normalizeTitle(w.title) === normalizeTitle(title) && hasWeights(w));
  const newest = (list: Workout[]) =>
    list.reduce<Workout | undefined>((best, w) => (!best || w.date.getTime() > best.date.getTime() ? w : best), undefined);
  return newest(sameDay.filter((w) => w.completed)) ?? newest(sameDay);
}

/** Reps per set in `last`, by normalised exercise name. First occurrence wins, as for weights. */
export function repsByExercise(last: Workout): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const e of last.exercises) {
    out[normalizeTitle(e.name)] ??=
      e.repsPerSet?.length === e.sets ? e.repsPerSet : Array.from({ length: e.sets }, () => e.reps);
  }
  return out;
}

/**
 * What to add to each set for "one more rep than last time". The routine loads the program's reps,
 * so the count starts from whichever is higher. A set beyond last time's follows its last set.
 */
export function oneMoreRep(current: number[], last: number[]): number[] {
  return current.map((r, i) => Math.max(r, last[Math.min(i, last.length - 1)] ?? 0) + 1 - r);
}
