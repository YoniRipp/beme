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

/**
 * One week to compare against: for every split day, its newest ticked workout. These are the same
 * workouts `lastTickedByTitle` reads, so keeping only them changes neither "Up next" nor the
 * weights it fills in. `workout` is undefined for a day that was never ticked.
 */
export function baselineWeek(workouts: Workout[]): Array<{ title: string; workout: Workout | undefined }> {
  const newest = newestTickedByTitle(workouts);
  return PPL_TEMPLATES.map((t) => ({ title: t.title, workout: newest.get(normalizeTitle(t.title)) }));
}
